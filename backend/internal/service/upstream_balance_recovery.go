package service

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

// This exact, application-owned reason separates recoverable balance failures
// from authentication failures and legacy errors whose scheduling intent is unknown.
const UpstreamBalanceExhaustedError = "Upstream balance exhausted (403): waiting for a fresh positive balance"

func isUpstreamBalanceExhaustedMessage(msg string) bool {
	if msg == "" {
		return false
	}
	if msg == UpstreamBalanceExhaustedError || strings.EqualFold(strings.TrimSpace(msg), InsufficientUserBalanceMessage) || strings.EqualFold(strings.TrimSpace(msg), "insufficient user balance") {
		return true
	}
	lower := strings.ToLower(msg)
	return strings.Contains(lower, "balance exhausted") ||
		strings.Contains(lower, "insufficient account balance") ||
		strings.Contains(lower, "insufficient balance")
}

func IsUpstreamBalanceRecoveryPending(a *Account) bool {
	return a != nil && a.Type == AccountTypeAPIKey && a.Status == StatusError &&
		a.ErrorMessage == UpstreamBalanceExhaustedError && a.Schedulable
}

func upstreamBillingProbeCollectible(a *Account) bool {
	return a != nil && (a.IsActive() || IsUpstreamBalanceRecoveryPending(a))
}

type upstreamBalanceFailureWriter interface {
	// SetUpstreamBalanceError reports whether this observation changed the
	// current account. Stale identity/state is a successful no-op (false, nil);
	// only an applied, committed write may publish a runtime scheduling block.
	SetUpstreamBalanceError(context.Context, *Account) (bool, error)
}

func (s *RateLimitService) handleUpstreamBalance403(ctx context.Context, a *Account, body []byte) bool {
	if a == nil || a.Type != AccountTypeAPIKey || upstreamBillingProbeTargetIsOfficialAPI(a.GetCredential("base_url")) {
		return false
	}
	if a.Platform == PlatformOpenAI {
		if !UpstreamBalanceProtectionEnabled(a) || !isOpenAIWallet403(a, http.StatusForbidden, body) {
			return false
		}
	} else if kind, _ := classifyAccountOpsFailure(a.Platform, http.StatusForbidden, nil, body); kind != "balance_low" {
		return false
	}
	writer, ok := s.accountRepo.(upstreamBalanceFailureWriter)
	if !ok {
		return false
	}
	if applied, err := writer.SetUpstreamBalanceError(ctx, a); err != nil {
		slog.Warn("upstream_balance_block_failed", "account_id", a.ID, "error", err)
	} else if applied {
		s.notifyAccountSchedulingBlocked(a, time.Time{}, "upstream_balance_exhausted")
	}
	return true
}

// UpstreamBalanceAllowsRecovery accepts only a new successful observation from
// this collection attempt. Rate-card success and retained historical data are
// insufficient. Positive wallet funds cannot override a depleted key quota.
func UpstreamBalanceAllowsRecovery(s *UpstreamBillingProbeSnapshot, now time.Time) bool {
	return upstreamBalanceEvidence(s, now) == upstreamBalanceFunded
}

func UpstreamBalanceConfirmsExhaustion(snapshot *UpstreamBillingProbeSnapshot, now time.Time) bool {
	return upstreamBalanceEvidence(snapshot, now) == upstreamBalanceDepleted
}

type upstreamBalanceState uint8

const (
	upstreamBalanceUnknown upstreamBalanceState = iota
	upstreamBalanceFunded
	upstreamBalanceDepleted
)

func upstreamBalanceEvidence(snapshot *UpstreamBillingProbeSnapshot, now time.Time) upstreamBalanceState {
	if snapshot == nil || snapshot.Balance == nil || snapshot.LastAttemptAt.IsZero() {
		return upstreamBalanceUnknown
	}
	balance := snapshot.Balance
	if balance.Status != UpstreamBillingProbeStatusOK || balance.LastError != "" ||
		(balance.HTTPStatus != 0 && (balance.HTTPStatus < 200 || balance.HTTPStatus >= 300)) ||
		!opsFresh(balance.ReceivedAt, balance.FreshUntil, now) || !balance.ReceivedAt.Equal(snapshot.LastAttemptAt) ||
		!balance.LastAttemptAt.Equal(snapshot.LastAttemptAt) {
		return upstreamBalanceUnknown
	}
	data := balance.Data
	if data["is_valid"] != true || (data["unlimited"] != nil && data["unlimited"] != false) {
		return upstreamBalanceUnknown
	}
	if value, exists := data["expires_at"]; exists {
		expires, _ := value.(string)
		until, err := time.Parse(time.RFC3339, expires)
		if err != nil || !now.Before(until) {
			return upstreamBalanceUnknown
		}
	}
	remaining, valid := opsNumber(data["remaining"])
	if !valid {
		return upstreamBalanceUnknown
	}
	if _, hasQuota := data["quota_limit"]; hasQuota || data["quota_used"] != nil {
		limit, hasLimit := opsNumber(data["quota_limit"])
		used, hasUsed := opsNumber(data["quota_used"])
		if !hasLimit || !hasUsed || limit <= 0 || used < 0 || data["mode"] != "quota_limited" ||
			data["wallet_balance"] != nil || data["source"] != nil || remaining < 0 || (remaining == 0) != (used >= limit) {
			return upstreamBalanceUnknown
		}
		if remaining == 0 && (data["key_status"] == nil || data["key_status"] == StatusAPIKeyActive || data["key_status"] == StatusAPIKeyQuotaExhausted) {
			return upstreamBalanceDepleted
		}
	}
	if data["key_status"] != nil && data["key_status"] != StatusAPIKeyActive {
		return upstreamBalanceUnknown
	}
	if data["mode"] != nil && data["mode"] != "unrestricted" && data["mode"] != "quota_limited" {
		return upstreamBalanceUnknown
	}
	if value, exists := data["wallet_balance"]; exists {
		wallet, ok := opsNumber(value)
		if !ok || wallet != remaining || data["mode"] == "quota_limited" {
			return upstreamBalanceUnknown
		}
		if data["source"] != nil {
			if data["source"] != "new_api" {
				return upstreamBalanceUnknown
			}
			if raw, hasRaw := data["raw_wallet_balance"]; hasRaw {
				amount, finite := opsNumber(raw)
				if !finite || (amount > 0) != (wallet > 0) {
					return upstreamBalanceUnknown
				}
			}
			if data["token_quota_exhausted"] == true && data["recovery_ready"] == nil {
				return upstreamBalanceDepleted
			}
			if data["recovery_ready"] != true || data["token_quota_exhausted"] != nil {
				return upstreamBalanceUnknown
			}
		}
		if wallet <= 0 {
			return upstreamBalanceDepleted
		}
	} else if data["source"] != nil || remaining <= 0 || data["quota_limit"] == nil {
		return upstreamBalanceUnknown
	}
	if !upstreamBalanceWindowsAvailable(data["windows"]) {
		return upstreamBalanceUnknown
	}
	return upstreamBalanceFunded
}

func upstreamBalanceWindowsAvailable(value any) bool {
	available := func(window map[string]any) bool {
		limit, hasLimit := opsNumber(window["limit"])
		used, hasUsed := opsNumber(window["used"])
		return hasLimit && hasUsed && used >= 0 && used < limit
	}
	switch windows := value.(type) {
	case nil:
		return true
	case []map[string]any:
		for _, window := range windows {
			if !available(window) {
				return false
			}
		}
	case []any:
		for _, item := range windows {
			window, _ := item.(map[string]any)
			if !available(window) {
				return false
			}
		}
	default:
		return false
	}
	return true
}
