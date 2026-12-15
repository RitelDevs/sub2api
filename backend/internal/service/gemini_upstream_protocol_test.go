//go:build unit

package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func geminiBridgeAccount(protocol string) *Account {
	return &Account{ID: 417, Platform: PlatformGemini, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true, Concurrency: 7,
		Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://supplier.example/tenant", "api_protocol": protocol, "model_mapping": map[string]any{"gemini-public": "gemini-upstream"}},
		// A stale probe must never override the explicit protocol.
		Extra: map[string]any{"openai_responses_supported": false}}
}

type geminiBridgeUpstream struct {
	httpUpstreamRecorder
	accountID   int64
	concurrency int
}

func (u *geminiBridgeUpstream) Do(req *http.Request, proxy string, id int64, concurrency int) (*http.Response, error) {
	u.accountID, u.concurrency = id, concurrency
	body, _ := io.ReadAll(req.Body)
	req.Body = io.NopCloser(bytes.NewReader(body))
	stream := gjson.GetBytes(body, "stream").Bool()
	response, contentType := "", "application/json"
	switch {
	case strings.HasSuffix(req.URL.Path, "/chat/completions"):
		response = `{"id":"fixture","model":"gemini-upstream","choices":[{"index":0,"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":2,"total_tokens":22,"prompt_tokens_details":{"cached_tokens":4}}}`
		if stream {
			contentType = "text/event-stream"
			response = "data: " + `{"id":"fixture","model":"gemini-upstream","choices":[{"index":0,"delta":{"content":"OK"},"finish_reason":null}]}` + "\n\ndata: " + `{"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":2,"total_tokens":22,"prompt_tokens_details":{"cached_tokens":4}}}` + "\n\ndata: [DONE]\n\n"
		}
	case strings.HasSuffix(req.URL.Path, "/responses"):
		complete := `{"id":"resp_fixture","object":"response","status":"completed","model":"gemini-upstream","output":[{"type":"message","id":"msg_fixture","role":"assistant","content":[{"type":"output_text","text":"OK"}]}],"usage":{"input_tokens":20,"output_tokens":2,"total_tokens":22,"input_tokens_details":{"cached_tokens":4}}}`
		response = complete
		if stream {
			contentType = "text/event-stream"
			response = "data: " + `{"type":"response.created","response":{"id":"resp_fixture","object":"response","status":"in_progress","model":"gemini-upstream","output":[]}}` + "\n\ndata: " + `{"type":"response.output_text.delta","item_id":"msg_fixture","output_index":0,"content_index":0,"delta":"OK"}` + "\n\ndata: {\"type\":\"response.completed\",\"response\":" + complete + "}\n\n"
		}
	case strings.HasSuffix(req.URL.Path, "/messages"):
		response = `{"id":"msg_fixture","type":"message","role":"assistant","model":"gemini-upstream","content":[{"type":"text","text":"OK"}],"stop_reason":"end_turn","usage":{"input_tokens":16,"cache_read_input_tokens":4,"output_tokens":2}}`
		if stream {
			contentType = "text/event-stream"
			response = "event: message_start\ndata: " + `{"type":"message_start","message":{"id":"msg_fixture","type":"message","role":"assistant","model":"gemini-upstream","content":[],"usage":{"input_tokens":16,"cache_read_input_tokens":4,"output_tokens":0}}}` + "\n\nevent: content_block_start\ndata: " + `{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}` + "\n\nevent: content_block_delta\ndata: " + `{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"OK"}}` + "\n\nevent: content_block_stop\ndata: " + `{"type":"content_block_stop","index":0}` + "\n\nevent: message_delta\ndata: " + `{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}` + "\n\nevent: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"
		}
	default:
		response = `{"candidates":[{"content":{"role":"model","parts":[{"text":"OK"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":20,"candidatesTokenCount":2,"totalTokenCount":22,"cachedContentTokenCount":4}}`
	}
	u.resp = &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{contentType}}, Body: io.NopCloser(strings.NewReader(response))}
	return u.httpUpstreamRecorder.Do(req, proxy, id, concurrency)
}
func (u *geminiBridgeUpstream) DoWithTLS(req *http.Request, proxy string, id int64, concurrency int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	return u.Do(req, proxy, id, concurrency)
}

func TestGeminiUpstreamProtocolForwardMatrix(t *testing.T) {
	for _, protocol := range []string{APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
		for _, inbound := range []string{APIProtocolGemini, APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
			for _, stream := range []bool{false, true} {
				t.Run(fmt.Sprintf("%s/%s/stream=%t", protocol, inbound, stream), func(t *testing.T) {
					upstream := &geminiBridgeUpstream{}
					cfg := rawChatCompletionsTestConfig()
					svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
					svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
					account := geminiBridgeAccount(protocol)
					path, body := "/v1/chat/completions", fmt.Sprintf(`{"model":"gemini-public","messages":[{"role":"user","content":"hello"}],"stream":%t}`, stream)
					switch inbound {
					case APIProtocolGemini:
						path = "/v1beta/models/gemini-public:generateContent"
						body = `{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}`
					case APIProtocolResponses:
						path = "/v1/responses"
						body = fmt.Sprintf(`{"model":"gemini-public","input":"hello","stream":%t}`, stream)
					case APIProtocolAnthropic:
						path = "/v1/messages"
						body = fmt.Sprintf(`{"model":"gemini-public","max_tokens":32,"messages":[{"role":"user","content":"hello"}],"stream":%t}`, stream)
					}
					rec := httptest.NewRecorder()
					c, _ := gin.CreateTestContext(rec)
					c.Request = httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
					originalWriter := c.Writer
					var result *ForwardResult
					var err error
					switch inbound {
					case APIProtocolGemini:
						action := "generateContent"
						if stream {
							action = "streamGenerateContent"
						}
						result, err = svc.ForwardNative(context.Background(), c, account, "gemini-public", action, stream, []byte(body))
					case APIProtocolChatCompletions:
						result, err = svc.ForwardAsChatCompletions(context.Background(), c, account, []byte(body))
					case APIProtocolResponses:
						result, err = svc.ForwardAsResponses(context.Background(), c, account, []byte(body))
					case APIProtocolAnthropic:
						result, err = svc.Forward(context.Background(), c, account, []byte(body))
					}
					require.NoError(t, err, rec.Body.String())
					require.NotNil(t, result)
					require.Len(t, upstream.requests, 1)
					expected := map[string]string{APIProtocolChatCompletions: "/tenant/v1/chat/completions", APIProtocolResponses: "/tenant/v1/responses", APIProtocolAnthropic: "/tenant/v1/messages"}[protocol]
					require.Equal(t, expected, upstream.lastReq.URL.Path)
					require.Equal(t, "gemini-upstream", gjson.GetBytes(upstream.lastBody, "model").String())
					require.Equal(t, int64(417), upstream.accountID)
					require.Equal(t, 7, upstream.concurrency)
					require.Equal(t, PlatformGemini, account.Platform)
					require.Same(t, originalWriter, c.Writer)
					require.Equal(t, 16, result.Usage.InputTokens)
					require.Equal(t, 2, result.Usage.OutputTokens)
					require.Equal(t, 4, result.Usage.CacheReadInputTokens)
					require.Contains(t, rec.Body.String(), "OK")
					if protocol == APIProtocolAnthropic {
						require.Equal(t, "fixture-key", upstream.lastReq.Header.Get("x-api-key"))
					} else {
						require.Equal(t, "Bearer fixture-key", upstream.lastReq.Header.Get("Authorization"))
					}
					if inbound == APIProtocolGemini {
						require.Contains(t, rec.Body.String(), "candidates")
						require.NotContains(t, rec.Body.String(), "chat.completion")
					}
				})
			}
		}
	}
}

func TestGeminiUpstreamAdaptiveAddressesAndLegacy(t *testing.T) {
	legacy := geminiBridgeAccount("")
	require.False(t, legacy.UsesGeminiUpstreamBridge())
	require.Equal(t, APIProtocolGemini, legacy.GetAPIProtocol())
	account := geminiBridgeAccount(APIProtocolAdaptive)
	account.Credentials["api_base_urls"] = map[string]any{APIProtocolResponses: "https://responses.example/tenant", APIProtocolAnthropic: "https://messages.example/tenant"}
	require.NoError(t, ValidateGeminiUpstreamProtocol(account.Platform, account.Type, account.Credentials))
	require.Equal(t, APIProtocolResponses, resolveUpstreamProtocol(account, APIProtocolChatCompletions, "", nil))
	require.Equal(t, APIProtocolAnthropic, resolveUpstreamProtocol(account, APIProtocolAnthropic, "", nil))
	require.False(t, account.providerSupportsProtocol(APIProtocolChatCompletions))
	require.Equal(t, "https://responses.example/tenant", account.GetCNProtocolBaseURL(APIProtocolResponses))
	for _, protocol := range []string{APIProtocolGemini, APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
		account.Credentials["api_base_urls"] = map[string]any{protocol: "https://only.example"}
		require.Equal(t, protocol, account.resolveGeminiUpstreamProtocol(APIProtocolGemini))
		require.Equal(t, protocol, account.resolveGeminiUpstreamProtocol(APIProtocolResponses))
	}
	for _, kind := range []string{AccountTypeOAuth, AccountTypeServiceAccount} {
		account.Type = kind
		require.False(t, account.UsesGeminiUpstreamBridge())
		require.Error(t, ValidateGeminiUpstreamProtocol(account.Platform, account.Type, account.Credentials))
	}
}

func TestGeminiUpstreamRejectsUnsupportedBeforeSending(t *testing.T) {
	for _, extra := range []string{`,"cachedContent":"cachedContents/x"`, `,"tools":[{"googleSearch":{}}]`, `,"generationConfig":{"responseModalities":["IMAGE"]}`} {
		upstream := &httpUpstreamRecorder{err: errors.New("must not send")}
		svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, rawChatCompletionsTestConfig())
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1beta/models/gemini-public:generateContent", nil)
		_, err := svc.ForwardNative(context.Background(), c, geminiBridgeAccount(APIProtocolChatCompletions), "gemini-public", "generateContent", false, []byte(`{"contents":[{"parts":[{"text":"hello"}]}]`+extra+`}`))
		require.Error(t, err)
		require.Empty(t, upstream.requests)
		require.Equal(t, 400, c.Writer.Status())
	}
	for _, raw := range []any{"wrong", 17, map[string]any{}} {
		a := geminiBridgeAccount(APIProtocolGemini)
		a.Credentials["api_protocol"] = raw
		require.Error(t, ValidateGeminiUpstreamProtocol(a.Platform, a.Type, a.Credentials))
	}
	a := geminiBridgeAccount(APIProtocolChatCompletions)
	delete(a.Credentials, "base_url")
	require.Error(t, ValidateGeminiUpstreamProtocol(a.Platform, a.Type, a.Credentials))
	a = geminiBridgeAccount(APIProtocolChatCompletions)
	a.Credentials[GeminiExplicitCacheUpstreamCredentialKey] = true
	require.False(t, IsGeminiExplicitCacheAccount(a))
}

func TestGeminiUpstreamCompatibleDropsSafetySettings(t *testing.T) {
	for _, key := range []string{"safetySettings", "safety_settings"} {
		t.Run(key, func(t *testing.T) {
			upstream := &geminiBridgeUpstream{}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1beta/models/gemini-public:generateContent", nil)
			body := []byte(`{"contents":[{"parts":[{"text":"hello"}]}],"` + key + `":[{"category":"x"}]}`)

			_, err := svc.ForwardNative(context.Background(), c, geminiBridgeAccount(APIProtocolChatCompletions), "gemini-public", "generateContent", false, body)

			require.NoError(t, err)
			require.Len(t, upstream.requests, 1)
			require.False(t, gjson.GetBytes(upstream.lastBody, key).Exists())
			restored, err := io.ReadAll(c.Request.Body)
			require.NoError(t, err)
			require.Equal(t, body, restored)
			require.EqualValues(t, len(body), c.Request.ContentLength)
		})
	}
	t.Run("native Gemini preserves safety settings", func(t *testing.T) {
		upstream := &geminiBridgeUpstream{}
		cfg := rawChatCompletionsTestConfig()
		svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
		svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/v1beta/models/gemini-public:generateContent", nil)
		body := []byte(`{"contents":[{"parts":[{"text":"hello"}]}],"safetySettings":[{"category":"x"}]}`)

		_, err := svc.ForwardNative(context.Background(), c, geminiBridgeAccount(APIProtocolGemini), "gemini-public", "generateContent", false, body)

		require.NoError(t, err)
		require.Len(t, upstream.requests, 1)
		require.True(t, gjson.GetBytes(upstream.lastBody, "safetySettings").Exists())
	})
}

func TestGeminiUpstreamModelsUseConfiguredProtocol(t *testing.T) {
	s := &AccountTestService{cfg: rawChatCompletionsTestConfig()}
	for _, protocol := range []string{APIProtocolGemini, APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
		a := geminiBridgeAccount(APIProtocolAdaptive)
		a.Credentials["api_base_urls"] = map[string]any{protocol: "https://catalog.example/tenant"}
		req, err := s.buildUpstreamModelsRequest(context.Background(), a)
		require.NoError(t, err)
		require.Equal(t, "catalog.example", req.URL.Host)
		if protocol == APIProtocolGemini {
			require.Contains(t, req.URL.Path, "/v1beta/models")
		} else {
			require.Equal(t, "/tenant/v1/models", req.URL.Path)
		}
		require.Equal(t, APIProtocolAdaptive, a.GeminiUpstreamProtocol())
	}
}

func TestGeminiUpstreamAdaptiveOnlyEndpoint(t *testing.T) {
	for _, protocol := range []string{APIProtocolGemini, APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
		t.Run(protocol, func(t *testing.T) {
			upstream := &geminiBridgeUpstream{}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			account := geminiBridgeAccount(APIProtocolAdaptive)
			account.Credentials["api_base_urls"] = map[string]any{protocol: "https://selected.example/prefix"}
			// A stale legacy base must not win over the only enabled protocol URL.
			account.Credentials["base_url"] = "https://stale.example"
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest("POST", "/v1beta/models/gemini-public:generateContent", nil)
			result, err := svc.ForwardNative(context.Background(), c, account, "gemini-public", "generateContent", false, []byte(`{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}`))
			require.NoError(t, err)
			require.NotNil(t, result)
			require.Len(t, upstream.requests, 1)
			require.Equal(t, "selected.example", upstream.lastReq.URL.Host)
			require.Equal(t, APIProtocolAdaptive, account.GeminiUpstreamProtocol())
			require.Equal(t, PlatformGemini, account.Platform)
			require.Equal(t, 16, result.Usage.InputTokens)
			require.Equal(t, 4, result.Usage.CacheReadInputTokens)
		})
	}
}

func TestGeminiUpstreamResponseWriterInvalidSuccess(t *testing.T) {
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	writer := NewGeminiChatResponseWriterForRequest(t.Context(), c.Writer, "gemini-fixture", nil)
	writer.Header().Set("Content-Type", "application/json")
	_, err := writer.Write([]byte(`{"unexpected":"not a completion"}`))
	require.NoError(t, err)
	writer.Finish()
	require.Error(t, writer.Err())
	require.Equal(t, 502, rec.Code)
	require.Equal(t, "INTERNAL", gjson.Get(rec.Body.String(), "error.status").String())
}

func TestGeminiUpstreamResponsesContinuationCannotChangeOwner(t *testing.T) {
	upstream := &httpUpstreamRecorder{err: errors.New("must not send")}
	svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, rawChatCompletionsTestConfig())
	for _, owner := range []int64{416, 417} {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
		_, err := svc.ForwardAsResponses(WithGeminiResponsesContinuation(context.Background(), owner), c, geminiBridgeAccount(APIProtocolResponses), []byte(`{"model":"gemini-public","previous_response_id":"resp_fixture","input":"continue"}`))
		require.Error(t, err)
		require.Empty(t, upstream.requests)
		require.Equal(t, 400, rec.Code)
		if owner == 416 {
			require.Equal(t, "previous_response_not_found", gjson.Get(rec.Body.String(), "error.code").String())
		} else {
			require.Equal(t, "unsupported_parameter", gjson.Get(rec.Body.String(), "error.code").String())
		}
	}
}

func TestGeminiChatUpstreamHTTP(t *testing.T) {
	const chat = `{"model":"gemini-public","messages":[{"role":"developer","content":"policy"},{"role":"user","content":"weather"},{"role":"assistant","reasoning_content":"preserve","tool_calls":[{"id":"call_1","type":"function","function":{"name":"weather","arguments":"{}"},"extra_content":{"google":{"thought_signature":"original"}}}]},{"role":"tool","tool_call_id":"call_1","content":"clear"}],"tools":[{"type":"function","function":{"name":"weather","parameters":{"type":"object"}}}],"tool_choice":"auto","parallel_tool_calls":false,"response_format":{"type":"json_object"},"vendor_extension":{"id":9007199254740993}`
	for _, test := range []struct {
		name   string
		stream bool
		status int
	}{
		{"buffered", false, 200}, {"stream", true, 200}, {"invalid", false, 400}, {"limited", true, 429}, {"overload", false, 503},
	} {
		t.Run(test.name, func(t *testing.T) {
			var attempts atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				attempts.Add(1)
				payload, err := io.ReadAll(request.Body)
				if err != nil || request.Method != http.MethodPost || request.URL.Path != "/tenant/v1/chat/completions" || request.Header.Get("Authorization") != "Bearer fixture-key" || request.Header.Get("x-goog-api-key") != "" || request.Header.Get("x-api-key") != "" {
					t.Errorf("invalid upstream request: %s %s, read error %v", request.Method, request.URL.Path, err)
				}
				expected := strings.Replace(chat, "gemini-public", "gemini-upstream", 1)
				if test.stream {
					expected += `,"stream":true,"stream_options":{"include_usage":true,"include_obfuscation":false}`
				}
				if string(payload) != expected+"}" {
					t.Errorf("unexpected Chat rewrite: %s", payload)
				}
				writer.Header().Set("x-request-id", "fixture-request")
				if test.status != 200 {
					writer.Header().Set("Content-Type", "application/json")
					writer.WriteHeader(test.status)
					_, _ = io.WriteString(writer, `{"error":{"message":"supplier rejected","type":"invalid_request_error"}}`)
					return
				}
				const tool = `{"role":"assistant","tool_calls":[{"id":"call_2","index":0,"type":"function","function":{"name":"weather","arguments":"{}"},"extra_content":{"google":{"thought_signature":"reply"}}}]}`
				const usage = `{"prompt_tokens":20,"completion_tokens":5,"prompt_tokens_details":{"cached_tokens":4},"completion_tokens_details":{"reasoning_tokens":2},"total_tokens":25}`
				if test.stream {
					writer.Header().Set("Content-Type", "text/event-stream")
					_, _ = fmt.Fprintf(writer, "data: {\"model\":\"gemini-upstream\",\"choices\":[{\"index\":0,\"delta\":%s,\"finish_reason\":\"tool_calls\"}]}\n\n", tool)
					writer.(http.Flusher).Flush()
					_, _ = fmt.Fprintf(writer, "data: {\"choices\":[],\"usage\":%s}\n\ndata: [DONE]\n\n", usage)
					return
				}
				writer.Header().Set("Content-Type", "application/json")
				_, _ = fmt.Fprintf(writer, `{"model":"gemini-upstream","choices":[{"index":0,"message":%s,"finish_reason":"tool_calls"}],"usage":%s}`, tool, usage)
			}))
			defer server.Close()
			target, err := url.Parse(server.URL)
			require.NoError(t, err)
			upstream := &accountTestHTTPUpstream{target: target}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			account := geminiBridgeAccount(APIProtocolChatCompletions)
			account.Extra["openai_responses_supported"] = true
			if test.status != 200 {
				account.Credentials["api_protocol"] = APIProtocolAdaptive
				account.Credentials["api_base_urls"] = map[string]any{APIProtocolChatCompletions: "https://supplier.example/tenant/v1", APIProtocolGemini: "https://native.example", APIProtocolResponses: "https://responses.example"}
			}
			body := chat
			if test.stream {
				body += `,"stream":true,"stream_options":{"include_usage":false,"include_obfuscation":false}`
			}
			body += "}"
			rec := httptest.NewRecorder()
			client, _ := gin.CreateTestContext(rec)
			client.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(body))
			client.Request.Header.Set("Authorization", "Bearer client-key")
			client.Request.Header.Set("x-goog-api-key", "client-key")
			result, err := svc.ForwardAsChatCompletions(context.Background(), client, account, []byte(body))
			require.EqualValues(t, 1, attempts.Load())
			require.Equal(t, "/v1/chat/completions", GetActualOpenAIUpstreamEndpoint(client))
			if test.status != 200 {
				require.Error(t, err)
				require.Nil(t, result)
				var failover *UpstreamFailoverError
				if test.status == 400 {
					require.False(t, errors.As(err, &failover))
					require.Equal(t, test.status, rec.Code)
				} else {
					require.ErrorAs(t, err, &failover)
					require.Equal(t, test.status, failover.StatusCode)
					require.False(t, client.Writer.Written())
				}
				return
			}
			require.NoError(t, err)
			require.Equal(t, "fixture-request", result.RequestID)
			require.Equal(t, "gemini-public", result.Model)
			require.Equal(t, "gemini-upstream", result.UpstreamModel)
			require.Equal(t, 16, result.Usage.InputTokens)
			require.Equal(t, 4, result.Usage.CacheReadInputTokens)
			require.Equal(t, 5, result.Usage.OutputTokens)
			require.Contains(t, rec.Body.String(), `"thought_signature":"reply"`)
			require.Contains(t, rec.Body.String(), `"call_2"`)
			require.Contains(t, rec.Body.String(), `"gemini-public"`)
			require.NotContains(t, rec.Body.String(), "gemini-upstream")
			require.Equal(t, test.stream, strings.Contains(rec.Body.String(), "[DONE]"))
		})
	}
}

func TestGeminiChatUpstreamMappedImageGuard(t *testing.T) {
	for _, inbound := range []string{APIProtocolGemini, APIProtocolChatCompletions, APIProtocolResponses, APIProtocolAnthropic} {
		t.Run(inbound, func(t *testing.T) {
			upstream := &geminiBridgeUpstream{}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			account := geminiBridgeAccount(APIProtocolChatCompletions)
			account.Credentials["model_mapping"] = map[string]any{"alias": "gemini-3.1-flash-image"}
			rec := httptest.NewRecorder()
			client, _ := gin.CreateTestContext(rec)
			client.Request = httptest.NewRequest(http.MethodPost, "/", nil)
			withGeminiImageGateAPIKey(client, imageDisabledGroup())
			var err error
			googleStatus := ""
			if inbound == APIProtocolGemini {
				googleStatus = "INVALID_ARGUMENT"
				_, err = svc.ForwardNative(context.Background(), client, account, "alias", "generateContent", false, []byte(`{"contents":[{"parts":[{"text":"image"}]}]}`))
			} else {
				_, err = svc.forwardGeminiCompatible(context.Background(), client, account, []byte(`{"model":"alias","messages":[{"role":"user","content":"image"}],"max_tokens":64}`), inbound)
			}
			require.Empty(t, upstream.requests)
			require.Error(t, err)
			requireGeminiImagePermissionError(t, rec, googleStatus)
		})
	}
}

func TestGeminiChatUpstreamUsagePresence(t *testing.T) {
	for _, test := range []struct {
		usage       string
		unavailable bool
	}{
		{`null`, true}, {`{}`, true}, {`{"prompt_tokens":-1}`, true}, {`{"prompt_tokens":0,"completion_tokens":0}`, false},
	} {
		t.Run(test.usage, func(t *testing.T) {
			rec := httptest.NewRecorder()
			client, _ := gin.CreateTestContext(rec)
			client.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
			answer := `{"choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":` + test.usage + `}`
			upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: http.StatusOK, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(answer))}}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			result, err := svc.ForwardAsChatCompletions(context.Background(), client, geminiBridgeAccount(APIProtocolChatCompletions), []byte(`{"model":"gemini-public","messages":[{"role":"user","content":"hello"}]}`))
			require.NoError(t, err)
			require.Len(t, upstream.requests, 1)
			require.Equal(t, test.unavailable, result.UsageUnavailable)
		})
	}
}

func TestGeminiChatUpstreamResponsesShape(t *testing.T) {
	for _, protocol := range []string{APIProtocolChatCompletions, APIProtocolAdaptive} {
		for _, state := range []string{"", `,"previous_response_id":"resp_old"`, `,"conversation":"conv_old"`} {
			t.Run(protocol+state, func(t *testing.T) {
				upstream := &geminiBridgeUpstream{}
				cfg := rawChatCompletionsTestConfig()
				svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
				svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
				account := geminiBridgeAccount(protocol)
				account.Credentials["api_base_urls"] = map[string]any{APIProtocolChatCompletions: "https://chat.example"}
				rec := httptest.NewRecorder()
				client, _ := gin.CreateTestContext(rec)
				body := `{"model":"gemini-public","input":"turn"` + state + `}`
				client.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(body))
				_, err := svc.ForwardAsChatCompletions(context.Background(), client, account, []byte(body))
				if state != "" {
					require.Error(t, err)
					require.Equal(t, http.StatusBadRequest, rec.Code)
					require.Empty(t, upstream.requests)
					return
				}
				require.NoError(t, err)
				require.Len(t, upstream.requests, 1)
				require.Equal(t, "turn", gjson.GetBytes(upstream.lastBody, "messages.0.content").String())
				require.False(t, gjson.GetBytes(upstream.lastBody, "input").Exists())
			})
		}
	}
}

func TestGeminiChatUpstreamNativeOptions(t *testing.T) {
	const contents = `"contents":[{"parts":[{"text":"hello"}]}]`
	for _, test := range []struct {
		name, action, body string
		status             int
	}{
		{"mapped", "generateContent", `{` + contents + `,"generationConfig":{"seed":7,"presencePenalty":0.4,"frequency_penalty":0.5,"thinkingConfig":{"thinkingLevel":"HIGH"}}}`, 200},
		{"mixed casing", "generateContent", `{` + contents + `,"generation_config":{"responseModalities":["IMAGE"]}}`, 400},
		{"numeric text", "generateContent", `{` + contents + `,"generationConfig":{"responseModalities":[1]}}`, 200},
		{"unsupported topK", "generateContent", `{` + contents + `,"generationConfig":{"topK":5}}`, 400},
		{"token budget", "generateContent", `{` + contents + `,"generation_config":{"thinking_config":{"thinking_budget":1024}}}`, 400},
		{"wrapped count", "countTokens", `{"generateContentRequest":{` + contents + `,"safetySettings":[{"category":"x"}]}}`, 200},
		{"snake case count", "countTokens", `{"generate_content_request":{` + contents + `,"safety_settings":[{"category":"x"}]}}`, 200},
	} {
		t.Run(test.name, func(t *testing.T) {
			upstream := &geminiBridgeUpstream{}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			rec := httptest.NewRecorder()
			client, _ := gin.CreateTestContext(rec)
			client.Request = httptest.NewRequest(http.MethodPost, "/v1beta/models/gemini-public:"+test.action, strings.NewReader(test.body))
			result, err := svc.ForwardNative(context.Background(), client, geminiBridgeAccount(APIProtocolChatCompletions), "gemini-public", test.action, false, []byte(test.body))
			require.Equal(t, test.status, rec.Code, rec.Body.String())
			if test.status == 400 {
				require.Error(t, err)
				require.Empty(t, upstream.requests)
				return
			}
			require.NoError(t, err)
			if test.action == "countTokens" {
				require.Empty(t, upstream.requests)
				require.True(t, result.UsageUnavailable)
				require.EqualValues(t, 5, gjson.Get(rec.Body.String(), "totalBillableCharacters").Int())
				return
			}
			require.Len(t, upstream.requests, 1)
			if test.name == "mapped" {
				require.EqualValues(t, 7, gjson.GetBytes(upstream.lastBody, "seed").Int())
				require.Equal(t, 0.4, gjson.GetBytes(upstream.lastBody, "presence_penalty").Float())
				require.Equal(t, 0.5, gjson.GetBytes(upstream.lastBody, "frequency_penalty").Float())
				require.Equal(t, "high", gjson.GetBytes(upstream.lastBody, "reasoning_effort").String())
				require.NotNil(t, result.ReasoningEffort)
				require.Equal(t, "high", *result.ReasoningEffort)
			}
		})
	}
}

func TestGeminiChatUpstreamFailoverPin(t *testing.T) {
	chat := geminiBridgeAccount(APIProtocolChatCompletions)
	native := geminiBridgeAccount("")
	adaptive := geminiBridgeAccount(APIProtocolAdaptive)
	adaptive.Credentials["api_base_urls"] = map[string]any{
		APIProtocolGemini: "https://native.example", APIProtocolChatCompletions: "https://chat.example", APIProtocolResponses: "https://responses.example",
	}
	for _, test := range []struct {
		inbound, body string
		matchesChat   bool
	}{
		{APIProtocolChatCompletions, `{"messages":[]}`, true},
		{APIProtocolChatCompletions, `{"input":"turn"}`, false},
		{APIProtocolGemini, "", false},
		{APIProtocolAnthropic, "", true},
		{APIProtocolResponses, "", false},
	} {
		ctx := WithGeminiFailoverProtocol(t.Context(), chat, test.inbound, []byte(test.body))
		require.True(t, geminiFailoverProtocolAllowed(ctx, chat))
		require.False(t, geminiFailoverProtocolAllowed(ctx, native))
		require.Equal(t, test.matchesChat, geminiFailoverProtocolAllowed(ctx, adaptive))
		require.True(t, geminiFailoverProtocolAllowed(t.Context(), native))
		nativeCtx := WithGeminiFailoverProtocol(t.Context(), native, test.inbound, []byte(test.body))
		require.Same(t, t.Context(), nativeCtx)
		require.Same(t, t.Context(), WithGeminiFailoverProtocol(t.Context(), geminiBridgeAccount(APIProtocolResponses), test.inbound, []byte(test.body)))
	}
}
