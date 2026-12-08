package service

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
)

// The fresh token response is kept separate from merged credentials. Stored
// claims or an old expiry date cannot prove this rotation's owner or plan.
func refreshWithOpenAIEvidence(ctx context.Context, r TokenRefresher, a *Account) (map[string]any, *OpenAITokenInfo, error) {
	if openAI, ok := r.(interface {
		refreshWithEvidence(context.Context, *Account) (map[string]any, *OpenAITokenInfo, error)
	}); ok {
		return openAI.refreshWithEvidence(ctx, a)
	}
	credentials, err := r.Refresh(ctx, a)
	return credentials, nil, err
}

// Used by admin refresh endpoints after their usual scope/permission checks.
type OpenAIAdminRefresh struct {
	Expected        *Account
	Token           *OpenAITokenInfo
	reauthorization bool
	extra           map[string]any
}

type openAIReauthRefreshKey struct{}

// Prepare an administrator's newly exchanged credentials before merging the old
// document. Applying a new Free plan takes the same guarded path as a refresh.
func OpenAIReauthorizationRefresh(a *Account, credentials, extra map[string]any) *OpenAIAdminRefresh {
	if !a.IsOpenAIOAuth() || a.IsOpenAIAgentIdentity() || a.IsOpenAIPersonalAccessToken() || a.IsShadow() {
		return nil
	}
	token := &OpenAITokenInfo{AccessToken: reauthMapString(credentials, "access_token"), IDToken: reauthMapString(credentials, "id_token"), PlanType: reauthMapString(credentials, "plan_type")}
	_, _, free := freshOpenAIRefreshPlan(token)
	if !free && !hasOpenAIRejectedAccessToken(a) && !isOpenAIRefreshReviewMessage(a.ErrorMessage) {
		return nil
	}
	return &OpenAIAdminRefresh{Expected: a, Token: token, reauthorization: true, extra: extra}
}

func isOpenAIRefreshReviewMessage(reason string) bool {
	return reason == OpenAIRefreshOutcomeUnknownReason || reason == openAIRefreshPlanHold || reason == openAIRefreshModelsHold || reason == openAIRefreshIdentityHold
}

// A deliberate reauthorization owns only the error that it observed before
// exchanging credentials. Re-basing an unrelated account edit does not extend it.
func OpenAIRefreshCanRestoreAuthError(ctx context.Context, a *Account) bool {
	intent, _ := ctx.Value(openAIReauthRefreshKey{}).(*OpenAIAdminRefresh)
	if intent == nil || !intent.reauthorization || intent.Expected == nil || a == nil || a.ID != intent.Expected.ID || a.Status != StatusError || a.Status != intent.Expected.Status || a.ErrorMessage != intent.Expected.ErrorMessage {
		return false
	}
	return guardV2PersistedAuthFailure(a) || isOpenAIRefreshReviewMessage(a.ErrorMessage) || a.ErrorMessage == "OpenAI OAuth credential refresh requires reauthorization"
}

// The worker's lease, credential snapshot and model-admission inputs must all
// still match when credentials, account status and task outcome are published.
type OpenAIReauthEntitlementGuard struct {
	ExpectedExtra  map[string]any
	ExpectedStatus string
	ExpectedError  string
	PolicyRevision *string
	Quarantine     string
}

type openAIRefreshDecision struct {
	credentials map[string]any
	quarantine  string
	revision    *string
}

func sameOpenAIRefreshOwner(a *Account, fresh *OpenAITokenInfo) bool {
	if a == nil || fresh == nil || a.GetCredential("chatgpt_account_id") == "" {
		return false
	}
	id, ok := reauthIdentityClaims(fresh.IDToken)
	if fresh.IDToken != "" && !ok {
		return false
	}
	info := *fresh
	if resolveReauthAccessIdentity(&info, id) != "" || info.ChatGPTAccountID != a.GetCredential("chatgpt_account_id") {
		return false
	}
	oldUser := strings.TrimSpace(a.GetCredential("chatgpt_user_id"))
	if oldUser != "" && oldUser != info.ChatGPTUserID {
		return false
	}
	oldID, _ := reauthIdentityClaims(a.GetCredential("id_token"))
	access, _ := reauthIdentityClaims(fresh.AccessToken)
	if id.sub != "" && access.sub != "" && id.sub != access.sub {
		return false
	}
	subject := firstNonEmptyReauth(id.sub, access.sub)
	if oldID.sub != "" && subject != "" && oldID.sub != subject {
		return false
	}
	return oldUser != "" || (oldID.sub != "" && oldID.sub == subject)
}

// Verify the plan against each independently reported source. An observed Free
// claim still triggers isolation when another source reports a paid plan.
func freshOpenAIRefreshPlan(info *OpenAITokenInfo) (plan string, verified, reportsFree bool) {
	if info == nil {
		return "", false, false
	}
	consistent := true
	reportsFree = info.PlanType == "free"
	observe := func(value string) {
		value = strings.TrimSpace(value)
		if value == "" {
			return
		}
		reportsFree = reportsFree || value == "free"
		if plan != "" && value != plan {
			consistent = false
		}
		plan = value
	}
	for _, raw := range []string{info.IDToken, info.AccessToken} {
		if claims, err := openai.DecodeIDToken(raw); err == nil && claims.OpenAIAuth != nil {
			observe(claims.OpenAIAuth.ChatGPTPlanType)
		}
	}
	if source := info.planAccountInfo; source != nil {
		// accounts/check may include another subscription from the same login.
		candidate := *info
		id, _ := reauthIdentityClaims(info.IDToken)
		if resolveReauthAccessIdentity(&candidate, id) == "" && candidate.ChatGPTAccountID != "" && candidate.ChatGPTAccountID == source.AccountID {
			observe(source.PlanType)
		}
	}
	return plan, consistent && plan != "" && (info.PlanType == "" || info.PlanType == plan), reportsFree
}

const openAIRefreshIdentityHold = "OpenAI OAuth refresh requires review: could not verify the same workspace and user"
const openAIRefreshPlanHold = "OpenAI OAuth refresh requires review: current plan could not be verified"
const openAIRefreshModelsHold = "OpenAI OAuth refresh requires review: Free model whitelist could not be enforced"

func prepareOpenAIRefresh(ctx context.Context, repo OpenAIRefreshEntitlementRepository, a *Account, replacement map[string]any, fresh *OpenAITokenInfo) openAIRefreshDecision {
	result := openAIRefreshDecision{credentials: maps.Clone(replacement)}
	plan, verified, reportedFree := freshOpenAIRefreshPlan(fresh)
	forced := hasOpenAIRejectedAccessToken(a) || (a.Status == StatusError && isOpenAIRefreshReviewMessage(a.ErrorMessage))
	if !forced && !reportedFree && !(a.GetCredential("plan_type") != "free" && replacement["plan_type"] == "free") {
		return result
	}
	if !sameOpenAIRefreshOwner(a, fresh) {
		result.credentials = maps.Clone(a.Credentials)
		result.quarantine = openAIRefreshIdentityHold
		return result
	}
	if !verified || oauthAccountDefaultsPlanKey(plan) == "" {
		result.quarantine = openAIRefreshPlanHold
		return result
	}
	result.credentials["plan_type"] = plan
	if plan != "free" {
		return result
	}
	if repo == nil {
		result.quarantine = openAIRefreshModelsHold
		return result
	}
	defaults, revision, err := repo.OpenAIRefreshAccountDefaults(ctx)
	if err != nil || defaults == nil || revision == "" || (a.IsOpenAIPassthroughEnabled() && !a.IsOpenAIPassthroughModelFilterEnabled()) {
		result.quarantine = openAIRefreshModelsHold
		return result
	}
	candidate := *a
	candidate.Credentials = result.credentials
	mapping, applicable := OAuthAccountModelMapping(defaults, &candidate)
	// The manual reauthorization endpoint merges OAuth metadata into Extra after
	// credentials commit. Both the current and requested filter must be enforceable.
	if intent, _ := ctx.Value(openAIReauthRefreshKey{}).(*OpenAIAdminRefresh); intent != nil && len(intent.extra) > 0 {
		candidate.Extra = MergeCredentials(a.Extra, maps.Clone(intent.extra))
		if candidate.IsOpenAIPassthroughEnabled() && !candidate.IsOpenAIPassthroughModelFilterEnabled() {
			result.quarantine = openAIRefreshModelsHold
			return result
		}
		after, ok := OAuthAccountModelMapping(defaults, &candidate)
		if !ok {
			result.quarantine = openAIRefreshModelsHold
			return result
		}
		for src, dst := range mapping {
			if after[src] != dst {
				delete(mapping, src)
			}
		}
	}

	if !applicable || len(mapping) == 0 {
		result.quarantine = openAIRefreshModelsHold
		return result
	}
	previous := *a
	whitelist := make(map[string]any, len(mapping))
	for src, dst := range mapping {
		if src == "" || dst == "" || strings.ContainsAny(src+dst, "*?") {
			result.quarantine = openAIRefreshModelsHold
			return result
		}
		if previous.IsModelSupported(src) {
			whitelist[src] = dst
		}
	}
	if len(whitelist) == 0 {
		result.quarantine = openAIRefreshModelsHold
		return result
	}
	result.credentials["model_mapping"] = whitelist
	result.credentials[OpenAIModelMappingModeKey] = "whitelist"
	result.revision = &revision
	return result
}

var errOpenAIRefreshReview = errors.New("OpenAI OAuth credential rotation isolated")

func (r openAIRefreshDecision) holdError() error {
	if r.quarantine == "" {
		return nil
	}
	return &providerCycleContainmentRefreshError{err: fmt.Errorf("%w: %s", errOpenAIRefreshReview, r.quarantine)}
}
