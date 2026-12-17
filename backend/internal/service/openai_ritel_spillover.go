package service

import (
	"context"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
)

const (
	// openAIRitelSpilloverRPMRatio triggers proactive OAuth->API spillover once
	// every eligible OAuth candidate in the subscription pool is already at or
	// above 75% of its per-minute RPM cap (just ahead of the 80% hard movable
	// ceiling).
	openAIRitelSpilloverRPMRatio = 0.75
	// openAIRitelSpillover429Window and threshold identify an OAuth account
	// experiencing repeated transient non-quota 429s within a short burst.
	openAIRitelSpillover429Window    = 60 * time.Second
	openAIRitelSpillover429Threshold = 2
	openAIRitelSpilloverMaxEntries   = 4096
)

type openAIOAuthTransient429Entry struct {
	count       int
	windowStart time.Time
	lastSeen    time.Time
}

type openAIOAuthTransient429Tracker struct {
	mu      sync.Mutex
	entries map[int64]openAIOAuthTransient429Entry
}

func (t *openAIOAuthTransient429Tracker) record(accountID int64, now time.Time) {
	if t == nil || accountID <= 0 {
		return
	}
	if now.IsZero() {
		now = time.Now()
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.entries == nil {
		t.entries = make(map[int64]openAIOAuthTransient429Entry)
	}
	entry, exists := t.entries[accountID]
	if !exists && len(t.entries) >= openAIRitelSpilloverMaxEntries {
		// Evict expired entries first, then oldest entry to stay strictly bounded.
		var oldestID int64
		var oldestTime time.Time
		for id, cur := range t.entries {
			if now.Sub(cur.lastSeen) > openAIRitelSpillover429Window {
				delete(t.entries, id)
				continue
			}
			if oldestID == 0 || cur.lastSeen.Before(oldestTime) {
				oldestID = id
				oldestTime = cur.lastSeen
			}
		}
		if len(t.entries) >= openAIRitelSpilloverMaxEntries && oldestID != 0 {
			delete(t.entries, oldestID)
		}
	}
	if !exists || entry.windowStart.IsZero() || now.Sub(entry.windowStart) > openAIRitelSpillover429Window || now.Before(entry.windowStart) {
		entry = openAIOAuthTransient429Entry{count: 1, windowStart: now, lastSeen: now}
	} else {
		entry.count++
		entry.lastSeen = now
	}
	t.entries[accountID] = entry
}

func (t *openAIOAuthTransient429Tracker) clear(accountID int64) {
	if t == nil || accountID <= 0 {
		return
	}
	t.mu.Lock()
	delete(t.entries, accountID)
	t.mu.Unlock()
}

func (t *openAIOAuthTransient429Tracker) recentCount(accountID int64, now time.Time) int {
	if t == nil || accountID <= 0 {
		return 0
	}
	if now.IsZero() {
		now = time.Now()
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	entry, ok := t.entries[accountID]
	if !ok || entry.windowStart.IsZero() || now.Sub(entry.windowStart) > openAIRitelSpillover429Window || now.Before(entry.windowStart) {
		return 0
	}
	return entry.count
}

func (s *OpenAIGatewayService) recordOpenAIOAuthTransient429Burst(account *Account) {
	if s == nil || !isOpenAIOAuthAccount(account) || account.IsShadow() {
		return
	}
	s.oauthTransient429Tracker.record(account.ID, time.Now())
}

func (s *OpenAIGatewayService) clearOpenAIOAuthTransient429Burst(accountID int64) {
	if s == nil || accountID <= 0 {
		return
	}
	s.oauthTransient429Tracker.clear(accountID)
}

func (s *OpenAIGatewayService) isOpenAIOAuthAccountStressed(ctx context.Context, account *Account, now time.Time) bool {
	if s == nil || account == nil || !account.IsOpenAIOAuth() {
		return false
	}
	if s.oauthTransient429Tracker.recentCount(account.ID, now) >= openAIRitelSpillover429Threshold {
		return true
	}
	if rpm, ok := accountRPMStateFromContext(ctx, account); ok && rpm.Enabled && rpm.Limit > 0 {
		if float64(rpm.Current) >= openAIRitelSpilloverRPMRatio*float64(rpm.Limit) {
			return true
		}
	} else if s.rpmCache != nil && account.GetBaseRPM() > 0 {
		if current, err := s.rpmCache.GetRPM(ctx, account.RPMAccountID()); err == nil {
			if float64(current) >= openAIRitelSpilloverRPMRatio*float64(account.GetBaseRPM()) {
				return true
			}
		}
	}
	return false
}

func isOpenAISpilloverMovableRequest(req OpenAIAccountScheduleRequest) bool {
	if req.Platform != "" && NormalizeOpenAICompatiblePlatform(req.Platform) != PlatformOpenAI {
		return false
	}
	if req.StrictSessionAffinity ||
		req.RequireCompact ||
		req.RequiredImageCapability != "" ||
		req.GuardianParentAccountID > 0 ||
		strings.TrimSpace(req.PreviousResponseID) != "" {
		return false
	}
	if req.StickyAccountID > 0 {
		return false
	}
	return true
}

func filterEligibleSameModelOpenAIAPIAccounts(regularAccounts []*Account, requestedModel string) []*Account {
	model := strings.TrimSpace(requestedModel)
	if model == "" || len(regularAccounts) == 0 {
		return nil
	}
	out := make([]*Account, 0, len(regularAccounts))
	for _, acc := range regularAccounts {
		if acc == nil || acc.Type != AccountTypeAPIKey {
			continue
		}
		if !acc.IsModelSupported(model) || acc.GetMappedModel(model) != model {
			continue
		}
		if !openai_compat.ShouldUseResponsesAPI(acc.Extra) {
			continue
		}
		out = append(out, acc)
	}
	return out
}

// selectSpilloverOpenAIAPIAccounts returns the eligible same-model API subset
// to evaluate ahead of subscription OAuth accounts when either:
//  1. The request explicitly escaped a safe route_rate_limit_exceeded 429, or
//  2. The request is safely movable and EVERY eligible OAuth candidate in the
//     subscription pool is already stressed (RPM >= 75% or >= 2 transient 429s
//     in the last 60s).
//
// When OAuth accounts are healthy, returns nil so normal SubscriptionPriority
// remains 100% untouched.
func (s *OpenAIGatewayService) selectSpilloverOpenAIAPIAccounts(
	ctx context.Context,
	req OpenAIAccountScheduleRequest,
	subscriptionAccounts []*Account,
	regularAccounts []*Account,
) []*Account {
	if s == nil || len(regularAccounts) == 0 {
		return nil
	}
	eligibleAPI := filterEligibleSameModelOpenAIAPIAccounts(regularAccounts, req.RequestedModel)
	if len(eligibleAPI) == 0 {
		return nil
	}
	if openAIRoute429PreferAPIFromContext(ctx) {
		return eligibleAPI
	}
	if len(subscriptionAccounts) == 0 || !isOpenAISpilloverMovableRequest(req) {
		return nil
	}
	now := time.Now()
	for _, acc := range subscriptionAccounts {
		if !s.isOpenAIOAuthAccountStressed(ctx, acc, now) {
			return nil
		}
	}
	return eligibleAPI
}
