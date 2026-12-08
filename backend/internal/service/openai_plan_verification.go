package service

import (
	"context"
	"log/slog"
	"time"
)

const openAIPlanVerificationKey = "openai_plan_verification"

// A quota response can prompt the next background scan to verify the plan.
// It cannot change model admission or release a credential cooldown.
func requestOpenAIPlanVerification(ctx context.Context, repo AccountRepository, account *Account, plan string, now time.Time) {
	if oauthAccountDefaultsPlanKey(plan) == "" || account.GetOpenAIRefreshToken() == "" || account.GetOpenAIAccessToken() == "" {
		return
	}
	hint, _ := account.Extra[openAIPlanVerificationKey].(map[string]any)
	checked, _ := time.Parse(time.RFC3339, stringField(hint, "observed_at"))
	if !checked.IsZero() && now.Before(checked.Add(time.Hour)) {
		return
	}
	hint = map[string]any{
		"observed_at": now.UTC().Format(time.RFC3339),
		"version":     account.GetCredential("_token_version"),
		"fingerprint": openAIRejectedTokenFingerprint(account.GetOpenAIAccessToken()),
	}
	if err := repo.UpdateExtra(ctx, account.ID, map[string]any{openAIPlanVerificationKey: hint}); err != nil {
		slog.Warn("openai_plan_verification_queue_failed", "account_id", account.ID)
	}
}

func openAIPlanVerificationDue(account *Account, now time.Time) bool {
	hint, _ := account.Extra[openAIPlanVerificationKey].(map[string]any)
	observed, _ := time.Parse(time.RFC3339, stringField(hint, "observed_at"))
	return !observed.IsZero() && !now.Before(observed) && now.Before(observed.Add(time.Hour)) &&
		stringField(hint, "version") == account.GetCredential("_token_version") &&
		stringField(hint, "fingerprint") == openAIRejectedTokenFingerprint(account.GetOpenAIAccessToken())
}
