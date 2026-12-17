//go:build unit

package handler

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/internal/testutil"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestRebuiltHistoryQuotaFailover(test *testing.T) {
	const quota = `{"error":{"type":"usage_limit_reached","message":"The usage limit has been reached","limit_window_minutes":300,"resets_in_seconds":17311,"resets_at":4102444800,"eligible_promo":null,"plan_type":"plus"}}`
	for _, scenario := range []struct {
		name    string
		status  int
		body    string
		recover bool
	}{
		{"quota", 429, quota, true},
		{"discovery", 429, quota, true},
		{"discovery_changed", 429, quota, false},
		{"exhausted", 429, quota, false},
		{"transient", 429, `{"error":{"type":"rate_limit_exceeded"}}`, false},
		{"ambiguous", 503, quota, false},
		{"conflicting_code", 429, `{"error":{"type":"usage_limit_reached","code":"server_error"}}`, false},
		{"usage", 429, `{"error":{"type":"usage_limit_reached"},"usage":{"output_tokens":0}}`, false},
		{"output", 429, `{"error":{"type":"usage_limit_reached"},"output":[{"type":"function_call"}]}`, false},
		{"nested_usage", 429, `{"error":{"type":"usage_limit_reached","usage":{"output_tokens":1}}}`, false},
		{"nested_output", 429, `{"error":{"type":"usage_limit_reached","response":{"output":[{"type":"function_call"}]}}}`, false},
	} {
		for _, stream := range []bool{false, true} {
			test.Run(fmt.Sprintf("%s/stream=%t", scenario.name, stream), func(test *testing.T) {
				clients := issue805Redis(test)
				probe := clients()
				discovery := strings.HasPrefix(scenario.name, "discovery")
				changedReceipt := make(chan string, 1)
				patch := httpRebuildCall("apply_patch", "call_patch_once", map[string]any{"path": "sum.go", "source": httpRebuildSource})
				declarations := httpRebuildToolDefinitions()
				if discovery {
					declarations = append(declarations, map[string]any{"type": "tool_search"})
					patch += `,{"type":"tool_search_call","call_id":"tsc_quota","arguments":{"query":"fixture"},"status":"completed","execution":"client"}`
				}
				var attempts atomic.Int32
				provider := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
					var output string
					switch attempts.Add(1) {
					case 1:
						output = "[" + patch + "," + httpRebuildAgentA + "]"
					case 2:
						if scenario.name == "discovery_changed" {
							keys, err := probe.Keys(request.Context(), "openai_tool_provenance:*").Result()
							if err != nil {
								test.Error(err)
							}
							for _, key := range keys {
								raw, err := probe.Get(request.Context(), key).Result()
								if err == nil && gjson.Get(raw, "discovery.pending").String() != "" {
									if err := probe.Set(request.Context(), key, "concurrent-receipt", time.Minute).Err(); err != nil {
										test.Error(err)
									}
									changedReceipt <- key
									break
								}
							}
						}
						writer.Header().Set("Content-Type", "application/json")
						writer.WriteHeader(scenario.status)
						_, _ = io.WriteString(writer, scenario.body)
						return
					case 3:
						output = `[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"patch confirmed"}]},` + httpRebuildAgentB + `]`
					default:
						test.Error("unexpected account")
						writer.WriteHeader(http.StatusBadRequest)
						return
					}
					writer.Header().Set("Content-Type", "text/event-stream")
					_, _ = fmt.Fprintf(writer, "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_%s\",\"status\":\"completed\",\"model\":\"gpt-5.1\",\"output\":%s,\"usage\":{\"input_tokens\":5,\"output_tokens\":3}}}\n\ndata: [DONE]\n\n", request.Header.Get("ChatGPT-Account-ID"), output)
				}))
				defer provider.Close()
				target, err := url.Parse(provider.URL)
				require.NoError(test, err)
				cfg := &config.Config{RunMode: config.RunModeSimple}
				cfg.Security.URLAllowlist.AllowInsecureHTTP = true
				transport := &httpRebuildTransport{HTTPUpstream: testutil.NewRealHTTPUpstream(cfg), target: target}
				accounts := issue715Accounts()
				accounts = append(accounts, accounts[1])
				for index := range accounts {
					accounts[index].ID, accounts[index].Priority = int64(index+1), index
					accounts[index].Schedulable = index == 0
					identity := fmt.Sprintf("fixture-quota-%d", index+1)
					accounts[index].Credentials = map[string]any{"access_token": identity, "chatgpt_account_id": identity}
				}
				settings := service.NewSettingService(&omit409SettingsRepo{enabled: true}, cfg)
				usage := &readable409UsageRepo{}
				handler := newOpenAIResponsesFailoverTestHandlerWithUsage(test, transport, repository.NewGatewayCache(clients()), settings, usage, accounts...)
				history := []string{httpRebuildMessage("user", httpRebuildTask)}
				send := func() *httptest.ResponseRecorder {
					body := fmt.Sprintf(`{"model":"gpt-5.1","stream":%t,"store":false,"tools":%s,"input":[%s]}`, stream, httpRebuildJSON(declarations), strings.Join(history, ","))
					return issue758Request(test, handler, body)
				}
				first := send()
				require.Equal(test, http.StatusOK, first.Code, first.Body.String())
				response := issue758CompletedResponse(test, first.Body.String(), stream)
				for _, item := range response.Get("output").Array() {
					history = append(history, item.Raw)
				}
				tools := &httpRebuildTools{}
				history = append(history, tools.execute(test, response)...)
				if discovery {
					history = append(history, `{"type":"tool_search_output","call_id":"tsc_quota","status":"completed","execution":"client","tools":[{"type":"function","name":"inspect","parameters":{"type":"object","properties":{}}}]}`)
				}
				owners := issue805Owners(test, clients())
				require.Len(test, owners, 1)
				reset := time.Now().Add(time.Hour)
				accounts[0].RateLimitResetAt = &reset
				accounts[1].Schedulable = true
				accounts[2].Schedulable = scenario.name != "exhausted"
				answer := send()
				wires := transport.snapshot()
				require.GreaterOrEqual(test, len(wires), 2, answer.Body.String())
				require.Equal(test, int64(1), wires[0].account)
				require.NotEqual(test, wires[0].account, wires[1].account)
				require.NotContains(test, string(wires[1].body), "fixture-opaque-A")
				require.True(test, httpRebuildToolPair(wires[1].body, "apply_patch", httpRebuildPatch))
				require.Equal(test, reset, *accounts[0].RateLimitResetAt)
				if !scenario.recover {
					require.GreaterOrEqual(test, answer.Code, 400)
					if scenario.status == 429 {
						require.Equal(test, http.StatusTooManyRequests, answer.Code, answer.Body.String())
					}
					require.Len(test, wires, 2)
					require.Len(test, usage.snapshot(), 1)
					require.Equal(test, owners, issue805Owners(test, clients()))
					if scenario.name == "discovery_changed" {
						require.Len(test, changedReceipt, 1)
						value, err := probe.Get(test.Context(), <-changedReceipt).Result()
						require.NoError(test, err)
						require.Equal(test, "concurrent-receipt", value)
					}
					return
				}
				require.Equal(test, http.StatusOK, answer.Code, answer.Body.String())
				require.Len(test, wires, 3)
				require.ElementsMatch(test, []int64{2, 3}, []int64{wires[1].account, wires[2].account})
				require.NotEqual(test, wires[1].header.Get("ChatGPT-Account-ID"), wires[2].header.Get("ChatGPT-Account-ID"))
				for _, field := range []string{"input", "tools", "instructions"} {
					require.JSONEq(test, gjson.GetBytes(wires[1].body, field).Raw, gjson.GetBytes(wires[2].body, field).Raw)
				}
				final := issue758CompletedResponse(test, answer.Body.String(), stream)
				require.Contains(test, final.Raw, "patch confirmed")
				require.Empty(test, tools.execute(test, final))
				require.Equal(test, 1, tools.patches)
				rows := usage.snapshot()
				require.Len(test, rows, 2)
				require.Equal(test, wires[2].account, rows[1].AccountID)
				updated := issue805Owners(test, clients())
				require.Len(test, updated, 2)
				for key, owner := range owners {
					require.Equal(test, owner, updated[key])
				}
			})
		}
	}
}

func TestEncryptedHistoryQuotaFailoverPreservesContinuation(t *testing.T) {
	for _, tc := range []struct{ kind, quotaCode string }{
		{service.AccountTypeOAuth, "usage_limit_reached"},
		{service.AccountTypeOAuth, "insufficient_quota"},
		{service.AccountTypeOAuth, "quota_exceeded"},
		{service.AccountTypeAPIKey, "usage_limit_reached"},
		{service.AccountTypeAPIKey, "insufficient_quota"},
		{service.AccountTypeAPIKey, "quota_exceeded"},
		{service.AccountTypeAPIKey, "insufficient balance"},
		{service.AccountTypeAPIKey, "Insufficient account balance"},
	} {
		kind := tc.kind
		for _, stream := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s/%s/stream=%t", kind, tc.quotaCode, stream), func(t *testing.T) {
				clients := issue805Redis(t)
				var mu sync.Mutex
				var identities []string
				var inputs []string
				upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					body, err := io.ReadAll(r.Body)
					if err != nil {
						t.Error(err)
						return
					}
					mu.Lock()
					identities = append(identities, r.Header.Get("Authorization"))
					inputs = append(inputs, gjson.GetBytes(body, "input").Raw)
					attempt := len(identities)
					mu.Unlock()
					if attempt > 1 && r.Header.Get("Authorization") == "Bearer fixture-quota-1" {
						w.Header().Set("Content-Type", "application/json")
						if strings.HasSuffix(tc.quotaCode, "balance") {
							w.WriteHeader(http.StatusForbidden)
							_, _ = fmt.Fprintf(w, `{"error":{"message":%q}}`, tc.quotaCode)
							return
						}
						w.WriteHeader(http.StatusTooManyRequests)
						_, _ = fmt.Fprintf(w, `{"error":{"type":%q,"code":%q,"message":"The usage limit has been reached"}}`, tc.quotaCode, tc.quotaCode)
						return
					}
					output := "[" + issue715Agent + "]"
					if attempt > 1 {
						output = `[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"existing ledger balance 18"}]}]`
					}
					response := fmt.Sprintf(`{"id":"resp_quota_%d","status":"completed","model":"gpt-5.1","output":%s,"usage":{"input_tokens":5,"output_tokens":3}}`, attempt, output)
					if gjson.GetBytes(body, "stream").Bool() {
						w.Header().Set("Content-Type", "text/event-stream")
						_, _ = fmt.Fprintf(w, "data: {\"type\":\"response.completed\",\"response\":%s}\n\ndata: [DONE]\n\n", response)
					} else {
						w.Header().Set("Content-Type", "application/json")
						_, _ = io.WriteString(w, response)
					}
				}))
				defer upstream.Close()
				target, err := url.Parse(upstream.URL)
				require.NoError(t, err)
				accounts := issue715Accounts()
				for i := range accounts {
					accounts[i].Type = kind
					accounts[i].Credentials = map[string]any{
						"pool_mode":    strings.HasSuffix(tc.quotaCode, "balance"),
						"api_key":      fmt.Sprintf("fixture-quota-%d", i+1),
						"access_token": fmt.Sprintf("fixture-quota-%d", i+1),
						"base_url":     upstream.URL,
					}
				}
				newNode := func() *OpenAIGatewayHandler {
					cfg := &config.Config{RunMode: config.RunModeSimple}
					cfg.Security.URLAllowlist.AllowInsecureHTTP = true
					transport := &issue842Transport{HTTPUpstream: testutil.NewRealHTTPUpstream(cfg), target: target}
					settings := service.NewSettingService(&issue842Settings{}, cfg)
					handler := newOpenAIResponsesFailoverTestHandlerWithSettings(t, transport, repository.NewGatewayCache(clients()), settings, accounts...)
					handler.cfg.Security.URLAllowlist.AllowInsecureHTTP = true
					issue805Policy(t, handler.cfg, true)
					return handler
				}
				first := issue758Request(t, newNode(), strings.Replace(issue715Body(false, stream), issue715Agent+",", "", 1))
				require.Equal(t, http.StatusOK, first.Code, first.Body.String())
				issue758CompletedResponse(t, first.Body.String(), stream)
				originalOwners := issue805Owners(t, clients())
				require.Len(t, originalOwners, 1)
				followup := issue715Body(true, stream)
				for request := 0; request < 2; request++ {
					answer := issue758Request(t, newNode(), followup)
					require.Equal(t, http.StatusOK, answer.Code, answer.Body.String())
					completed := issue758CompletedResponse(t, answer.Body.String(), stream)
					require.Contains(t, completed.Raw, "existing ledger balance 18")
					require.NotContains(t, answer.Body.String(), "response.failed")
				}
				require.Equal(t, originalOwners, issue805Owners(t, clients()), "quota rejection must preserve the completed producer records")
				mu.Lock()
				defer mu.Unlock()
				require.Equal(t, []string{"Bearer fixture-quota-1", "Bearer fixture-quota-1", "Bearer fixture-quota-2", "Bearer fixture-quota-2"}, identities)
				for _, input := range inputs[1:] {
					require.JSONEq(t, gjson.Get(followup, "input").Raw, input, "quota failover must retain the task and completed tool results")
				}
			})
		}
	}
}
