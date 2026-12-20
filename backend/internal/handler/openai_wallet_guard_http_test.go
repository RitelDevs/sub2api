//go:build unit

package handler

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"syscall"
	"testing"
	"testing/iotest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type walletGuardAccountRepo struct {
	openAIImagesFailoverAccountRepo
	paused []int64
}

type walletGuardUpstream struct {
	excelBPSFailoverUpstream
	headerFailure error
	noRedirects   []bool
}

func (upstream *walletGuardUpstream) Do(request *http.Request, proxy string, id int64, concurrency int) (*http.Response, error) {
	upstream.noRedirects = append(upstream.noRedirects, service.HTTPUpstreamRedirectsDisabled(request.Context()))
	response, err := upstream.excelBPSFailoverUpstream.Do(request, proxy, id, concurrency)
	if len(upstream.noRedirects) == 2 && upstream.headerFailure != nil {
		_ = response.Body.Close()
		return nil, upstream.headerFailure
	}
	return response, err
}

func (repo *walletGuardAccountRepo) SetTempUnschedulable(_ context.Context, id int64, until time.Time, reason string) error {
	for index := range repo.accounts {
		account := &repo.accounts[index]
		if account.ID == id {
			account.TempUnschedulableUntil = &until
			account.TempUnschedulableReason = reason
			repo.paused = append(repo.paused, id)
			return nil
		}
	}
	return service.ErrAccountNotFound
}

func TestOpenAIWalletGuardResponsesHTTP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const (
		primaryID   = int64(9326)
		fallbackID  = int64(9352)
		thirdID     = int64(9353)
		denied      = `{"error":{"type":"permission_error","code":"insufficient_balance","message":"Insufficient user balance. Please top up your user balance."}}`
		withoutCode = `{"error":{"type":"permission_error","message":"Insufficient user balance. Please top up your user balance."}}`
		completed   = `{"id":"resp_wallet_backup","object":"response","model":"gpt-5.1","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}],"usage":{"input_tokens":7,"output_tokens":2}}`
	)
	for _, scenario := range []struct {
		name         string
		stream       bool
		wantFallback bool
		ambiguous    string
		unknownID    int64
		bindingOff   bool
		headerError  error
		extraFields  string
		oauthBackup  bool
		skipBackup   bool
	}{
		{name: "same_model", wantFallback: true},
		{name: "same_model_stream_without_code", stream: true, wantFallback: true},
		{name: "plain_text_binding_off", bindingOff: true, wantFallback: true},
		{name: "tool_receipt_binding_off", bindingOff: true},
		{name: "unknown_agent_binding_off", bindingOff: true},
		{name: "unknown_agent_tool_receipt_binding_off", bindingOff: true},
		{name: "same_model_tool_controls", wantFallback: true, extraFields: `,"tools":[{"type":"function","name":"lookup","strict":true,"parameters":{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}}],"tool_choice":{"type":"function","name":"lookup"},"parallel_tool_calls":false`},
		{name: "oauth_would_relax_tool_choice", oauthBackup: true, extraFields: `,"tools":[{"type":"function","name":"lookup","parameters":{"type":"object"}}],"tool_choice":{"type":"function","name":"other"}`},
		{name: "relay_would_drop_effort"},
		{name: "skip_oauth_reasoning_mode", oauthBackup: true, skipBackup: true, wantFallback: true},
		{name: "no_backup"},
		{name: "key_excludes_backup"},
		{name: "backup_remaps_model"},
		{name: "conversation"},
		{name: "tool_receipt"},
		{name: "output_already_started", stream: true},
		{name: "incomplete_response", ambiguous: denied},
		{name: "mixed_usage", ambiguous: strings.TrimSuffix(denied, "}") + `,"usage":{"input_tokens":0,"output_tokens":0}}`},
		{name: "mixed_output", ambiguous: strings.TrimSuffix(denied, "}") + `,"output":[{"type":"function_call","call_id":"call_once"}]}`},
		{name: "nested_usage", ambiguous: `{"error":{"message":"Insufficient user balance","usage":{"output_tokens":1}}}`},
		{name: "nested_output", ambiguous: `{"error":{"message":"Insufficient user balance","output":[]}}`},
		{name: "nested_response", ambiguous: `{"error":{"message":"Insufficient user balance","response":{"output":[{"type":"function_call","call_id":"call_once"}]}}}`},
		{name: "completed_status", ambiguous: `{"error":{"message":"Insufficient user balance"},"status":"completed"}`},
		{name: "response_id", ambiguous: `{"error":{"message":"Insufficient user balance"},"id":"resp_already_created"}`},
		{name: "truncated_json_clean_eof", ambiguous: strings.TrimSuffix(denied, "}")},
		{name: "trailing_json", ambiguous: denied + ` {"output":[{"type":"function_call","call_id":"call_once"}]}`},
		{name: "duplicate_message", ambiguous: `{"error":{"message":"Insufficient user balance","message":"another error"}}`},
		{name: "wallet_then_unknown", unknownID: fallbackID},
		{name: "wallet_then_retryable_unknown", unknownID: fallbackID},
		{name: "unknown_then_wallet", unknownID: primaryID},
		{name: "wallet_then_header_eof", unknownID: fallbackID, headerError: io.ErrUnexpectedEOF},
		{name: "wallet_then_header_reset", unknownID: fallbackID, headerError: syscall.ECONNRESET},
		{name: "wallet_then_stream_reset", unknownID: fallbackID, stream: true},
		{name: "wallet_then_redirect", unknownID: fallbackID},
		{name: "wallet_then_rejected_limit", unknownID: fallbackID, extraFields: `,"max_output_tokens":128`},
		{name: "same_model_oauth", oauthBackup: true, stream: true, wantFallback: true},
		{name: "skip_oauth_store", oauthBackup: true, extraFields: `,"store":true`, skipBackup: true, wantFallback: true},
		{name: "skip_oauth_limit", oauthBackup: true, extraFields: `,"max_output_tokens":128`, skipBackup: true, wantFallback: true},
		{name: "skip_chat_only", skipBackup: true, wantFallback: true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			model := "gpt-5.1"
			if scenario.oauthBackup {
				model = "gpt-5.4"
			}
			payload := fmt.Sprintf(`{"model":"%s","stream":%t,"input":"synthetic","reasoning":{"effort":"high"}%s}`, model, scenario.stream, scenario.extraFields)
			if scenario.name == "relay_would_drop_effort" {
				payload = strings.Replace(payload, `"high"`, `"none"`, 1)
			}
			if scenario.name == "skip_oauth_reasoning_mode" {
				payload = strings.Replace(payload, `"effort":"high"`, `"effort":"high","mode":"pro"`, 1)
			}
			if scenario.name == "conversation" {
				payload = `{"model":"gpt-5.1","input":"continue","conversation":"conv_wallet_fixture"}`
			}
			if scenario.name == "tool_receipt" || scenario.name == "tool_receipt_binding_off" {
				payload = strings.Replace(fmt.Sprintf(excelBPSFailoverRequestBody, false), "gpt-6-astra", model, 1)
			}
			if strings.HasPrefix(scenario.name, "unknown_agent_") {
				payload = issue715Body(scenario.name == "unknown_agent_tool_receipt_binding_off", false)
			}
			request, recorder := newIssue715Context(t, payload)
			if strings.HasPrefix(scenario.name, "unknown_agent_") {
				request.Request.Header.Set("session_id", "wallet-unknown-owner")
			}
			key := request.MustGet(string(middleware.ContextKeyAPIKey)).(*service.APIKey)
			key.UserID = key.User.ID
			key.User.Balance, key.User.Status = 100, service.StatusActive
			key.Group.Hydrated, key.Group.Status, key.Group.RateMultiplier = true, service.StatusActive, 1
			if scenario.name == "key_excludes_backup" {
				key.AllowedAccountIDs = []int64{primaryID}
			}
			request.Request = request.Request.WithContext(service.WithAPIKeyGroupConstraint(request.Request.Context(), key))

			accounts := issue715Accounts()
			ids := []int64{primaryID, fallbackID}
			walletIndex := 0
			if scenario.unknownID != 0 || scenario.skipBackup {
				accounts = append(accounts, accounts[1])
				accounts[2].Priority = 2
				ids = append(ids, thirdID)
				if scenario.unknownID == primaryID {
					walletIndex = 1
				}
			}
			for index, id := range ids {
				accounts[index].ID, accounts[index].Type = id, service.AccountTypeAPIKey
				accounts[index].GroupIDs = []int64{*key.GroupID}
				accounts[index].Credentials = map[string]any{
					"api_key": fmt.Sprintf("fixture-%d", id), "base_url": "https://relay.example.test",
					"pool_mode": true, "pool_mode_retry_count": 3, "model_mapping": map[string]any{model: model},
				}
				accounts[index].Extra = map[string]any{"openai_responses_supported": true}
			}
			if scenario.oauthBackup {
				accounts[1].Type = service.AccountTypeOAuth
				accounts[1].Credentials = map[string]any{"access_token": "fixture-oauth", "model_mapping": map[string]any{model: model}}
			}
			switch scenario.name {
			case "no_backup":
				accounts = accounts[:1]
			case "backup_remaps_model":
				accounts[1].Credentials["model_mapping"] = map[string]any{model: "gpt-5-mini"}
			case "wallet_then_retryable_unknown":
				accounts[1].Credentials["pool_mode_retry_status_codes"] = []any{float64(http.StatusBadGateway)}
			case "skip_chat_only":
				accounts[1].Extra["openai_responses_supported"] = false
			case "relay_would_drop_effort":
				delete(accounts[0].Credentials, "base_url")
			}
			repo := &walletGuardAccountRepo{openAIImagesFailoverAccountRepo: openAIImagesFailoverAccountRepo{accounts: accounts}}
			upstream := &walletGuardUpstream{headerFailure: scenario.headerError}
			upstream.answer = func(index int) *http.Response {
				id := upstream.calls()[index]
				if id == scenario.unknownID {
					switch scenario.name {
					case "wallet_then_stream_reset":
						response := poolCapacityResponse(http.StatusOK, "text/event-stream", "", "")
						response.Body = io.NopCloser(iotest.ErrReader(syscall.ECONNRESET))
						return response
					case "wallet_then_redirect":
						response := poolCapacityResponse(http.StatusTemporaryRedirect, "application/json", "{}", "")
						response.Header.Set("Location", "https://relay.example.test/other")
						return response
					case "wallet_then_rejected_limit":
						return poolCapacityResponse(http.StatusBadRequest, "application/json", `{"error":{"code":"unsupported_parameter","param":"max_output_tokens","message":"Unsupported parameter: 'max_output_tokens'"}}`, "")
					}
					return poolCapacityResponse(http.StatusBadGateway, "application/json", `{"error":{"message":"upstream response lost"}}`, "")
				}
				if id == ids[walletIndex] {
					if scenario.name == "output_already_started" && index == 0 {
						request.Header("Content-Type", "text/event-stream")
						_, err := request.Writer.WriteString("data: {\"type\":\"response.output_text.delta\",\"delta\":\"already visible\"}\n\n")
						require.NoError(t, err)
					}
					body := denied
					if scenario.name == "same_model_stream_without_code" {
						body = withoutCode
					} else if scenario.ambiguous != "" {
						body = scenario.ambiguous
					}
					rejection := poolCapacityResponse(http.StatusForbidden, "application/json", body, "")
					if scenario.name == "incomplete_response" {
						rejection.Body = io.NopCloser(io.MultiReader(strings.NewReader(body), iotest.ErrReader(io.ErrUnexpectedEOF)))
					}
					return rejection
				}
				answer := strings.Replace(completed, "gpt-5.1", model, 1)
				response := poolCapacityResponse(http.StatusOK, "application/json", answer, "")
				if scenario.stream {
					response = poolCapacityResponse(http.StatusOK, "text/event-stream", "data: {\"type\":\"response.completed\",\"response\":"+answer+"}\n\n", "")
				}
				response.Header.Set("X-Request-Id", "req_wallet_backup")
				return response
			}

			cfg := &config.Config{}
			cfg.Default.RateMultiplier = 1
			cfg.Gateway.MaxAccountSwitches = 2
			cfg.Gateway.DisableEncryptedAgentOwnerBinding = scenario.bindingOff
			billing := service.NewBillingCacheService(newHandlerInflightCache(100), nil, nil, nil, nil, nil, cfg, nil)
			t.Cleanup(billing.Stop)
			legacy := &readable409UsageRepo{}
			settlement := &httpDeliveryBilling{}
			ledger := &issue985Billing{durable: settlement}
			limits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
			gateway := service.NewOpenAIGatewayService(repo, nil, legacy, ledger, nil, nil, nil, nil, cfg, nil, nil,
				service.NewBillingService(cfg, nil), limits, nil, upstream, &service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil)
			t.Cleanup(gateway.CloseOpenAIWSPool)
			handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing,
				service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, nil, cfg)
			handler.Responses(request)

			if scenario.ambiguous != "" {
				require.Empty(t, repo.paused)
				require.True(t, accounts[0].IsSchedulable())
			} else {
				require.Equal(t, []int64{ids[walletIndex]}, repo.paused)
				require.Equal(t, string(service.OpenAIWalletExhaustedReason), accounts[walletIndex].TempUnschedulableReason)
				require.False(t, accounts[walletIndex].IsSchedulable())
			}
			require.Empty(t, legacy.snapshot())
			events := ledger.snapshot()
			if scenario.extraFields != "" {
				for _, body := range upstream.bodies {
					for _, field := range []string{"store", "max_output_tokens", "tools", "tool_choice", "parallel_tool_calls"} {
						if wanted := gjson.Get(payload, field); wanted.Exists() {
							require.JSONEq(t, wanted.Raw, gjson.GetBytes(body, field).Raw, field)
						}
					}
				}
			}
			if scenario.name == "wallet_then_redirect" {
				require.Equal(t, []bool{false, true}, upstream.noRedirects)
			}
			if scenario.name == "relay_would_drop_effort" {
				require.Len(t, upstream.bodies, 1)
				require.Equal(t, "none", gjson.GetBytes(upstream.bodies[0], "reasoning.effort").String())
			}
			if !scenario.wantFallback {
				wantCalls := []int64{primaryID}
				if scenario.unknownID != 0 {
					wantCalls = append(wantCalls, fallbackID)
				}
				require.Equal(t, wantCalls, upstream.calls())
				require.Empty(t, events)
				require.False(t, settlement.applied)
				require.NotContains(t, recorder.Body.String(), "resp_wallet_backup")
				if scenario.name == "output_already_started" {
					require.Contains(t, recorder.Body.String(), "already visible")
				} else {
					require.GreaterOrEqual(t, recorder.Code, 400)
					require.NotEqual(t, http.StatusInternalServerError, recorder.Code)
				}
				return
			}
			servedID := fallbackID
			if scenario.skipBackup {
				servedID = thirdID
			}
			require.Equal(t, []int64{primaryID, servedID}, upstream.calls())
			require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			require.Contains(t, recorder.Body.String(), "resp_wallet_backup")
			for _, body := range upstream.bodies {
				require.Equal(t, model, gjson.GetBytes(body, "model").String())
				require.Equal(t, "high", gjson.GetBytes(body, "reasoning.effort").String())
				if scenario.name == "skip_oauth_reasoning_mode" {
					require.Equal(t, "pro", gjson.GetBytes(body, "reasoning.mode").String())
				}
			}
			require.Len(t, events, 1)
			require.True(t, settlement.applied)
			event := events[0]
			require.Equal(t, servedID, event.Usage.AccountID)
			require.Equal(t, key.ID, event.Usage.APIKeyID)
			require.Equal(t, 7, event.Usage.InputTokens)
			require.Equal(t, 2, event.Usage.OutputTokens)
			require.Equal(t, event.Usage.RequestID, event.Command.RequestID)
			require.Equal(t, servedID, event.Command.AccountID)
			require.Greater(t, event.Command.BalanceCost, 0.0)
		})
	}
}

func TestOpenAIWalletGuardHistoryHTTP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	paired := issue715Body(true, false)
	unknown := strings.Replace(issue715Agent, "fixture-task-reference-715", "fixture-task-unknown", 1)
	for _, scenario := range []struct {
		name, body string
		portable   bool
	}{
		{"completed_pair", paired, true},
		{"unknown_second_agent", strings.Replace(paired, issue715Agent, issue715Agent+","+unknown, 1), false},
		{"incomplete_result", strings.Replace(paired, `"type":"function_call_output"`, `"type":"function_call_output","status":"in_progress"`, 1), false},
		{"unpaired_call", strings.TrimSuffix(paired, `]}`) + `,{"type":"function_call","name":"pending","call_id":"call_pending","arguments":"{}"}]}`, false},
		{"owned_container", strings.TrimSuffix(paired, `}`) + `,"tools":[{"type":"code_interpreter","container":"cntr_wallet_fixture"}]}`, false},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			accounts := issue715Accounts()
			for index := range accounts {
				accounts[index].Type = service.AccountTypeAPIKey
				accounts[index].Credentials = map[string]any{"api_key": fmt.Sprintf("fixture-wallet-%d", index), "base_url": "https://relay.example.test", "pool_mode": true}
			}
			upstream := &excelBPSFailoverUpstream{}
			upstream.answer = func(index int) *http.Response {
				if index == 1 {
					return poolCapacityResponse(http.StatusForbidden, "application/json", `{"error":{"message":"Insufficient user balance"}}`, "")
				}
				output := issue715Agent
				if index > 1 {
					output = `{"type":"message","role":"assistant","content":[{"type":"output_text","text":"confirmed"}]}`
				}
				body := fmt.Sprintf(`{"id":"resp_wallet_history_%d","status":"completed","model":"gpt-5.1","output":[%s],"usage":{"input_tokens":3,"output_tokens":1}}`, index, output)
				return poolCapacityResponse(http.StatusOK, "application/json", body, "")
			}
			handler := newOpenAIResponsesFailoverTestHandler(t, upstream, accounts...)
			handler.cfg.Gateway.DisableEncryptedAgentOwnerBinding = true
			first := issue758Request(t, handler, strings.Replace(issue715Body(false, false), issue715Agent+",", "", 1))
			require.Equal(t, http.StatusOK, first.Code, first.Body.String())
			require.JSONEq(t, issue715Agent, gjson.Get(first.Body.String(), "output.0").Raw)
			require.Len(t, upstream.calls(), 1)
			answer := issue758Request(t, handler, scenario.body)
			calls := upstream.calls()
			require.GreaterOrEqual(t, len(calls), 2, answer.Body.String())
			rejectedID := calls[1]
			require.Contains(t, []int64{accounts[0].ID, accounts[1].ID}, rejectedID)
			if !scenario.portable {
				require.Len(t, calls, 2, answer.Body.String())
				require.GreaterOrEqual(t, answer.Code, 400)
				return
			}
			require.Len(t, calls, 3, answer.Body.String())
			require.NotEqual(t, rejectedID, calls[2])
			require.ElementsMatch(t, []int64{accounts[0].ID, accounts[1].ID}, calls[1:])
			require.Equal(t, http.StatusOK, answer.Code, answer.Body.String())
			for _, body := range upstream.bodies[1:] {
				require.JSONEq(t, gjson.Get(paired, "input").Raw, gjson.GetBytes(body, "input").Raw)
			}
		})
	}
}
