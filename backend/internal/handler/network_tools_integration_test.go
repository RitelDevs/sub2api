//go:build unit

package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type networkToolAccountRepo struct {
	deepseekPolicyRepo
	pools []int64
}

type nativeToolProbe struct {
	available bool
	err       error
}

func (probe nativeToolProbe) ProbeAPIKeyGroup(context.Context, *service.Group, string, string) (service.APIKeyGroupAvailability, error) {
	return service.APIKeyGroupAvailability{Available: probe.available}, probe.err
}

type blockedToolQuota struct {
	service.UserPlatformQuotaRepository
}

func (blockedToolQuota) GetByUserPlatform(_ context.Context, userID int64, platform string) (*service.UserPlatformQuotaRecord, error) {
	if platform != service.PlatformOpenAI {
		return nil, nil
	}
	limit, now := 1.0, time.Now()
	return &service.UserPlatformQuotaRecord{UserID: userID, Platform: platform, DailyLimitUSD: &limit, DailyWindowStart: &now, DailyUsageUSD: limit}, nil
}

func TestNetworkToolNativeDispatch(t *testing.T) {
	for _, platform := range []string{service.PlatformDeepseek, service.PlatformComposite} {
		t.Run(platform, func(t *testing.T) {
			upstream := &deepseekTestTransport{respond: func(req *http.Request, _ int64) (*http.Response, error) {
				require.True(t, strings.HasSuffix(req.URL.Path, "/tools/search"))
				return deepseekTestReply(200, strings.NewReader(`{"results":[{"title":"native"}]}`)), nil
			}}
			handler, _, charges := newDeepseekProxyHandler(t, 1, upstream, nil)
			handler.cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}
			handler.apiKeyService.SetGroupRouter(nativeToolProbe{err: errors.New("probe unavailable")})
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{"query":"example"}`, platform, "", 7)
			handler.NetworkTool(request, "search")
			require.Equal(t, 503, recorder.Code)
			require.Empty(t, upstream.accounts)
			handler.apiKeyService.SetGroupRouter(nativeToolProbe{available: true})
			request, recorder = fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{"query":"example"}`, platform, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group.RateMultiplier = 1
			handler.NetworkTool(request, "search")
			require.Equal(t, 200, recorder.Code, recorder.Body.String())
			require.Equal(t, []int64{1}, upstream.accounts)
			require.Len(t, charges.commands, 1)
		})
	}
}

func TestNetworkToolCompositeQuotaBeforeDispatch(t *testing.T) {
	upstream := &deepseekTestTransport{}
	handler, _, charges := newDeepseekBillingHandler(t, 0, upstream, nil, &cachedBillingUsageRepo{}, blockedToolQuota{})
	handler.cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}
	request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/weather", `{"location":"Tokyo"}`, service.PlatformComposite, "", 7)
	handler.NetworkTool(request, "weather")
	require.Equal(t, 429, recorder.Code, recorder.Body.String())
	require.Empty(t, upstream.accounts)
	require.Empty(t, charges.commands)
}

func (repo *networkToolAccountRepo) ListSchedulableByGroupIDAndPlatform(ctx context.Context, groupID int64, platform string) ([]service.Account, error) {
	repo.pools = append(repo.pools, groupID)
	accounts, err := repo.ListSchedulableByPlatform(ctx, platform)
	return slices.DeleteFunc(accounts, func(account service.Account) bool {
		return !slices.Contains(account.GroupIDs, groupID)
	}), err
}

func TestNetworkToolIntegration(t *testing.T) {
	const body = `{"query":"IANA example domains"}`
	const success = `{"results":[{"title":"Example Domains","url":"https://www.iana.org/help/example-domains","snippet":"Reserved for documentation"}],"encrypted_output":"not-for-client"}`
	for _, scenario := range []struct {
		name, platform, reply string
		primaryStatus         int
		status                int
	}{
		{"gemini_uses_primary", service.PlatformGemini, success, http.StatusOK, http.StatusOK},
		{"isolated_oauth", service.PlatformAnthropic, success, http.StatusOK, http.StatusOK},
		{"deepseek_missing_native", service.PlatformDeepseek, success, http.StatusOK, http.StatusOK},
		{"composite_missing_native", service.PlatformComposite, success, http.StatusOK, http.StatusOK},
		{"anthropic_uses_fallback_when_primary_empty", service.PlatformAnthropic, success, 0, http.StatusOK},
		{"endpoint_rejected_then_fallback", service.PlatformAnthropic, success, http.StatusNotFound, http.StatusOK},
		{"isolated_oauth_missing_endpoint", service.PlatformAnthropic, success, http.StatusNotFound, http.StatusOK},
		{"invalid_argument_is_final", service.PlatformAnthropic, `{"error":{"code":"invalid_request_error","param":"query"}}`, 400, 400},
		{"policy_is_final", service.PlatformAnthropic, `{"error":{"code":"cyber_policy","message":"channel does not support /v1/alpha/search"}}`, 404, 404},
		{"context_is_final", service.PlatformAnthropic, `{"error":{"code":"context_length_exceeded","message":"alpha/search is unsupported"}}`, 405, 405},
		{"empty_search_is_final", service.PlatformGemini, `{"results":[]}`, http.StatusOK, http.StatusOK},
		{"embedded_error_is_final", service.PlatformAnthropic, `{"error":{"message":"backend failed"}}`, http.StatusOK, http.StatusBadGateway},
		{"transport_unknown_is_final", service.PlatformAnthropic, "", http.StatusOK, http.StatusBadGateway},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			cfg := &config.Config{RunMode: config.RunModeStandard}
			cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}
			groups := &groupMapRepo{groups: map[int64]*service.Group{
				25: {ID: 25, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.05},
				12: {ID: 12, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.6},
			}}
			channels := service.NewChannelService(&openAIWSUsageHandlerChannelRepoStub{}, groups, nil, nil, nil)
			repo := &networkToolAccountRepo{}
			for _, pool := range []int64{25, 12} {
				if pool == 25 && scenario.primaryStatus == 0 {
					continue
				}
				account := newPinnedCodexAccount(pool*10+1, service.StatusActive, true, false)
				account.GroupIDs = []int64{pool}
				if strings.HasPrefix(scenario.name, "isolated_oauth") && pool == 25 {
					account.Type = service.AccountTypeOAuth
					account.Credentials = map[string]any{"access_token": "fixture", "chatgpt_account_id": "testing"}
					account.Extra = map[string]any{service.QualityGroupIsolationKey: map[string]any{"version": 1, "isolation_group_id": 25}, service.GatewayBorrowModelsKey: []string{cfg.Gateway.NetworkTools.SearchModel}}
				}
				repo.accounts = append(repo.accounts, account)
			}
			upstream := &deepseekTestTransport{respond: func(request *http.Request, accountID int64) (*http.Response, error) {
				require.Empty(t, request.URL.RawQuery)
				if strings.HasPrefix(scenario.name, "isolated_oauth") && accountID == 251 {
					require.Equal(t, "/backend-api/codex/alpha/search", request.URL.Path)
					require.Equal(t, "testing", request.Header.Get("ChatGPT-Account-Id"))
				} else {
					require.Equal(t, "/v1/alpha/search", request.URL.Path)
				}
				payload, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				require.Equal(t, cfg.Gateway.NetworkTools.SearchModel, gjson.GetBytes(payload, "model").String())
				require.Equal(t, "IANA example domains", gjson.GetBytes(payload, "commands.search_query.0.q").String())
				if accountID == 251 && scenario.primaryStatus >= 400 && scenario.reply != success {
					return deepseekTestReply(scenario.primaryStatus, strings.NewReader(scenario.reply)), nil
				}
				if accountID == 251 && scenario.primaryStatus == http.StatusNotFound {
					return deepseekTestReply(http.StatusNotFound, strings.NewReader(`{"error":{"message":"Not Found"}}`)), nil
				}
				if scenario.reply == "" {
					return nil, errors.New("unknown after upstream write")
				}
				return deepseekTestReply(http.StatusOK, strings.NewReader(scenario.reply)), nil
			}}
			billing := service.NewBillingCacheService(nil, &cachedBillingUserRepo{balance: 5}, nil, nil, nil, nil, cfg, nil)
			t.Cleanup(billing.Stop)
			logs := &cachedBillingUsageRepo{}
			charges := &compatStreamUsageBillingRepo{}
			rateLimits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
			gateway := service.NewOpenAIGatewayService(repo, nil, logs, charges, nil, nil, nil, &deepseekProxyFileCache{}, cfg, nil, nil,
				service.NewBillingService(cfg, nil), rateLimits, billing, upstream, &service.DeferredService{}, nil, nil, nil, channels, nil, nil, nil)
			handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
			handler.maxAccountSwitches = 3
			handler.apiKeyService.SetGroupRouter(nativeToolProbe{})
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/search?key=client-only", body, scenario.platform, "", 7)
			key, ok := middleware.GetAPIKeyFromContext(request)
			require.True(t, ok)
			key.Quota = 3
			price := 0.024
			key.Group.WebSearchPricePerCall = &price
			key.Group.RateMultiplier = 0.75
			handler.NetworkTool(request, "search")

			require.Equal(t, scenario.status, recorder.Code, recorder.Body.String())
			wantAccount := int64(251)
			require.NotEmpty(t, repo.pools)
			require.Equal(t, int64(25), repo.pools[0])
			if scenario.primaryStatus != http.StatusOK && scenario.reply == success {
				wantAccount = 121
				require.Contains(t, repo.pools, int64(12))
			} else {
				require.NotContains(t, repo.pools, int64(12))
			}
			if scenario.primaryStatus == http.StatusNotFound && scenario.reply == success {
				require.Equal(t, []int64{251, 121}, upstream.accounts)
			} else {
				require.Equal(t, []int64{wantAccount}, upstream.accounts)
			}
			require.NotContains(t, recorder.Body.String(), "not-for-client")
			require.NotContains(t, recorder.Body.String(), "unknown after upstream write")
			if scenario.reply != success {
				require.Empty(t, charges.commands)
				require.Empty(t, logs.totals())
				if scenario.status == http.StatusOK {
					require.Equal(t, "[]", gjson.Get(recorder.Body.String(), "results").Raw)
				}
				return
			}
			require.Equal(t, "Example Domains", gjson.Get(recorder.Body.String(), "results.0.title").String())
			require.Len(t, charges.commands, 1)
			require.Len(t, logs.totals(), 1)
			charge, usage := charges.commands[0], logs.first()
			require.Equal(t, int64(101), charge.APIKeyID)
			require.Equal(t, int64(7), charge.UserID)
			require.Equal(t, wantAccount, charge.AccountID)
			quotaPlatform := scenario.platform
			if quotaPlatform == service.PlatformComposite {
				quotaPlatform = service.PlatformOpenAI
			}
			require.Equal(t, quotaPlatform, charge.PlatformQuotaPlatform)
			require.Equal(t, service.HashUsageRequestPayload([]byte(body)), charge.RequestPayloadHash)
			require.InDelta(t, 0.018, charge.BalanceCost, 1e-12)
			require.InDelta(t, 0.018, charge.APIKeyQuotaCost, 1e-12)
			require.InDelta(t, 0.018, charge.PlatformQuotaCost, 1e-12)
			require.Equal(t, charge.RequestID, usage.RequestID)
			require.NotNil(t, usage.GroupID)
			require.Equal(t, int64(163), *usage.GroupID)
			require.Equal(t, 0.75, usage.RateMultiplier)
			billingModel := "network-search"
			if scenario.platform == service.PlatformDeepseek {
				billingModel = "deepseek-search"
			}
			require.Equal(t, billingModel, usage.Model)
			require.Equal(t, "/v1/alpha/search", *usage.UpstreamEndpoint)
		})
	}
}
