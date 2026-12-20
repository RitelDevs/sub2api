package service

import (
	"context"
	"strings"
)

type openAIRitelSessionAttempt struct {
	accountID int64
	reason    string
	inherited bool
}

func (scheduler *defaultOpenAIAccountScheduler) prepareRitelSessionSelection(ctx context.Context, req *OpenAIAccountScheduleRequest) (*openAIRitelSessionAttempt, bool) {
	preferredID, expired := openAIRitelSessionPreference(ctx, *req)
	if preferredID <= 0 && !expired {
		return nil, false
	}
	matching := preferredID > 0 && preferredID == req.StickyAccountID
	if req.Platform != PlatformOpenAI || !req.SubscriptionPriority || req.GroupID == nil ||
		strings.TrimSpace(req.RequestedModel) == "" || strings.TrimSpace(req.SessionHash) == "" ||
		req.StrictSessionAffinity || req.PreserveStickyBinding || req.DisableStickyEscape ||
		req.GuardianParentAccountID > 0 || req.StickyPreviousAccountID > 0 || strings.TrimSpace(req.PreviousResponseID) != "" ||
		req.RequireCompact || req.RequiredImageCapability != "" ||
		(req.RequiredCapability != "" && req.RequiredCapability != OpenAIEndpointCapabilityChatCompletions && req.RequiredCapability != OpenAIEndpointCapabilityResponses) ||
		openAICompositePoolActive(ctx) || openAIAgentRecoveryBound(ctx) || OpenAIAgentRecoveryNoReplay(ctx) ||
		openAISameAccountRetryFromContext(ctx).accountID > 0 || openAIRoute429PreferAPIFromContext(ctx) ||
		isControlledExperiment(ctx) || ctx.Value(qualityProbeContextKey{}) != nil ||
		(req.EncryptedReasoning && (!matching || expired)) {
		recordOpenAIRitelSessionSelection(ctx, "preferred_api_guarded")
		return nil, false
	}
	if expired {
		if preferredID > 0 {
			recordOpenAIRitelSessionSelection(ctx, "preferred_api_expired")
		} else {
			recordOpenAIRitelSessionSelection(ctx, "preferred_api_unproven")
		}
		if req.StickyAccountID <= 0 {
			return nil, true
		}
		sticky, err := scheduler.service.getSchedulableAccount(ctx, req.StickyAccountID)
		if err == nil && sticky != nil && !sticky.IsOpenAIApiKey() {
			return nil, false
		}
		req.StickyAccountID = 0
		return nil, true
	}
	if req.EncryptedReasoning && !req.StickyWeighted {
		return nil, false
	}
	turn, _ := ctx.Value(ritelSessionContextKey{}).(*OpenAIRitelSessionTurn)
	return &openAIRitelSessionAttempt{accountID: preferredID, reason: "preferred_api_ineligible", inherited: turn != nil && turn.inherited}, true
}

func (scheduler *defaultOpenAIAccountScheduler) ritelSessionAPICandidate(account *Account, accountID int64, req OpenAIAccountScheduleRequest) bool {
	if account == nil || account.ID != accountID || !account.IsOpenAIApiKey() || account.IsShadow() || account.HasManagedOpenAIConnections() ||
		account.IsExcelBPSEnabledForModel(req.RequestedModel) || len(filterEligibleSameModelOpenAIAPIAccounts([]*Account{account}, req.RequestedModel)) != 1 {
		return false
	}
	switch req.RequiredTransport {
	case OpenAIUpstreamTransportAny, OpenAIUpstreamTransportHTTPSSE:
		return true
	case OpenAIUpstreamTransportResponsesWebsocketV2Ingress, OpenAIUpstreamTransportResponsesSharedIngress, OpenAIUpstreamTransportResponsesWebsocketV2:
		return scheduler.service.isOpenAIAccountTransportCompatible(account, OpenAIUpstreamTransportResponsesWebsocketV2, req.RequestedModel)
	case OpenAIUpstreamTransportResponsesWebsocket:
		return scheduler.service.isOpenAIAccountTransportCompatible(account, OpenAIUpstreamTransportResponsesWebsocket, req.RequestedModel)
	default:
		return false
	}
}

func (scheduler *defaultOpenAIAccountScheduler) tryRitelSessionAPI(
	ctx context.Context, req OpenAIAccountScheduleRequest,
	regular []*Account, loads map[int64]*AccountLoadInfo, budget *openAISelectionProbeBudget,
) *AccountSelectionResult {
	attempt := budget.sessionAttempt
	for _, account := range regular {
		if !scheduler.ritelSessionAPICandidate(account, attempt.accountID, req) {
			continue
		}
		if attempt.inherited {
			if scheduler.service.accountRepo == nil || account.gatewayProtocolSource != nil || req.EncryptedReasoning {
				return nil
			}
			if scheduler.service.schedulerSnapshot == nil {
				latest, err := scheduler.service.accountRepo.GetByID(ctx, account.ID)
				if err != nil || !scheduler.ritelSessionAPICandidate(latest, attempt.accountID, req) || !scheduler.service.openAIAccountMatchesRequestGroup(ctx, latest, req.GroupID) {
					return nil
				}
				account = latest
			}
		}
		if scheduler.shouldYieldPriorityLatencySticky(req, account) {
			return nil
		}
		if _, _, _, escape := scheduler.shouldEscapeStickyForRequest(req, account.ID, scheduler.service.openAIStickyEscapeConfig()); escape && !req.EncryptedReasoning {
			return nil
		}
		load := loads[account.ID]
		if load != nil && account.Concurrency > 0 && load.CurrentConcurrency >= account.Concurrency {
			attempt.reason = "preferred_api_busy"
			return nil
		}
		candidate := openAIAccountCandidateScore{account: account, loadKnown: load != nil, loadInfo: load}
		probe := req
		probe.PreserveStickyBinding = true
		result, _, err := scheduler.tryAcquireOpenAISelectionOrderWithBudget(ctx, probe, []openAIAccountCandidateScore{candidate}, budget)
		if err != nil || result == nil || !result.Acquired || !scheduler.ritelSessionAPICandidate(result.Account, attempt.accountID, req) {
			if result != nil && result.ReleaseFunc != nil {
				result.ReleaseFunc()
			}
			attempt.reason = "preferred_api_recheck_failed"
			return nil
		}
		_ = scheduler.service.bindOpenAIStickySessionDuringSelection(ctx, req.GroupID, req.SessionHash, result.Account.ID)
		attempt.reason = "preferred_api_selected"
		return result
	}
	return nil
}
