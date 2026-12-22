package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/deepseektools"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestDeepSeekToolsFetchExcludesPATBeforeForward(t *testing.T) {
	native := &service.Account{ID: 42, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth,
		Credentials: map[string]any{"access_token": "fixture-oauth-token", "chatgpt_account_id": "fixture-account"}}
	pat := &service.Account{ID: 43, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth,
		Credentials: map[string]any{"access_token": "at-fixture-only", "auth_mode": service.OpenAIAuthModePersonalAccessToken, "chatgpt_account_id": "fixture-account"}}
	require.True(t, pat.IsOpenAIPersonalAccessToken(), "the rejected fixture must exercise PAT detection")
	for _, operation := range []string{"fetch", "image_search", "weather", "finance", "find_in_page"} {
		tool := &networkToolBridge{request: &deepseektools.Request{Operation: operation}}
		require.False(t, tool.allows(pat))
		require.False(t, tool.allows(nil))
		require.True(t, tool.allows(native))
	}
	search := &networkToolBridge{request: &deepseektools.Request{Operation: "search"}}
	require.True(t, search.allows(pat), "search may still use PAT citation results")
	search.request.NeedContent = true
	require.False(t, search.allows(pat), "requested page content requires a native-capable backend")
	require.True(t, search.allows(native))
	require.True(t, (*networkToolBridge)(nil).allows(pat), "ordinary alpha retains PAT fallback")
}

func TestDeepSeekToolsFailoverExhaustedDoesNotExposeUpstreamBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/tools/search", nil)
	failure := &service.UpstreamFailoverError{StatusCode: http.StatusServiceUnavailable,
		ResponseBody: []byte(`{"error":{"message":"FIXTURE_PRIVATE_ERROR"},"encrypted_output":"FIXTURE_CIPHERTEXT"}`)}
	bridge := &networkToolBridge{request: &deepseektools.Request{Operation: "search"}, pools: []int64{12}}
	h := &OpenAIGatewayHandler{}
	h.handleAlphaSearchFailoverExhausted(c, failure, false, bridge)
	require.Equal(t, http.StatusBadGateway, rec.Code)
	require.True(t, gjson.Valid(rec.Body.String()))
	require.NotEmpty(t, gjson.Get(rec.Body.String(), "error.message").String())
	require.NotContains(t, rec.Body.String(), "encrypted_output")
	require.NotContains(t, rec.Body.String(), "FIXTURE_CIPHERTEXT")
	require.NotContains(t, rec.Body.String(), "FIXTURE_PRIVATE_ERROR")
}
