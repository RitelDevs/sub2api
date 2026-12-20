package service

import (
	"bytes"
	"context"
	"net/http"
	"slices"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

func UpstreamBalanceProtectionEnabled(account *Account) bool {
	return account != nil && account.IsOpenAIApiKey() && upstreamBillingProbeEnabled(account) &&
		!upstreamBillingProbeTargetIsOfficialAPI(account.GetCredential("base_url"))
}

var incompleteWalletResponse = []byte(`{"error":{"message":"Upstream rejection could not be confirmed"}}`)

func guardIncompleteWalletBody(status int, body []byte, complete bool) []byte {
	if status == http.StatusForbidden && !complete {
		return bytes.Clone(incompleteWalletResponse)
	}
	return body
}

func isIncompleteWallet403(status int, body []byte) bool {
	if status != http.StatusForbidden {
		return false
	}
	if bytes.Equal(body, incompleteWalletResponse) {
		return true
	}
	for _, field := range []string{"usage", "output", "response", "result", "choices", "completed_at", "response_id"} {
		if gjson.GetBytes(body, field).Exists() || gjson.GetBytes(body, "error."+field).Exists() {
			return true
		}
	}
	if !isOpenAIWallet403Body(body) {
		lower := bytes.ToLower(body)
		for _, term := range []string{"insufficient user balance", "insufficient account balance", "insufficient balance", "insufficient_balance"} {
			if bytes.Contains(lower, []byte(term)) {
				return true
			}
		}
	}
	return false
}

func (s *OpenAIGatewayService) walletRetryPermitted(ctx context.Context, request *gin.Context, account *Account, body []byte, attempts int, verifiedHistory bool) bool {
	if attempts != 1 || request == nil || request.Request == nil || ctx.Err() != nil || request.Request.Context().Err() != nil ||
		!isCanonicalOpenAIResponsesPath(request.Request.URL.Path) || GetOpenAIClientTransport(request) == OpenAIClientTransportWS ||
		OpenAIStreamSemanticOutputStarted(request) || isControlledExperiment(ctx) || ctx.Value(qualityProbeContextKey{}) != nil ||
		account.IsShadow() || account.IsOpenAIPassthroughEnabled() || account.IsExcelBPSEnabled() || account.IsOpenAIAgentIdentity() ||
		account.Extra[GatewayBorrowModelsKey] != nil || openAICompositePoolActive(ctx) || agentIdentityTaskRecoveryWasTried(ctx) {
		return false
	}
	groupID, scoped := openAITurnAdmissionGroupFromContext(request)
	_, guardian := openAIGuardianParentAffinityFromContext(ctx)
	if !scoped || guardian || s.strictOpenAISessionAffinity(&groupID, PlatformOpenAI, "") ||
		extractOpenAICodexTurnState(request.Request.Header) != "" || IsOpenAIResponsesCompactPath(request) ||
		openAISameAccountRetryFromContext(ctx).accountID != 0 || s.openAIExecutionScopeBound(request, body, groupID) {
		return false
	}
	if openAIAgentRecoveryPreservesHistory(ctx) {
		recovery := openAIAgentRecoveryFromContext(ctx)
		if !verifiedHistory || !recovery.disableOwnerBinding || !recovery.nativeReplayPrepared || recovery.delivery == nil ||
			recovery.lookupErr != nil || recovery.conflict || len(recovery.keys) == 0 || len(recovery.keys) != len(recovery.items) ||
			!openAIWSCompletedToolInputs(recovery.replaySource) || openAIWSFullHistoryHasOwnedResource(parseRawJSONView(recovery.replaySource), 0) {
			return false
		}
		for _, key := range recovery.keys {
			owner, known := recovery.completedOwners[key]
			if !known || !recovery.known[key] || owner.accountID <= 0 || owner.pending != "" || owner.failed || owner.conflicted {
				return false
			}
		}
		return true
	}
	return !openAIAgentRecoveryBound(ctx) && !OpenAIAgentRecoveryNoReplay(ctx) &&
		ctx.Value(openAIWSPortabilityClientSourceKey{}) == openAIWSQuotaPortable &&
		openAIWSPayloadPortability(body) == openAIWSQuotaPortable
}

type openAIWalletBackupKey struct{}

type openAIWalletBackup struct {
	model        string
	effort       string
	mode         string
	controls     openAI409ControlFingerprints
	instructions bool
}

func walletReasoningEffort(body []byte, model string) string {
	_, effort := latestResponsesInputEffort(body, recognizedResponsesEffort(model))
	if effort == "" {
		effort = firstNonEmpty(gjson.GetBytes(body, "reasoning.effort").String(), gjson.GetBytes(body, "reasoning_effort").String())
	}
	return strings.ToLower(strings.TrimSpace(effort))
}

func WithOpenAIWalletBackup(ctx context.Context, model string, body []byte) context.Context {
	if history := openAIAgentRecoveryFromContext(ctx); history.preservesHistory() {
		strict := *history
		strict.requireCompletedOwners = true
		ctx = context.WithValue(ctx, openAIAgentRecoveryContextKey{}, &strict)
	}
	return context.WithValue(ctx, openAIWalletBackupKey{}, &openAIWalletBackup{
		model:        model,
		effort:       walletReasoningEffort(body, model),
		mode:         gjson.GetBytes(body, "reasoning.mode").String(),
		controls:     openAI409FingerprintControls(body),
		instructions: strings.TrimSpace(gjson.GetBytes(body, "instructions").String()) != "",
	})
}

func (backup *openAIWalletBackup) preservesControls(body []byte) bool {
	if (backup.effort != "" && walletReasoningEffort(body, backup.model) != backup.effort) ||
		(backup.mode != "" && gjson.GetBytes(body, "reasoning.mode").String() != backup.mode) {
		return false
	}
	actual := openAI409FingerprintControls(body)
	for index, field := range openAI409ControlFields {
		if field == "instructions" && !backup.instructions {
			continue
		}
		if !backup.controls.observed[index] || !actual.observed[index] || backup.controls.values[index] != actual.values[index] {
			return false
		}
	}
	return true
}

func (s *OpenAIGatewayService) WalletBackupEligible(ctx context.Context, account *Account, groupID *int64, requested, required string, body []byte) bool {
	return account != nil && groupID != nil && *groupID > 0 && account.IsSchedulable() &&
		accountAllowedByAPIKeyGroup(ctx, account) && s.openAIAccountMatchesRequestGroup(ctx, account, groupID) &&
		s.walletBackupRouteCompatible(ctx, account, requested, required, body) &&
		!s.isOpenAIAccountRequestRuntimeBlocked(account, required, false)
}

func (s *OpenAIGatewayService) walletBackupRouteCompatible(ctx context.Context, account *Account, requested, required string, body []byte) bool {
	if strings.TrimSpace(required) == "" || !(account.IsOpenAIApiKey() || account.IsOpenAIOAuth()) ||
		account.IsShadow() || account.IsOpenAIAgentIdentity() || account.IsSIWCEnabled() ||
		account.IsExcelBPSEnabled() || account.IsOpenAIPassthroughEnabled() || account.Extra[GatewayBorrowModelsKey] != nil ||
		!account.IsModelSupported(requested) || ResolveOpenAIAccountUpstreamModelForRequest(account, requested, false) != required {
		return false
	}
	if account.IsOpenAIApiKey() {
		return openai_compat.ShouldUseResponsesAPI(account.Extra) && !shouldForwardOpenAIResponsesViaChatCompletions(account, body) &&
			(shouldPreserveOpenAIResponsesNoneReasoningEffort(account, requested) || walletReasoningEffort(body, required) != "none")
	}
	if (account.IsPrismBrowserEnabledForModel(requested) && s.prismBrowserGloballyEnabled(ctx)) ||
		(!isOpenAIGPT6Model(required) && gjson.GetBytes(body, "reasoning.mode").String() != "") {
		return false
	}
	if requested == "gpt-6-astra" && required == requested {
		anchor := s.cfg.AstraRouting(ctx).WSSession
		if anchor.Enabled && slices.Contains(anchor.AccountIDs, account.ID) {
			return false
		}
	}
	compatible := true
	parseRawJSONView(body).ForEach(func(key, value gjson.Result) bool {
		compatible = !(key.Str == "store" && value.Bool()) && (value.Type == gjson.Null || !slices.Contains(openAICodexOAuthUnsupportedFields, key.Str))
		return compatible
	})
	return compatible
}
