package service

import (
	"bytes"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type claude56NativeRecorder struct {
	anthropicHTTPUpstreamRecorder
	calls int
}

func (u *claude56NativeRecorder) DoWithTLS(req *http.Request, proxy string, accountID int64, concurrency int, profile *tlsfingerprint.Profile) (*http.Response, error) {
	u.calls++
	return u.anthropicHTTPUpstreamRecorder.DoWithTLS(req, proxy, accountID, concurrency, profile)
}

func TestClaude56NativeSignedHistory(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, model := range []string{"claude-opus-5-6", "claude-sonnet-5-6"} {
		t.Run(model, func(t *testing.T) {
			const history = `"system":[{"type":"text","text":"keep exactly"}],"tools":[{"name":"watch","input_schema":{"type":"object"}}],"messages":[{"role":"user","content":"start"},{"role":"assistant","content":[{"type":"thinking","thinking":"","signature":"opaque-fixture"},{"type":"redacted_thinking","data":"opaque-data"},{"type":"tool_use","id":"toolu_fixture","name":"watch","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_fixture","content":"result","cache_control":{"type":"ephemeral","ttl":"1h"}}]}]`
			body := []byte(fmt.Sprintf(`{ "model":%q,"max_tokens":2048,"output_config":{"effort":"max"},%s }`, model, history))
			account := newAnthropicAPIKeyAccountForTest()
			account.Extra = nil
			account.Credentials["model_mapping"] = map[string]any{model: model, "claude-opus-5-5": "claude-opus-5-5"}

			cfg := &config.Config{}
			upstream := &claude56NativeRecorder{}
			svc := &GatewayService{cfg: cfg, responseHeaderFilter: compileResponseHeaderFilter(cfg), httpUpstream: upstream, rateLimitService: &RateLimitService{}, deferredService: &DeferredService{}}
			enabled, err := svc.ResolveAnthropicMessagesPassthrough(context.Background(), account, model)
			require.NoError(t, err)
			require.True(t, enabled)
			require.False(t, account.hasClaude56NativeModel("claude-opus-5-5"))
			require.False(t, account.hasClaude56NativeModel("anthropic/"+model))
			require.False(t, account.hasClaude56NativeModel(model+"-other"))
			groupID := int64(18)
			require.Contains(t, availableModelsFromAccounts([]Account{*account}, &groupID, PlatformAnthropic), model)
			account.Extra = map[string]any{"anthropic_strip_claude_code_identity": true}
			enabled, err = svc.ResolveAnthropicMessagesPassthrough(context.Background(), account, model)
			require.Error(t, err)
			require.False(t, enabled)
			account.Extra = nil

			for _, status := range []int{http.StatusOK, http.StatusBadRequest} {
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil)
				c.Request.Header.Set("X-Api-Key", "fixture-client-key")
				reply := fmt.Sprintf(`{"type":"message","role":"assistant","model":%q,"content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn","usage":{"input_tokens":9,"output_tokens":3,"cache_read_input_tokens":2,"cache_creation_input_tokens":11,"cache_creation":{"ephemeral_5m_input_tokens":4,"ephemeral_1h_input_tokens":7}}}`, model)
				if status == http.StatusBadRequest {
					reply = `{"type":"error","error":{"type":"invalid_request_error","message":"thinking block is bound to a different conversation"}}`
				}
				upstream.resp = &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(reply))}
				before := upstream.calls
				result, err := svc.Forward(context.Background(), c, account, &ParsedRequest{Body: NewRequestBodyRef(body), Model: model})
				require.Equal(t, before+1, upstream.calls)
				require.Equal(t, body, upstream.lastBody)
				require.Nil(t, upstream.lastReq.GetBody)
				require.Equal(t, "upstream-anthropic-key", getHeaderRaw(upstream.lastReq.Header, "x-api-key"))
				require.Equal(t, status, rec.Code)
				require.Equal(t, reply, rec.Body.String())
				if status == http.StatusBadRequest {
					require.Error(t, err)
					continue
				}
				require.NoError(t, err)
				require.Equal(t, model, result.UpstreamModel)
				require.Equal(t, model, result.UpstreamResponseModel)
				require.Equal(t, 7, result.Usage.CacheCreation1hTokens)
				require.Equal(t, 4, result.Usage.CacheCreation5mTokens)
			}
		})
	}
}

func TestClaude56NativeCompressedEntityMustMatchAdmission(t *testing.T) {
	const model = "claude-opus-5-6"
	body := []byte(`{"model":"claude-opus-5-6","output_config":{"effort":"max"},"messages":[]}`)
	var compressed bytes.Buffer
	encoder := gzip.NewWriter(&compressed)
	_, err := encoder.Write(body)
	require.NoError(t, err)
	require.NoError(t, encoder.Close())
	inbound := httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(compressed.Bytes()))
	inbound.Header.Set("Content-Encoding", "gzip")
	_, _, err = pkghttputil.ReadJSONRequestBodyWithOriginal(inbound, 1<<20)
	require.NoError(t, err)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = inbound
	account := newAnthropicAPIKeyAccountForTest()
	account.Extra = nil
	account.Credentials["model_mapping"] = map[string]any{model: model}
	cfg := &config.Config{}
	svc := &GatewayService{cfg: cfg}
	_, wire, err := svc.buildUpstreamRequestAnthropicAPIKeyPassthrough(inbound.Context(), c, account, body, "synthetic-key")
	require.NoError(t, err)
	require.Equal(t, compressed.Bytes(), wire)
	rewritten := bytes.Replace(body, []byte(`"max"`), []byte(`"low"`), 1)
	_, _, err = svc.buildUpstreamRequestAnthropicAPIKeyPassthrough(inbound.Context(), c, account, rewritten, "synthetic-key")
	require.ErrorContains(t, err, "rewritten request entity")
}

func TestClaude56CountTokensRetainsExistingBetaPolicy(t *testing.T) {
	cfg := &config.Config{}
	for _, model := range []string{"claude-opus-5-6", "claude-sonnet-5-6"} {
		t.Run(model, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages/count_tokens", nil)
			c.Request.Header.Set("Anthropic-Beta", "fast-mode-2026-02-01,kept-fixture")
			c.Set(betaPolicyFilterSetKey, map[string]struct{}{"fast-mode-2026-02-01": {}})
			account := newAnthropicAPIKeyAccountForTest()
			account.Extra = nil
			account.Credentials["model_mapping"] = map[string]any{model: model}
			upstream := &claude56NativeRecorder{}
			upstream.resp = &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"input_tokens":11}`))}
			svc := &GatewayService{cfg: cfg, httpUpstream: upstream, rateLimitService: &RateLimitService{}}
			body := []byte(fmt.Sprintf(`{"model":%q,"max_tokens":100,"messages":[{"role":"assistant","content":[{"type":"thinking","thinking":"","signature":"fixture"},{"type":"text","text":""}]}]}`, model))
			err := svc.ForwardCountTokens(context.Background(), c, account, &ParsedRequest{Body: NewRequestBodyRef(body), Model: model})
			require.NoError(t, err)
			require.Equal(t, 1, upstream.calls)
			require.Equal(t, "kept-fixture", getHeaderRaw(upstream.lastReq.Header, "anthropic-beta"))
			require.Equal(t, gjson.GetBytes(body, "messages").Raw, gjson.GetBytes(upstream.lastBody, "messages").Raw)
			require.False(t, gjson.GetBytes(upstream.lastBody, "max_tokens").Exists())
		})
	}
}
