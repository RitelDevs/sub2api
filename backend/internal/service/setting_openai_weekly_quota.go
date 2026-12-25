package service

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

const openAIWeeklyQuotaLimitPrefix = "openai_weekly_quota_limit_"

// OpenAIWeeklyQuotaPolicy pins one settings read for a summary or account page.
// No process cache: the next request observes the latest committed values.
type OpenAIWeeklyQuotaPolicy struct {
	tiers   []OpenAIWeeklyQuotaTier
	version string
}

func (p *OpenAIWeeklyQuotaPolicy) Version() string { return p.version }

// Tiers returns a copy so accumulating a summary cannot change the policy.
func (p *OpenAIWeeklyQuotaPolicy) Tiers() []OpenAIWeeklyQuotaTier { return slices.Clone(p.tiers) }

func (t OpenAIWeeklyQuotaTier) limitCents() int64 { return int64(math.Round(t.WeeklyLimit * 100)) }

func validOpenAIWeeklyQuotaLimit(limit float64) bool {
	return limit > 0 && limit <= 1_000_000 && math.Round(limit*100)/100 == limit
}

func (s *SettingService) GetOpenAIWeeklyQuotaPolicy(ctx context.Context) (*OpenAIWeeklyQuotaPolicy, error) {
	if s == nil || s.settingRepo == nil {
		return nil, errors.New("weekly quota settings unavailable")
	}
	tiers := defaultOpenAIWeeklyQuotaTiers()
	keys := make([]string, len(tiers))
	for i := range tiers {
		keys[i] = openAIWeeklyQuotaLimitPrefix + tiers[i].Plan
	}
	values, err := s.settingRepo.GetMultiple(ctx, keys)
	if err != nil {
		return nil, fmt.Errorf("load weekly quota limits: %w", err)
	}
	hash := sha256.New()
	for i, key := range keys {
		tier := &tiers[i]
		if raw, ok := values[key]; ok {
			limit, err := strconv.ParseFloat(raw, 64)
			if err != nil || !validOpenAIWeeklyQuotaLimit(limit) {
				return nil, fmt.Errorf("invalid persisted weekly quota limit for plan %s", tier.Plan)
			}
			tier.WeeklyLimit = limit
		}
		// Hash the ordered, effective limits, independent of storage formatting.
		_, _ = fmt.Fprintf(hash, "%s=%d\n", tier.Plan, tier.limitCents())
	}
	return &OpenAIWeeklyQuotaPolicy{tiers: tiers, version: fmt.Sprintf("%x", hash.Sum(nil))}, nil
}

// SetOpenAIWeeklyQuotaLimit updates one plan only. Separate keys avoid stale
// forms overwriting concurrent edits to unrelated tiers.
func (s *SettingService) SetOpenAIWeeklyQuotaLimit(ctx context.Context, plan string, weeklyLimit float64) error {
	if !slices.ContainsFunc(defaultOpenAIWeeklyQuotaTiers(), func(tier OpenAIWeeklyQuotaTier) bool { return tier.Plan == plan }) {
		return infraerrors.BadRequest("INVALID_WEEKLY_QUOTA_PLAN", "Unknown weekly quota plan")
	}
	if !validOpenAIWeeklyQuotaLimit(weeklyLimit) {
		return infraerrors.BadRequest("INVALID_WEEKLY_QUOTA_LIMIT", "Weekly quota must be a positive USD amount up to 1000000 with at most two decimal places")
	}
	if s == nil || s.settingRepo == nil {
		return errors.New("weekly quota settings unavailable")
	}
	return s.settingRepo.Set(ctx, openAIWeeklyQuotaLimitPrefix+plan, strconv.FormatFloat(weeklyLimit, 'f', 2, 64))
}
