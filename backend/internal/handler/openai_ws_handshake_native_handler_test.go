//go:build unit && issue1077

package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/regional/ledger"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	ws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type nativeHandshakeUsage struct {
	*wsHandshakeUsageRepo
	traces chan service.ConnectionTrace
}

func (u *nativeHandshakeUsage) RecordConnectionTrace(trace service.ConnectionTrace) {
	u.traces <- trace
}

type nativeHandshakeCase struct {
	name                          string
	reject, regional, cancelFails bool
}

func TestIssue1077NativeHandlerFinalAccounting(t *testing.T) {
	for _, mode := range []string{service.OpenAIWSIngressModeCtxPool, service.OpenAIWSIngressModePassthrough} {
		t.Run(mode, func(t *testing.T) {
			for _, tc := range []nativeHandshakeCase{
				{name: "ordinary_completion"},
				{name: "regional_refused_cancel_failed", reject: true, regional: true, cancelFails: true},
				{name: "regional_bound_refused_cancel_confirmed", reject: true, regional: true},
				{name: "account_bound_refusal", reject: true},
			} {
				t.Run(tc.name, func(t *testing.T) { testNativeHandlerFinalAccounting(t, mode, tc) })
			}
		})
	}
}

func testNativeHandlerFinalAccounting(t *testing.T, mode string, tc nativeHandshakeCase) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 6*time.Second)
	defer cancel()
	const model = "gpt-5.4"
	const responseID = "resp_native_accounting"
	var connections, frames atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		connections.Add(1)
		if tc.reject {
			if !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") || r.ContentLength != 0 {
				t.Errorf("expected empty upgrade request")
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"code":"token_expired"}}`))
			return
		}
		conn, err := ws.Accept(w, r, nil)
		if err != nil {
			t.Errorf("accept upstream: %v", err)
			return
		}
		defer conn.CloseNow()
		for {
			_, request, err := conn.Read(r.Context())
			if err != nil {
				return
			}
			frames.Add(1)
			if gjson.GetBytes(request, "type").String() != "response.create" {
				t.Errorf("unexpected frame type")
				return
			}
			frame := `{"type":"response.completed","response":{"id":"` + responseID + `","model":"` + model + `","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":7,"output_tokens":2}}}`
			if err := conn.Write(r.Context(), ws.MessageText, []byte(frame)); err != nil {
				return
			}
		}
	}))
	defer upstream.Close()
	groupID := int64(770)
	account := service.Account{ID: 1, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey, Status: service.StatusActive, Schedulable: true, Concurrency: 1, Priority: 1, GroupIDs: []int64{groupID}, Credentials: map[string]any{"api_key": "fixture", "base_url": upstream.URL}, Extra: map[string]any{"openai_apikey_responses_websockets_v2_enabled": true, "openai_apikey_responses_websockets_v2_mode": mode}}
	repo := &issue1077Repo{openAIWSFailoverHandlerAccountRepoStub: openAIWSFailoverHandlerAccountRepoStub{accounts: []service.Account{account}}}
	charges := newWSHandshakeBilling(t)
	usage := &nativeHandshakeUsage{wsHandshakeUsageRepo: charges.usage, traces: make(chan service.ConnectionTrace, 4)}
	regionalLedger := &issue1077Ledger{}
	if tc.cancelFails {
		regionalLedger.cancelErr = errors.New("fixture cancel refused")
	}
	var options []service.OpenAIGatewayOption
	if tc.regional {
		options = append(options, service.WithRegionalMetering(&service.RegionalMetering{Ledger: regionalLedger, Readiness: func(context.Context) error { return nil }, Admit: func(_ context.Context, k *service.APIKey, a *service.Account, _ []byte) (ledger.Reservation, ledger.Price, error) {
			return ledger.Reservation{RequestID: "reserved-operation", UserID: k.UserID, APIKeyID: k.ID, AccountID: a.ID, AdmittedAt: time.Now().Add(-time.Millisecond)}, ledger.Price{Model: model, Input: 1_000_000_000, Output: 2_000_000_000, MaxInput: 1000, MaxOutput: 100}, nil
		}}))
	}
	server, key, slots, handlerDone := newNativeHandshakeHandler(t, groupID, repo, usage, charges, options...)
	headers := make(http.Header)
	if tc.reject && !tc.cancelFails {
		headers.Set("X-Codex-Turn-State", "account-bound-state")
	}
	client, _, err := ws.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http")+"/v1/responses", &ws.DialOptions{HTTPHeader: headers, HTTPClient: server.Client()})
	require.NoError(t, err)
	defer client.CloseNow()
	require.NoError(t, client.Write(ctx, ws.MessageText, []byte(`{"type":"response.create","model":"`+model+`","input":"hello","max_output_tokens":10}`)))
	_, out, readErr := client.Read(ctx)
	if tc.reject {
		require.Error(t, readErr)
		require.NoError(t, ctx.Err(), "gateway must terminate before the client deadline")
	} else {
		require.NoError(t, readErr)
		require.Equal(t, responseID, gjson.GetBytes(out, "response.id").String(), "%s", out)
		require.Equal(t, "response.completed", gjson.GetBytes(out, "type").String())
	}
	_ = client.Close(ws.StatusNormalClosure, "done")
	select {
	case <-handlerDone:
	case <-ctx.Done():
		t.Fatal("handler did not finish")
	}
	require.EqualValues(t, 1, connections.Load())
	require.Len(t, usage.traces, 1, "one logical operation")
	trace := <-usage.traces
	op := trace.Detail.Operation
	require.NotNil(t, op)
	require.Equal(t, 1, op.AttemptCount)
	require.False(t, op.Recovered)
	if tc.reject {
		require.Zero(t, frames.Load())
		require.Empty(t, usage.created)
		charges.assertEmpty(t)
		require.Equal(t, 1, op.FailedAttemptCount)
		require.Equal(t, "failed", op.FinalOutcome)
		if tc.regional {
			require.Equal(t, []string{"reserved-operation"}, regionalLedger.canceled)
			require.Len(t, regionalLedger.reserved, 1)
			require.Empty(t, regionalLedger.started)
			require.Empty(t, regionalLedger.events)
		}
	} else {
		require.EqualValues(t, 1, frames.Load())
		require.Equal(t, account.ID, trace.AccountID)
		require.Equal(t, "completed", op.FinalOutcome)
		require.Zero(t, op.FailedAttemptCount)
		select {
		case row := <-usage.created:
			require.Equal(t, responseID, row.RequestID)
			require.Equal(t, account.ID, row.AccountID)
			require.Equal(t, key.ID, row.APIKeyID)
			require.Equal(t, 7, row.InputTokens)
			require.Equal(t, 2, row.OutputTokens)
		case <-ctx.Done():
			t.Fatal("missing usage row for completed operation")
		}
		require.Empty(t, usage.created)
		charges.assertOne(t, responseID, key.ID, account.ID)
	}
	slots.mu.Lock()
	defer slots.mu.Unlock()
	require.Equal(t, slots.accountAcquireCalls, slots.accountReleaseCalls)
}

func newNativeHandshakeHandler(t *testing.T, groupID int64, repo *issue1077Repo, usage *nativeHandshakeUsage, charges *wsHandshakeBilling, options ...service.OpenAIGatewayOption) (*httptest.Server, *service.APIKey, *helperConcurrencyCacheStub, <-chan struct{}) {
	t.Helper()
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Default.RateMultiplier = 1
	cfg.Gateway.OpenAIWS.Enabled, cfg.Gateway.OpenAIWS.APIKeyEnabled, cfg.Gateway.OpenAIWS.OAuthEnabled = true, true, true
	cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2, cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true, true
	cfg.Gateway.OpenAIWS.DialTimeoutSeconds, cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 2, 2
	cfg.Security.URLAllowlist.AllowInsecureHTTP = true
	admissionCfg := *cfg
	admissionCfg.RunMode = config.RunModeSimple
	billingCache := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, &admissionCfg, nil)
	t.Cleanup(billingCache.Stop)
	gateway := service.NewOpenAIGatewayService(repo, nil, usage, charges, nil, nil, nil, nil, cfg, nil, nil, service.NewBillingService(cfg, nil), service.NewRateLimitService(repo, nil, cfg, nil, nil), nil, &incompleteRegionalHTTP{}, &service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil, options...)
	t.Cleanup(gateway.CloseOpenAIWSPool)
	slots := &helperConcurrencyCacheStub{accountSeq: []bool{true, true}, userSeq: []bool{true, true}}
	h := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(slots), billingCache, service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, nil, cfg)
	key := &service.APIKey{ID: 7702, UserID: 7703, AllowLongContext: true, GroupID: &groupID, User: &service.User{ID: 7703, Status: service.StatusActive, Balance: 10}, Group: &service.Group{ID: groupID, Platform: service.PlatformOpenAI, RateMultiplier: 1, Status: service.StatusActive}}
	handlerDone := make(chan struct{})
	router := gin.New()
	router.GET("/v1/responses", func(c *gin.Context) {
		defer close(handlerDone)
		c.Set(string(middleware.ContextKeyAPIKey), key)
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: key.UserID, Concurrency: 1})
		h.ResponsesWebSocket(c)
	})
	server := httptest.NewTLSServer(router)
	t.Cleanup(server.Close)
	return server, key, slots, handlerDone
}

// Both sides use TLS WebSockets. Only the first handshake is rejected, before
// A has a socket on which it could accept a generation frame.
func TestIssue1077NativeHandlerHandshakeFailover(t *testing.T) {
	const history = `[{"role":"user","content":"use lookup"},{"type":"function_call","call_id":"call_fixture","name":"lookup","arguments":"{}"},{"type":"function_call_output","call_id":"call_fixture","output":"ok"}]`
	for _, mode := range []string{service.OpenAIWSIngressModeCtxPool, service.OpenAIWSIngressModePassthrough} {
		for _, tc := range []struct{ name, input string }{{"text", `"hello"`}, {"tool_history", history}} {
			t.Run(mode+"/"+tc.name, func(t *testing.T) { testNativeHandshakeFailover(t, mode, tc.input) })
		}
	}
}

func testNativeHandshakeFailover(t *testing.T, mode, input string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 6*time.Second)
	defer cancel()
	const model, responseID = "gpt-5.4", "resp_native_failover"
	const groupID = int64(770)
	charges := newWSHandshakeBilling(t)
	usage := &nativeHandshakeUsage{wsHandshakeUsageRepo: charges.usage, traces: make(chan service.ConnectionTrace, 4)}
	var aHandshakes, bHandshakes, bFrames atomic.Int32
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.TLS == nil || !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") || r.ContentLength != 0 {
			t.Error("expected an empty WSS upgrade request")
			return
		}
		switch r.Header.Get("Authorization") {
		case "Bearer fixture-A":
			aHandshakes.Add(1)
			w.WriteHeader(http.StatusUnauthorized)
			return
		case "Bearer fixture-B":
			bHandshakes.Add(1)
			if aHandshakes.Load() != 1 || len(usage.traces) != 0 || len(usage.created) != 0 {
				t.Error("B must follow A's handshake before any final trace or usage")
			}
		default:
			t.Error("unexpected upstream credential")
			return
		}
		conn, err := ws.Accept(w, r, nil)
		if err != nil {
			t.Errorf("accept B: %v", err)
			return
		}
		defer conn.CloseNow()
		for {
			_, raw, err := conn.Read(r.Context())
			if err != nil {
				return
			}
			bFrames.Add(1)
			if gjson.GetBytes(raw, "type").String() != "response.create" || gjson.GetBytes(raw, "model").String() != model || gjson.GetBytes(raw, "generate").Type == gjson.False {
				t.Error("B must receive the requested generation")
				return
			}
			if gjson.Parse(input).IsArray() {
				history := gjson.GetBytes(raw, "input")
				call := history.Get(`#(type=="function_call")`)
				output := history.Get(`#(type=="function_call_output")`)
				if call.Get("call_id").String() != "call_fixture" || call.Get("name").String() != "lookup" || output.Get("call_id").String() != "call_fixture" || output.Get("output").String() != "ok" {
					t.Error("B must receive the paired tool call and its output")
					return
				}
			}
			frame := `{"type":"response.completed","response":{"id":"` + responseID + `","model":"` + model + `","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":7,"output_tokens":2}}}`
			if conn.Write(r.Context(), ws.MessageText, []byte(frame)) != nil {
				return
			}
		}
	}))
	defer peer.Close()
	target, err := url.Parse(peer.URL)
	require.NoError(t, err)
	previous := http.DefaultClient
	http.DefaultClient = &http.Client{Transport: incompleteRegionalTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "chatgpt.com" {
			return nil, errors.New("unexpected upstream host")
		}
		local := r.Clone(r.Context())
		local.URL.Scheme, local.URL.Host, local.Host = target.Scheme, target.Host, target.Host
		return peer.Client().Transport.RoundTrip(local)
	})}
	defer func() { http.DefaultClient = previous }()
	account := func(id int64, suffix string) service.Account {
		return service.Account{ID: id, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth, Status: service.StatusActive, Schedulable: true, Concurrency: 1, Priority: int(id), GroupIDs: []int64{groupID},
			Credentials: map[string]any{"access_token": "fixture-" + suffix, "chatgpt_account_id": "workspace-" + suffix, "model_mapping": map[string]any{model: model}},
			Extra:       map[string]any{"openai_oauth_responses_websockets_v2_enabled": true, "openai_oauth_responses_websockets_v2_mode": mode},
		}
	}
	a, b := account(1, "A"), account(2, "B")
	repo := &issue1077Repo{openAIWSFailoverHandlerAccountRepoStub: openAIWSFailoverHandlerAccountRepoStub{accounts: []service.Account{a, b}}}
	server, key, slots, handlerDone := newNativeHandshakeHandler(t, groupID, repo, usage, charges)
	client, _, err := ws.Dial(ctx, "wss"+strings.TrimPrefix(server.URL, "https")+"/v1/responses", &ws.DialOptions{HTTPClient: server.Client()})
	require.NoError(t, err)
	defer client.CloseNow()
	require.NoError(t, client.Write(ctx, ws.MessageText, []byte(`{"type":"response.create","model":"`+model+`","input":`+input+`,"max_output_tokens":10}`)))
	_, out, err := client.Read(ctx)
	require.NoError(t, err)
	require.Equal(t, "response.completed", gjson.GetBytes(out, "type").String())
	require.Equal(t, responseID, gjson.GetBytes(out, "response.id").String())
	_ = client.Close(ws.StatusNormalClosure, "done")
	select {
	case <-handlerDone:
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	require.EqualValues(t, 1, aHandshakes.Load())
	require.EqualValues(t, 1, bHandshakes.Load())
	require.EqualValues(t, 1, bFrames.Load())
	require.Empty(t, repo.stateWrites, "a bare 401 only excludes A from this operation")
	require.Len(t, usage.traces, 1)
	trace := <-usage.traces
	require.Equal(t, b.ID, trace.AccountID)
	op := trace.Detail.Operation
	require.NotNil(t, op)
	require.Equal(t, "completed", op.FinalOutcome)
	require.True(t, op.Recovered)
	require.Equal(t, 2, op.AttemptCount)
	require.Equal(t, 1, op.FailedAttemptCount)
	select {
	case row := <-usage.created:
		require.Equal(t, b.ID, row.AccountID)
		require.Equal(t, responseID, row.RequestID)
		require.Equal(t, key.ID, row.APIKeyID)
		require.Equal(t, 7, row.InputTokens)
		require.Equal(t, 2, row.OutputTokens)
	case <-ctx.Done():
		t.Fatal("missing B usage row")
	}
	require.Empty(t, usage.created)
	charges.assertOne(t, responseID, key.ID, b.ID)
	slots.mu.Lock()
	defer slots.mu.Unlock()
	require.Equal(t, slots.accountAcquireCalls, slots.accountReleaseCalls)
}
