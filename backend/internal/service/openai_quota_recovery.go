package service

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/tidwall/gjson"
)

// Capture the generation before the upstream request. A later read would allow
// an older successful probe to clear a newer 429. Never recover unrelated state.
type openAIQuotaRecoveryObservation struct {
	accountID int64
	NativeRateLimitClearObservation
}

func observeOpenAIQuotaRecovery(account *Account, now time.Time) *openAIQuotaRecoveryObservation {
	if account == nil || !account.IsOpenAIOAuth() || account.IsShadow() || account.ID <= 0 ||
		account.Status != StatusActive || !account.Schedulable || account.IsOpenAIAgentIdentity() ||
		account.RateLimitedAt == nil || account.RateLimitResetAt == nil ||
		account.RateLimitedAt.After(now) || !account.RateLimitResetAt.After(now) {
		return nil
	}
	token, _ := account.Credentials["access_token"].(string)
	workspace, validWorkspace := account.Credentials["chatgpt_account_id"].(string)
	if strings.TrimSpace(token) == "" || (!validWorkspace && account.Credentials["chatgpt_account_id"] != nil) {
		return nil
	}
	observed := NativeRateLimitClearObservation{
		RateLimitedAt:          *account.RateLimitedAt,
		RateLimitResetAt:       *account.RateLimitResetAt,
		ProxyID:                cloneInt64Pointer(account.ProxyID),
		AccessTokenSHA256:      hashToken(token),
		ChatGPTAccountIDSHA256: hashToken(workspace),
	}
	if !observed.Valid() {
		return nil
	}
	return &openAIQuotaRecoveryObservation{account.ID, observed}
}

func (observed *openAIQuotaRecoveryObservation) matchesProxy(account *Account, proxyURL string) bool {
	if observed.ProxyID == nil {
		return proxyURL == ""
	}
	return account.Proxy != nil && account.Proxy.ID == *observed.ProxyID && proxyURL != "" && account.Proxy.URL() == proxyURL
}

func explicitQuotaZero(raw string) bool {
	return raw == "0" || (len(raw) > 2 && strings.HasPrefix(raw, "0.") && strings.Trim(raw[2:], "0") == "")
}

func openAIQuotaRecoveryHeadersValid(headers http.Header, requireWindows bool) bool {
	for name, values := range headers {
		key := strings.ToLower(name)
		switch key {
		case "retry-after":
			return false
		case "x-codex-allowed", "x-codex-primary-allowed", "x-codex-secondary-allowed":
			if len(values) != 1 || values[0] != "true" {
				return false
			}
		case "x-codex-limit-reached", "x-codex-primary-limit-reached", "x-codex-secondary-limit-reached":
			if len(values) != 1 || values[0] != "false" {
				return false
			}
		case "x-codex-primary-used-percent", "x-codex-secondary-used-percent",
			"x-codex-primary-window-minutes", "x-codex-secondary-window-minutes",
			"x-codex-primary-reset-after-seconds", "x-codex-secondary-reset-after-seconds":
			if len(values) != 1 || name != http.CanonicalHeaderKey(name) {
				return false
			}
			requireWindows = true
		}
	}
	if !requireWindows {
		return true
	}
	primary, secondary := headers.Get("x-codex-primary-window-minutes"), headers.Get("x-codex-secondary-window-minutes")
	if !((primary == "300" && secondary == "10080") || (primary == "10080" && secondary == "300")) {
		return false
	}
	for _, prefix := range []string{"x-codex-primary-", "x-codex-secondary-"} {
		if !explicitQuotaZero(headers.Get(prefix + "used-percent")) {
			return false
		}
		if values := headers.Values(prefix + "reset-after-seconds"); len(values) > 0 {
			seconds, err := strconv.Atoi(values[0])
			minutes, _ := strconv.Atoi(headers.Get(prefix + "window-minutes"))
			if err != nil || seconds <= 0 || seconds > minutes*60 {
				return false
			}
		}
	}
	return true
}

// Only a complete, newly observed zero-usage snapshot is evidence of a reset.
// Do not combine partial responses with cached Extra or UI-derived zeroes.
func recoverOpenAIQuotaRateLimit(ctx context.Context, repo AccountRepository, observed *openAIQuotaRecoveryObservation, updates map[string]any) {
	if observed == nil || updates["codex_5h_window_minutes"] != 300 || updates["codex_7d_window_minutes"] != 10080 {
		return
	}
	if _, invalid := updates[openAI429WeeklyInvalidAtKey]; invalid {
		return
	}
	for _, key := range []string{"codex_5h_used_percent", "codex_7d_used_percent"} {
		used, ok := updates[key].(float64)
		if !ok || used != 0 {
			return
		}
	}
	updated, ok := updates["codex_usage_updated_at"].(string)
	if !ok {
		return
	}
	updatedAt, err := time.Parse(time.RFC3339, updated)
	now := time.Now()
	if err != nil || !updatedAt.After(observed.RateLimitedAt) || updatedAt.After(now) || now.Sub(updatedAt) > openAIProbeCacheTTL {
		return
	}
	recoveryRepo, ok := repo.(NativeRateLimitRecoveryRepository)
	if !ok {
		return
	}
	cleared, err := recoveryRepo.ClearNativeRateLimitIfObserved(ctx, observed.accountID, observed.NativeRateLimitClearObservation)
	if err != nil {
		slog.Warn("openai_quota_recovery_failed", "account_id", observed.accountID, "error", err)
	} else if cleared {
		slog.Info("openai_quota_rate_limit_recovered", "account_id", observed.accountID)
	}
}

func openAIQuotaRecoveryObjectValid(object gjson.Result, fields ...string) bool {
	if !object.IsObject() || hasDuplicateJSONObjectKeys(object) {
		return false
	}
	valid := true
	object.ForEach(func(key, _ gjson.Result) bool {
		for _, field := range fields {
			if key.Str != field && strings.EqualFold(key.Str, field) {
				valid = false
				return false
			}
		}
		return true
	})
	return valid
}

// Decode presence explicitly: the display DTO's zero values cannot distinguish
// an upstream zero from an omitted/null used_percent or limit_reached field.
func openAIQuotaRecoveryUsageUpdates(body []byte, now time.Time) map[string]any {
	if !json.Valid(body) || !utf8.Valid(body) {
		return nil
	}
	root := gjson.ParseBytes(body)
	limit := root.Get("rate_limit")
	if !openAIQuotaRecoveryObjectValid(root, "rate_limit", "error", "account_id", "email") || root.Get("error").Type != gjson.Null ||
		!openAIQuotaRecoveryObjectValid(limit, "allowed", "limit_reached", "primary_window", "secondary_window") ||
		limit.Get("allowed").Type != gjson.True || limit.Get("limit_reached").Type != gjson.False {
		return nil
	}
	updates := map[string]any{"codex_usage_updated_at": now.UTC().Format(time.RFC3339Nano)}
	for _, slot := range []string{"primary_window", "secondary_window"} {
		window := limit.Get(slot)
		if !openAIQuotaRecoveryObjectValid(window, "used_percent", "limit_window_seconds", "reset_at", "reset_after_seconds") ||
			!explicitQuotaZero(window.Get("used_percent").Raw) {
			return nil
		}
		var prefix string
		switch window.Get("limit_window_seconds").Raw {
		case "18000":
			prefix = "codex_5h_"
		case "604800":
			prefix = "codex_7d_"
		default:
			return nil
		}
		seconds := window.Get("limit_window_seconds").Int()
		if reset := window.Get("reset_after_seconds"); reset.Exists() {
			after, err := strconv.ParseInt(reset.Raw, 10, 64)
			if err != nil || after <= 0 || after > seconds {
				return nil
			}
		}
		if reset := window.Get("reset_at"); reset.Exists() {
			stamp, err := strconv.ParseInt(reset.Raw, 10, 64)
			if err != nil || stamp <= now.Unix() || stamp > now.Unix()+seconds {
				return nil
			}
		}
		updates[prefix+"used_percent"] = float64(0)
		updates[prefix+"window_minutes"] = int(seconds / 60)
	}
	if len(updates) != 5 {
		return nil
	}
	return updates
}
