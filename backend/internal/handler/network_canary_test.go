//go:build unit

package handler

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/networkchat"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestNetworkToolCanaryLegacyIsolation(t *testing.T) {
	for _, scenario := range []struct {
		ids     string
		account int64
		model   string
	}{
		{"1010", 121, "gpt-6.1-terra"}, {"101,202", 251, "gpt-6.3-astra"},
	} {
		t.Run(scenario.ids, func(t *testing.T) {
			upstream := &deepseekTestTransport{respond: func(request *http.Request, accountID int64) (*http.Response, error) {
				require.Equal(t, scenario.account, accountID)
				body, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				require.Equal(t, scenario.model, gjson.GetBytes(body, "model").Str)
				return deepseekTestReply(200, strings.NewReader(`{"results":[]}`)), nil
			}}
			handler, _, charges := newNetworkChatFixture(t, true, upstream)
			handler.cfg.Gateway.DeepSeekTools = config.GatewayDeepSeekToolsConfig{Enabled: true, SearchGroupID: 12, SearchModel: "gpt-6.1-terra"}
			handler.cfg.Gateway.NetworkTools.APIKeyIDs = scenario.ids
			handler.cfg.Gateway.NetworkTools.ChatEnabled = false
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{"query":"IANA"}`, service.PlatformDeepseek, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group.RateMultiplier = 2
			key.Group.Status = service.StatusActive
			handler.NetworkTool(request, "search")
			require.Equal(t, 200, recorder.Code, recorder.Body.String())
			require.Equal(t, []int64{scenario.account}, upstream.accounts)
			require.Empty(t, charges.commands)
		})
	}
}

func TestNetworkChatCanaryStopsBeforeConversion(t *testing.T) {
	for _, scenario := range []struct {
		ids          string
		chat, active bool
	}{
		{"1010", true, false}, {"101", false, false}, {"101", true, true}, {"*", true, true},
	} {
		handler, _, _ := newNetworkChatFixture(t, true, &deepseekTestTransport{})
		handler.cfg.Gateway.NetworkTools.APIKeyIDs = scenario.ids
		handler.cfg.Gateway.NetworkTools.ChatEnabled = scenario.chat
		gateway := &GatewayHandler{cfg: handler.cfg}
		request, _ := fileOwnerTestContext(http.MethodPost, "/v1beta/models/deepseek-flash:generateContent", `{"contents":[{"role":"user","parts":[{"text":"IANA"}]}],"tools":[{"googleSearch":{}}]}`, service.PlatformDeepseek, "", 7)
		request.Params = gin.Params{{Key: "modelAction", Value: "/deepseek-flash:generateContent"}}
		key, _ := middleware.GetAPIKeyFromContext(request)
		called := false
		gateway.ServeGeminiViaChatCompletions(request, func(turn *gin.Context) {
			called = true
			payload, err := io.ReadAll(turn.Request.Body)
			require.NoError(t, err)
			require.Equal(t, scenario.active, gjson.GetBytes(payload, "tools.0").Exists())
			turn.JSON(200, gin.H{"choices": []gin.H{{"message": gin.H{"role": "assistant", "content": "ok"}, "finish_reason": "stop"}}})
		})
		require.True(t, called)
		account := &service.Account{ID: 41, Platform: service.PlatformDeepseek, Type: service.AccountTypeAPIKey}
		attempt := handler.networkChatAttempt(key, nil, account, service.ChannelMappingResult{}, "deepseek-flash", networkchat.Chat, false)
		plan, err := attempt.prepare(request, []byte(`{"tools":[{"type":"network_weather"}]}`))
		require.NoError(t, err)
		require.Equal(t, scenario.active, plan != nil)
	}
}
