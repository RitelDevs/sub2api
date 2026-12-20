package service

import (
	"context"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

type openAIRoute429PreferAPIKey struct{}

// WithOpenAIRoute429PreferAPI marks a single request-scoped escape attempt so
// load-balance selection evaluates eligible same-model API accounts ahead of
// stressed OAuth subscription accounts. Passing false clears the preference.
func WithOpenAIRoute429PreferAPI(ctx context.Context, prefer bool) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, openAIRoute429PreferAPIKey{}, prefer)
}

func openAIRoute429PreferAPIFromContext(ctx context.Context) bool {
	if ctx == nil {
		return false
	}
	prefer, _ := ctx.Value(openAIRoute429PreferAPIKey{}).(bool)
	return prefer
}

// IsOpenAIRouteRateLimitExceededBody strictly matches a structured upstream
// route_rate_limit_exceeded JSON error body.
func IsOpenAIRouteRateLimitExceededBody(body []byte) bool {
	if len(body) == 0 || !openAIEncryptedJSONUnambiguous(body) {
		return false
	}
	root := gjson.ParseBytes(body)
	if !openAIWSOnlyFields(root, "detail", "error") ||
		!openAIWSOnlyFields(root.Get("error"), "code", "message", "type") ||
		root.Get("error.code").String() != "route_rate_limit_exceeded" {
		return false
	}
	if root.Get("detail").Exists() && root.Get("detail").Type != gjson.String {
		return false
	}
	return true
}

func isCanonicalOpenAIResponsesPath(rawPath string) bool {
	path := strings.TrimRight(strings.TrimSpace(rawPath), "/")
	switch path {
	case "/v1/responses", "/responses", "/backend-api/codex/responses":
		return true
	default:
		return false
	}
}

func (s *OpenAIGatewayService) canSafelyMoveUnsentOpenAIRoute429(
	ctx context.Context,
	c *gin.Context,
	account *Account,
	body []byte,
	failure *UpstreamFailoverError,
	requireUnpinned bool,
) (int64, bool) {
	if s == nil || c == nil || c.Request == nil || account == nil || failure == nil {
		return 0, false
	}
	if failure.StatusCode != http.StatusTooManyRequests ||
		!failure.RetryableOnSameAccount ||
		failure.SameAccountRetryOnly() ||
		failure.SameAccountRetryDeadline.IsZero() ||
		failure.QuotaRejectedBeforeExecution ||
		failure.ErrorBodyTruncated ||
		failure.recoveredRoute != nil {
		return 0, false
	}
	if ctx.Err() != nil || c.Request.Context().Err() != nil {
		return 0, false
	}
	// Non-semantic wait heartbeats commit HTTP 200 without emitting model output
	// and must not block a safe pre-output failover; any semantic byte still blocks.
	if OpenAIStreamSemanticOutputStarted(c) {
		return 0, false
	}
	if !isCanonicalOpenAIResponsesPath(c.Request.URL.Path) ||
		GetOpenAIClientTransport(c) == OpenAIClientTransportWS ||
		IsOpenAIResponsesCompactPath(c) {
		return 0, false
	}
	if !usesOpenAIOAuthRetryAffinity(account) ||
		account.IsShadow() ||
		account.IsOpenAIAgentIdentity() ||
		account.IsOpenAIPersonalAccessToken() ||
		account.IsOpenAIPassthroughEnabled() ||
		account.Extra[GatewayBorrowModelsKey] != nil ||
		openAICompositePoolActive(ctx) {
		return 0, false
	}
	groupID, scoped := openAITurnAdmissionGroupFromContext(c)
	_, guardian := openAIGuardianParentAffinityFromContext(ctx)
	if !scoped || guardian || s.strictOpenAISessionAffinity(&groupID, PlatformOpenAI, "") {
		return 0, false
	}
	if ctx.Value(openAIWSPortabilityClientSourceKey{}) != openAIWSQuotaPortable ||
		openAIWSPayloadPortability(body) != openAIWSQuotaPortable {
		return 0, false
	}
	if openAIAgentRecoveryBound(ctx) ||
		OpenAIAgentRecoveryNoReplay(ctx) ||
		openAIAgentRecoveryPreservesHistory(ctx) ||
		agentIdentityTaskRecoveryWasTried(ctx) ||
		isControlledExperiment(ctx) ||
		ctx.Value(qualityProbeContextKey{}) != nil ||
		extractOpenAICodexTurnState(c.Request.Header) != "" {
		return 0, false
	}
	if requireUnpinned && openAISameAccountRetryFromContext(ctx).accountID != 0 {
		return 0, false
	}
	if s.openAIExecutionScopeBound(c, body, groupID) || !IsOpenAIRouteRateLimitExceededBody(failure.ResponseBody) {
		return 0, false
	}
	return groupID, true
}

func (s *OpenAIGatewayService) openAIExecutionScopeBound(request *gin.Context, body []byte, groupID int64) bool {
	if scope, _ := resolveOpenAIWSExecutionScope(request, body, getAPIKeyIDFromContext(request)); scope != "" {
		if store := s.getOpenAIWSStateStore(); store != nil {
			_, turnBound := store.GetSessionTurnState(groupID, scope)
			_, connectionBound := store.GetSessionConn(groupID, scope)
			return turnBound || connectionBound
		}
	}
	return false
}

func (s *OpenAIGatewayService) isEligibleSameModelOpenAIAPIFallback(
	ctx context.Context,
	candidate *Account,
	groupID *int64,
	model string,
	excludeAccountID int64,
) bool {
	if s == nil || candidate == nil || candidate.ID == excludeAccountID || candidate.Type != AccountTypeAPIKey {
		return false
	}
	if !candidate.IsSchedulable() || !s.openAIAccountMatchesRequestGroup(ctx, candidate, groupID) {
		return false
	}
	model = strings.TrimSpace(model)
	if model == "" || !candidate.IsModelSupported(model) || candidate.GetMappedModel(model) != model {
		return false
	}
	if !openai_compat.ShouldUseResponsesAPI(candidate.Extra) {
		return false
	}
	if s.isOpenAIAccountRequestRuntimeBlocked(candidate, model, false) {
		return false
	}
	return true
}

// HasEligibleOpenAISameModelAPIFallback reports whether at least one schedulable,
// non-blocked OpenAI API-key account in the request group supports the exact
// same outbound model on native Responses.
func (s *OpenAIGatewayService) HasEligibleOpenAISameModelAPIFallback(
	ctx context.Context,
	groupID *int64,
	model string,
	excluded map[int64]struct{},
	excludeAccountID int64,
) bool {
	if s == nil || groupID == nil || *groupID <= 0 || strings.TrimSpace(model) == "" {
		return false
	}
	mergedExcluded := make(map[int64]struct{}, len(excluded)+1)
	for id := range excluded {
		mergedExcluded[id] = struct{}{}
	}
	if excludeAccountID > 0 {
		mergedExcluded[excludeAccountID] = struct{}{}
	}
	candidates, err := s.listSchedulableAccountsForRequest(ctx, groupID, PlatformOpenAI, model, false, mergedExcluded)
	if err != nil {
		return false
	}
	for i := range candidates {
		if s.isEligibleSameModelOpenAIAPIFallback(ctx, &candidates[i], groupID, model, excludeAccountID) {
			return true
		}
	}
	return false
}

// ShouldMoveOpenAIRoute429BeforePin returns true when a fresh, unsent, portable
// Responses request hit structured route_rate_limit_exceeded on an OAuth account
// and an eligible same-model API fallback is immediately available.
func (s *OpenAIGatewayService) ShouldMoveOpenAIRoute429BeforePin(
	ctx context.Context,
	c *gin.Context,
	account *Account,
	body []byte,
	model string,
	failure *UpstreamFailoverError,
	excluded map[int64]struct{},
) bool {
	groupID, ok := s.canSafelyMoveUnsentOpenAIRoute429(ctx, c, account, body, failure, true)
	if !ok {
		return false
	}
	if strings.TrimSpace(model) == "" {
		model = gjson.GetBytes(body, "model").String()
	}
	return s.HasEligibleOpenAISameModelAPIFallback(ctx, &groupID, model, excluded, account.ID)
}

// ShouldEscapePinnedOpenAIRoute429ToAPI validates the same strict safety
// boundary after a pinned same-account retry owner loses eligibility during
// backoff.
func (s *OpenAIGatewayService) ShouldEscapePinnedOpenAIRoute429ToAPI(
	ctx context.Context,
	c *gin.Context,
	account *Account,
	body []byte,
	model string,
	failure *UpstreamFailoverError,
	excluded map[int64]struct{},
) bool {
	groupID, ok := s.canSafelyMoveUnsentOpenAIRoute429(ctx, c, account, body, failure, false)
	if !ok {
		return false
	}
	if strings.TrimSpace(model) == "" {
		model = gjson.GetBytes(body, "model").String()
	}
	return s.HasEligibleOpenAISameModelAPIFallback(ctx, &groupID, model, excluded, account.ID)
}

// RecheckOpenAISameAccountRetryOwner authoritatively re-verifies account
// schedulability, snapshot state, runtime block status, and RPM eligibility
// after a same-account retry backoff completes.
func (s *OpenAIGatewayService) RecheckOpenAISameAccountRetryOwner(
	ctx context.Context,
	groupID *int64,
	account *Account,
	model string,
) bool {
	if s == nil || account == nil || account.ID <= 0 {
		return false
	}
	if !OpenAISameAccountRetryAdmissible(ctx, account.ID) {
		return false
	}
	fresh := account
	if s.schedulerSnapshot != nil {
		if snap, err := s.schedulerSnapshot.GetAccount(ctx, account.ID); err == nil && snap != nil {
			fresh = snap
		}
	} else if s.accountRepo != nil {
		if loaded, err := s.accountRepo.GetByID(ctx, account.ID); err == nil && loaded != nil {
			fresh = loaded
		}
	}
	if !fresh.IsSchedulable() {
		return false
	}
	if groupID != nil && *groupID > 0 && !s.openAIAccountMatchesRequestGroup(ctx, fresh, groupID) {
		return false
	}
	model = strings.TrimSpace(model)
	if model != "" {
		if !fresh.IsModelSupported(model) || s.isOpenAIAccountRequestRuntimeBlocked(fresh, model, false) {
			return false
		}
	} else if s.isOpenAIAccountRuntimeBlocked(fresh) {
		return false
	}
	if fresh.IsOpenAIOAuth() {
		allowed, _, err := s.OpenAIRPMSchedulable(ctx, fresh, true)
		if err != nil || !allowed {
			return false
		}
	}
	return true
}
