//go:build unit

package handler

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/internal/testutil"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestDeepseekToolsPublicDispatch(t *testing.T) {
	for _, op := range []struct {
		name, request, response string
		handle                  func(*OpenAIGatewayHandler, *gin.Context)
	}{
		{"search", `{"query":"example"}`, `{"results":[{"title":"found"}]}`, (*OpenAIGatewayHandler).DeepseekSearchOrBridge},
		{"fetch", `{"url":"https://example.com"}`, `{"content":"found"}`, (*OpenAIGatewayHandler).DeepseekFetchOrBridge},
	} {
		for _, tc := range []struct {
			name, platform string
			bridgeEnabled  bool
			bridgeSelected bool
		}{
			{"deepseek-native", service.PlatformDeepseek, false, false},
			{"composite-native", service.PlatformComposite, true, false},
			{"deepseek-bridge", service.PlatformDeepseek, true, true},
		} {
			t.Run(op.name+"/"+tc.name, func(t *testing.T) {
				up := &deepseekTestTransport{respond: func(r *http.Request, _ int64) (*http.Response, error) {
					require.True(t, strings.HasSuffix(r.URL.Path, "/tools/"+op.name), r.URL.Path)
					return deepseekTestReply(http.StatusOK, strings.NewReader(op.response)), nil
				}}
				h, _, billing := newDeepseekProxyHandler(t, 1, up, nil)
				h.cfg.Gateway.DeepSeekTools.Enabled = tc.bridgeEnabled
				c, w := fileOwnerTestContext(http.MethodPost, "/v1/tools/"+op.name, op.request, tc.platform, "", 7)
				key, _ := middleware.GetAPIKeyFromContext(c)
				key.Group.RateMultiplier = 1
				op.handle(h, c)
				if tc.bridgeSelected {
					// An unconfigured bridge must never fall through to the healthy native account.
					require.Equal(t, http.StatusServiceUnavailable, w.Code)
					require.Contains(t, w.Body.String(), "Search backend is not configured")
					require.Empty(t, up.accounts)
					require.Empty(t, billing.commands)
					return
				}
				require.Equal(t, http.StatusOK, w.Code, w.Body.String())
				require.JSONEq(t, op.response, w.Body.String())
				require.Equal(t, []int64{1}, up.accounts)
				require.Len(t, billing.commands, 1)
			})
		}
	}
}

func TestOpenAIFilesAdmission(t *testing.T) {
	cache := testutil.NewRedisGatewayCache(t)
	store := cache.(service.DeepseekFileStore)
	ctx := service.WithOpenAIFileScope(context.Background())
	require.NoError(t, store.SaveDeepseekFile(ctx, 7, service.DeepseekFile{ID: "audio", AccountID: 11, Origin: "https://upstream.example"}))
	require.NoError(t, store.SaveDeepseekFile(ctx, 8, service.DeepseekFile{ID: "other-user", AccountID: 11, Origin: "https://upstream.example"}))
	require.NoError(t, store.SaveDeepseekFile(context.Background(), 7, service.DeepseekFile{ID: "deepseek", AccountID: 12, Origin: service.DefaultDeepseekBaseURL}))
	handler, upstream := fileOwnerTestHandler(t, cache, service.PlatformOpenAI)
	request, recorder := fileOwnerTestContext(http.MethodGet, "/v1/files", "", service.PlatformOpenAI, "", 7)
	handler.DeepseekTools(request, "files_list")
	require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
	require.Contains(t, recorder.Body.String(), `"audio"`)
	require.NotContains(t, recorder.Body.String(), `"other-user"`)
	require.NotContains(t, recorder.Body.String(), `"deepseek"`)

	request, recorder = fileOwnerTestContext(http.MethodGet, "/v1/files", "", service.PlatformOpenAI, "", 7)
	request.Request.Header.Set("anthropic-beta", "files-api-2025-04-14")
	handler.DeepseekTools(request, "files_list")
	require.Equal(t, http.StatusNotFound, recorder.Code, recorder.Body.String())
	require.Empty(t, upstream.ids)
}

func TestDeepseekToolsAdmission(t *testing.T) {
	for _, tc := range []struct {
		platform, path, endpoint string
		status                   int
		message                  string
	}{
		{"grok", "/v1/files", "files_list", 404, "not_found_error"},
		{"grok", "/v1/tools/search", "search", 404, "not_found_error"},
		{"openai", "/v1/tools/search", "search", 404, "not_found_error"},
		{"anthropic", "/v1/tools/search", "search", 404, "not_found_error"},
		{"", "/v1/tools/search", "search", 404, "not_found_error"},
		{"deepseek", "/v1/tools/search", "search", 503, "No available DeepSeek accounts"},
		{"composite", "/v1/tools/search", "search", 503, "No available DeepSeek accounts"},
		{"deepseek", "/v1/tools/search", "empty body", 400, "request body is required"},
	} {
		slots := &deepseekAdmissionCache{deepseekToolsSlotCache: deepseekToolsSlotCache{held: map[string]struct{}{}}}
		h, repo, commands := newDeepseekProxyHandler(t, 1, &deepseekTestTransport{}, service.NewConcurrencyService(slots))
		repo.accounts[0].Credentials["base_url"] = "https://unprobed.example"
		c, w := fileOwnerTestContext("POST", tc.path, `{"query":"q"}`, tc.platform, "", 7)
		endpoint := tc.endpoint
		if endpoint == "empty body" {
			endpoint = "search"
			c.Request.Body = nil
		}
		if endpoint == "files_list" {
			c.Request.Method = "GET"
		}
		h.DeepseekTools(c, endpoint)
		require.Equal(t, tc.status, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), tc.message)
		require.Zero(t, slots.acquires)
		require.Zero(t, slots.releaseCount())
		require.Zero(t, slots.outstanding())
		require.Empty(t, commands.commands)
	}
}

type deepseekToolsSlotCache struct {
	service.ConcurrencyCache
	mu       sync.Mutex
	held     map[string]struct{}
	acquires int
	releases int
}

func (c *deepseekToolsSlotCache) AcquireAccountSlot(_ context.Context, _ int64, maxConcurrency int, requestID string) (bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.held) >= maxConcurrency {
		return false, nil
	}
	c.held[requestID] = struct{}{}
	c.acquires++
	return true, nil
}

func (c *deepseekToolsSlotCache) ReleaseAccountSlot(_ context.Context, _ int64, requestID string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.releases++
	delete(c.held, requestID)
	return nil
}

func (c *deepseekToolsSlotCache) outstanding() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.held)
}

func (c *deepseekToolsSlotCache) releaseCount() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.releases
}

func TestDeepseekAPIKeyLiteInvalidFirstFrame(t *testing.T) {
	runOpenAIResponsesWebSocketUsageLogCase(t, openAIResponsesWSUsageLogCase{
		ingressMode:             service.OpenAIWSIngressModePassthrough,
		firstPayload:            `{"type":"response.create","model":"gpt-5","input":"hello","tools":[{"type":"deepseek_web_search"}],"parallel_tool_calls":"yes","client_metadata":{"ws_request_header_x_openai_internal_codex_responses_lite":"true"}}`,
		firstFrameCloseExpected: true, closeReason: "parallel_tool_calls to be a boolean",
	})
}
