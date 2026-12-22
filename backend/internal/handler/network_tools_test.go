package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestNetworkToolPoolTransition(t *testing.T) {
	bridge := &networkToolBridge{pools: []int64{25, 12}}
	request, _ := gin.CreateTestContext(httptest.NewRecorder())
	request.Request = httptest.NewRequest(http.MethodPost, "/v1/tools/search", nil)
	for _, unavailable := range []error{service.ErrNoAvailableAccounts, service.ErrOpenAIRPMExhausted} {
		require.True(t, bridge.canAdvance(request, 0, unavailable, nil))
		require.False(t, bridge.canAdvance(request, 1, unavailable, nil))
		require.True(t, bridge.canAdvance(request, 0, unavailable, &service.UpstreamFailoverError{StatusCode: 429}))
		require.False(t, bridge.canAdvance(request, 0, unavailable, &service.UpstreamFailoverError{StatusCode: 504}))
		require.False(t, bridge.canAdvance(request, 0, unavailable, &service.UpstreamFailoverError{StatusCode: 403, Scope: service.GatewayFailureScopeRequest}))
		require.False(t, bridge.canAdvance(request, 0, unavailable, &service.UpstreamFailoverError{StatusCode: 429, ErrorBodyTruncated: true}))
	}
	for _, unexpected := range []error{nil, context.Canceled, service.ErrOpenAIRPMUnavailable, service.ErrAPIKeyPrimaryGroupRequired, errors.New("db unavailable")} {
		require.False(t, bridge.canAdvance(request, 0, unexpected, nil))
	}
	ctx, cancel := context.WithCancel(request.Request.Context())
	cancel()
	cancelled := request.Copy()
	cancelled.Request = request.Request.WithContext(ctx)
	require.False(t, bridge.canAdvance(cancelled, 0, service.ErrNoAvailableAccounts, nil))
	request.Writer.WriteHeaderNow()
	require.False(t, bridge.canAdvance(request, 0, service.ErrNoAvailableAccounts, nil))
}

func TestAlphaSearchGroupAdmissionKeepsPlatformBoundary(t *testing.T) {
	for _, platform := range []string{service.PlatformOpenAI, service.PlatformComposite, service.PlatformDeepseek, service.PlatformGemini} {
		key := &service.APIKey{Group: &service.Group{Platform: platform}}
		require.Equal(t, platform == service.PlatformOpenAI || platform == service.PlatformComposite, alphaSearchGroupAllowed(key, nil))
		require.Equal(t, platform == service.PlatformDeepseek, alphaSearchGroupAllowed(key, &networkToolBridge{platform: service.PlatformDeepseek}))
		require.True(t, alphaSearchGroupAllowed(key, &networkToolBridge{platform: platform}))
	}
	require.False(t, alphaSearchGroupAllowed(nil, &networkToolBridge{}))
}

func TestDeepSeekToolRejectsInvalidRequestBeforeBackend(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, test := range []struct {
		name, platform, body string
		enabled              bool
		status               int
	}{
		{"wrong_platform", service.PlatformOpenAI, `{"query":"example"}`, true, 404},
		{"disabled_uses_native_without_dependencies", service.PlatformDeepseek, `{"query":"example"}`, false, 503},
		{"invalid_query", service.PlatformDeepseek, `{"query":" "}`, true, 400},
		{"invalid_type", service.PlatformDeepseek, `{"query":23}`, true, 400},
	} {
		t.Run(test.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/tools/search", strings.NewReader(test.body))
			c.Set(string(middleware2.ContextKeyAPIKey), &service.APIKey{Group: &service.Group{Platform: test.platform}})
			cfg := &config.Config{}
			cfg.Gateway.DeepSeekTools = config.GatewayDeepSeekToolsConfig{Enabled: test.enabled, SearchGroupID: 12, SearchModel: "gpt-6-astra"}
			h := &OpenAIGatewayHandler{cfg: cfg}
			h.NetworkTool(c, "search")
			require.Equal(t, test.status, recorder.Code)
			require.Empty(t, recorder.Header().Get("X-Search-Provider"))
		})
	}
}
