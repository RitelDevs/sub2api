//go:build unit

package service

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type walletCooldownRepo struct {
	openAIAuthPolicyAccountRepo
	until  time.Time
	reason string
}

func (r *walletCooldownRepo) SetTempUnschedulable(_ context.Context, _ int64, until time.Time, reason string) error {
	r.tempCalls++
	r.until = until
	r.reason = reason
	return nil
}

func TestOpenAIWallet403(t *testing.T) {
	for _, pool := range []bool{true, false} {
		account := &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"pool_mode": pool}}
		repo := &walletCooldownRepo{}
		svc := &OpenAIGatewayService{rateLimitService: &RateLimitService{accountRepo: repo}}
		body := []byte(`{"error":{"message":"Insufficient account balance"}}`)
		require.True(t, shouldFailoverOpenAIPassthroughResponse(account, 403, body))
		require.True(t, svc.handleOpenAIAccountUpstreamError(context.Background(), account, 403, nil, body))
		require.Equal(t, 1, repo.tempCalls)
		require.WithinDuration(t, time.Now().Add(10*time.Minute), repo.until, 5*time.Second)
		require.Equal(t, "openai_wallet_exhausted", repo.reason)
		require.Zero(t, repo.setErrorCalls)
		failure := svc.newOpenAIHTTPAccountFailoverError(account, 403, nil, body, "", false, true)
		require.False(t, failure.RetryableOnSameAccount)
		require.Equal(t, OpenAIWalletExhaustedReason, failure.Reason)
	}
}

func TestOpenAIWallet403UserBalance(t *testing.T) {
	account := &Account{ID: 326, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"pool_mode": true}}
	for _, test := range []struct{ name, body string }{
		{"gateway preflight", `{"code":"INSUFFICIENT_BALANCE","message":"` + InsufficientUserBalanceMessage + `"}`},
		{"gateway error without code", `{"error":{"type":"api_error","message":"` + InsufficientUserBalanceMessage + `"}}`},
		{"nested balance code", `{"error":{"code":"insufficient_balance","type":"billing_error","param":null,"message":"Insufficient user balance"}}`},
		{"short message", `{"error":{"message":"  INSUFFICIENT USER BALANCE  "}}`},
		{"existing account message", `{"error":{"type":"permission_error","code":null,"message":"Insufficient account balance"}}`},
		{"existing string error", `{"error":"insufficient balance"}`},
	} {
		t.Run(test.name, func(t *testing.T) {
			body := []byte(test.body)
			require.True(t, isOpenAIWallet403(account, http.StatusForbidden, body))
			require.False(t, isOpenAIWallet403(account, http.StatusPaymentRequired, body))
			require.False(t, isOpenAIWallet403(&Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}, http.StatusForbidden, body))
			require.False(t, isOpenAIWallet403(&Account{Platform: PlatformAnthropic, Type: AccountTypeAPIKey}, http.StatusForbidden, body))
			guarded := guardIncompleteWallet403(account, http.StatusForbidden, body, false)
			require.False(t, isOpenAIWallet403(account, http.StatusForbidden, guarded))
			kind, _ := classifyAccountOpsFailure(PlatformOpenAI, http.StatusForbidden, nil, body)
			require.Equal(t, "balance_low", kind)
			gateway := &OpenAIGatewayService{}
			failure := gateway.newOpenAIHTTPAccountFailoverError(account, http.StatusForbidden, nil, body, "", false, true)
			require.False(t, failure.RetryableOnSameAccount)
			require.Equal(t, OpenAIWalletExhaustedReason, failure.Reason)
		})
	}
}

func TestOpenAIWallet403UserBalanceAmbiguity(t *testing.T) {
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	for _, test := range []struct{ name, body string }{
		{"permission", `{"error":{"type":"permission_error","message":"Access denied"}}`},
		{"conflicting code", `{"error":{"message":"Insufficient user balance","code":"account_disabled"}}`},
		{"quota code", `{"error":{"message":"Insufficient user balance","code":"insufficient_quota"}}`},
		{"ambiguous type", `{"error":{"message":"Insufficient user balance","type":"content_policy_violation"}}`},
		{"code only", `{"error":{"code":"insufficient_balance"}}`},
		{"scoped message", `{"error":{"message":"Insufficient user balance for model gpt-image"}}`},
		{"parameter", `{"error":{"message":"Insufficient user balance","param":"input"}}`},
		{"usage even zero", `{"error":{"message":"Insufficient user balance"},"usage":{"total_tokens":0}}`},
		{"nested result", `{"error":{"message":"Insufficient user balance","output":[]}}`},
		{"echo", `{"request":{"error":{"message":"Insufficient user balance"}}}`},
		{"mixed response", `{"error":{"message":"Insufficient user balance"},"response":null}`},
		{"contradictory message", `{"message":"access denied","error":{"message":"Insufficient user balance"}}`},
		{"duplicate", `{"error":{"message":"Insufficient user balance","message":"another error"}}`},
		{"mixed case collision", `{"error":{"message":"Insufficient user balance","Message":"another error"}}`},
		{"truncated", `{"error":{"message":"Insufficient user balance"}`},
		{"trailing", `{"error":{"message":"Insufficient user balance"}} {"output":[]}`},
		{"oversized", `{"message":"Insufficient user balance"}` + strings.Repeat(" ", 32*1024)},
		{"bare text", InsufficientUserBalanceMessage},
		{"bare JSON string", `"Insufficient user balance"`},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.False(t, isOpenAIWallet403(account, http.StatusForbidden, []byte(test.body)))
		})
	}
}

func TestOpenAIWallet403ReplayBoundary(t *testing.T) {
	key := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	request := &openAIAgentRecoveryRequest{disableOwnerBinding: true}
	ctx := context.WithValue(context.Background(), openAIAgentRecoveryContextKey{}, request)
	body := []byte(`{"error":{"message":"insufficient balance"}}`)
	require.True(t, openAIAgentQuotaFailoverAllowed(ctx, key, 403, body))
	require.False(t, openAIAgentQuotaFailoverAllowed(ctx, key, 400, body))
	require.False(t, openAIAgentQuotaFailoverAllowed(ctx, &Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}, 403, body))
	for _, negative := range []string{
		`{"error":{"message":"permission denied"}}`,
		`{"error":{"message":"insufficient balance","code":"account_disabled"}}`,
		`{"error":{"message":"insufficient balance"},"status":"completed"}`,
		`{"error":{"message":"insufficient balance for image generation"}}`,
		`{"input":{"message":"insufficient balance"}}`,
		`{"error":{"message":"insufficient balance"},"usage":{}}`,
		`{"error":{"message":"insufficient balance"},"error":"forbidden"}`,
		`{"error":{"message":"insufficient balance"}`,
		`<html>insufficient balance</html>`,
	} {
		require.False(t, openAIAgentQuotaFailoverAllowed(ctx, key, 403, []byte(negative)), negative)
	}
	request.previousResponseID = "resp_owned"
	require.False(t, openAIAgentQuotaFailoverAllowed(ctx, key, 403, body))
}

func TestOpenAIWallet403IncompleteRead(t *testing.T) {
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	svc := &OpenAIGatewayService{}
	raw := `{"error":{"message":"insufficient balance"}}`
	body, complete := svc.readUpstreamErrorBodyWithIntegrity(&http.Response{Body: io.NopCloser(quotaBodyErrorReader{strings.NewReader(raw)})})
	require.False(t, complete)
	require.True(t, isOpenAIWallet403(account, 403, body))
	guarded := guardIncompleteWallet403(account, 403, body, complete)
	require.False(t, isOpenAIWallet403(account, 403, guarded))
	require.False(t, shouldFailoverOpenAIPassthroughResponse(account, 403, guarded))
}
