package service

import (
	"context"
	"net/http"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

type openAIHandshakeRefreshScopeKey struct{}

type openAIHandshakeRefreshScope struct {
	accountID int64
	bound     bool
	model     string
}

// WithOpenAIHandshakeRefreshSelection carries the original scheduler decision into
// the first unsent handshake. A sticky session alone does not prove ownership.
func WithOpenAIHandshakeRefreshSelection(ctx context.Context, decision OpenAIAccountScheduleDecision, model string, first bool) context.Context {
	scope := openAIHandshakeRefreshScope{}
	bound := decision.StickyPreviousHit || OpenAIWSAgentRecoveryBound(ctx)
	if first && decision.SelectedAccountID > 0 && (bound || decision.CandidateCount <= 1) {
		scope = openAIHandshakeRefreshScope{accountID: decision.SelectedAccountID, bound: bound, model: model}
	}
	return context.WithValue(ctx, openAIHandshakeRefreshScopeKey{}, scope)
}

const openAIWSRefreshedCredentialReason GatewayFailureReason = "openai_ws_credential_refreshed"

type openAIRecoveredHandshake struct {
	route            [32]byte
	tokenFingerprint string
}

func checkOpenAIRecoveredHandshake(ctx context.Context, c *gin.Context, accountID int64, token string) error {
	retry := openAISameAccountRetryFromContext(ctx)
	if retry.recoveredRoute == nil {
		return nil
	}
	if !OpenAISameAccountRetryAdmissible(ctx, accountID) ||
		!OpenAIWSIngressCanFailover(ctx, c) || c.Request.Context().Err() != nil ||
		retry.recoveredRoute.tokenFingerprint != openAIRejectedTokenFingerprint(token) {
		return denyOpenAITurn("same_account_retry_unavailable")
	}
	if pending := openAIWSIngressReaderFromContext(c).startTurnCancel(ctx, func(string) {}); pending.finish() {
		return NewOpenAIWSClientCloseError(coderws.StatusNormalClosure, "pending response canceled", errOpenAIWSTurnCanceled)
	}
	return nil
}

func openAIRecoveredHandshakePinned(ctx context.Context) bool {
	return openAISameAccountRetryFromContext(ctx).recoveredRoute != nil
}

func (s *OpenAIGatewayService) openAIWSRecoveredHandshakeRetry(ctx context.Context, c *gin.Context, account *Account, model string) error {
	scope, ok := ctx.Value(openAIHandshakeRefreshScopeKey{}).(openAIHandshakeRefreshScope)
	fingerprint := openAIRejectedTokenFingerprintFromContext(ctx)
	if !ok || account == nil || scope.accountID != account.ID || scope.accountID <= 0 || s.openAITokenProvider == nil ||
		!account.IsOpenAIOAuth() || account.IsShadow() || account.IsOpenAIPersonalAccessToken() || s.isAgentIdentityAccount(ctx, account) ||
		account.GetCredential("refresh_token") == "" || account.GetPoolModeRetryCount() <= 0 || fingerprint == "" || openAIRecoveredHandshakePinned(ctx) ||
		c == nil || c.Request == nil || c.Request.Context().Err() != nil || ctx.Err() != nil {
		return nil
	}
	// The streaming forwarder can detach from the HTTP client's cancellation.
	// Bound both the lookup and rotation wait to that client and to the original deadline.
	client := c.Request.Context()
	deadline := time.Now().Add(5 * time.Second)
	if limit, ok := client.Deadline(); ok && limit.Before(deadline) {
		deadline = limit
	}
	retryCtx, cancel := context.WithDeadline(ctx, deadline)
	defer cancel()
	stop := context.AfterFunc(client, cancel)
	defer stop()
	if !scope.bound {
		// CandidateCount can refer to a subscription priority partition. Verify that
		// no other schedulable account exists in the complete group before waiting.
		key := getAPIKeyFromContext(c)
		if key == nil || (s.schedulerSnapshot == nil && s.accountRepo == nil) {
			return nil
		}
		candidates, err := s.listSchedulableAccounts(retryCtx, key.GroupID, PlatformOpenAI)
		if err != nil {
			return nil
		}
		for _, candidate := range candidates {
			if candidate.ID != account.ID && candidate.IsModelSupported(scope.model) && candidate.IsModelAllowedInGroup(key.GroupID, scope.model) {
				return nil
			}
		}
	}
	reader := openAIWSIngressReaderFromContext(c)
	pendingCancel := reader.startTurnCancel(retryCtx, func(string) { cancel() })
	// A rotated refresh token must still be saved if the client disconnects
	// during persistence. The provider owns that bounded write independently.
	refreshed := make(chan *Account, 1)
	go func() {
		fresh, _ := s.openAITokenProvider.RefreshRejectedAccessToken(retryCtx, account, fingerprint)
		refreshed <- fresh
	}()
	var fresh *Account
	select {
	case fresh = <-refreshed:
	case <-retryCtx.Done():
	}
	if pendingCancel.finish() {
		return NewOpenAIWSClientCloseError(coderws.StatusNormalClosure, "pending response canceled", errOpenAIWSTurnCanceled)
	}
	if fresh == nil || retryCtx.Err() != nil || !OpenAIWSIngressCanFailover(retryCtx, c) {
		return nil
	}
	idToken := fresh.GetCredential("id_token")
	if idToken == account.GetCredential("id_token") {
		idToken = ""
	}
	if !sameOpenAIRefreshOwner(account, &OpenAITokenInfo{AccessToken: fresh.GetOpenAIAccessToken(), IDToken: idToken}) {
		return denyOpenAITurn("account_binding_changed")
	}
	if model == "" || scope.model == "" || !fresh.IsModelSupported(scope.model) || !fresh.IsModelSupported(model) {
		return &OpenAITurnAdmissionError{Reason: "model_not_supported", cause: ErrOpenAIWSModelUnavailable}
	}
	latest, err := s.admitOpenAITurn(retryCtx, c, fresh, model)
	if err != nil {
		return err
	}
	route := openAIRecoveredHandshake{route: openAITurnRouteFingerprint(latest), tokenFingerprint: openAIRejectedTokenFingerprint(fresh.GetOpenAIAccessToken())}
	return &UpstreamFailoverError{StatusCode: http.StatusUnauthorized, Reason: openAIWSRefreshedCredentialReason,
		Scope: GatewayFailureScopeRequest, RequestScopedTransient: true, RetryableOnSameAccount: true,
		SameAccountRetryDeadline: deadline, SameAccountRetryMax: 1, recoveredRoute: &route}
}

// IsRecoveredOpenAIHandshake identifies an unsent handshake whose refreshed
// credential has passed admission, after any regional reservation was released.
func IsRecoveredOpenAIHandshake(err *UpstreamFailoverError) bool {
	return err != nil && err.recoveredRoute != nil
}
