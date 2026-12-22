//go:build unit

package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type chatAlphaCache struct{ *issue985NativeCache }

func (cache *chatAlphaCache) DeductUserBalance(_ context.Context, _ int64, amount float64) error {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	cache.balance -= amount
	return nil
}

func chatAlphaFixture(t *testing.T, transport *deepseekTestTransport) (*OpenAIGatewayHandler, *compatStreamUsageBillingRepo, *chatAlphaCache) {
	t.Helper()
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Billing.InflightReservation = config.InflightReservationConfig{Enabled: true, TTLSeconds: 60}
	cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}
	groups := &groupMapRepo{groups: map[int64]*service.Group{}}
	repo := &networkToolAccountRepo{}
	for _, group := range []int64{25, 12} {
		groups.groups[group] = &service.Group{ID: group, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.05}
		account := newPinnedCodexAccount(group*10+1, service.StatusActive, true, false)
		account.GroupIDs = []int64{group}
		repo.accounts = append(repo.accounts, account)
	}
	channels := service.NewChannelService(&openAIWSUsageHandlerChannelRepoStub{}, groups, nil, nil, nil)
	cache := &chatAlphaCache{&issue985NativeCache{newHandlerInflightCache(5)}}
	billing := service.NewBillingCacheService(cache, &cachedBillingUserRepo{balance: 5}, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billing.Stop)
	charges := &compatStreamUsageBillingRepo{}
	limits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
	gateway := service.NewOpenAIGatewayService(repo, nil, &cachedBillingUsageRepo{}, charges, nil, nil, nil, &deepseekProxyFileCache{}, cfg, nil, nil,
		service.NewBillingService(cfg, nil), limits, billing, transport, &service.DeferredService{}, nil, nil, nil, channels, nil, nil, nil)
	handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
	handler.maxAccountSwitches = 3
	return handler, charges, cache
}

func TestNetworkChatAlphaIsolation(t *testing.T) {
	parent, writer := fileOwnerTestContext(http.MethodPost, "/v1/messages?model=parent", `{"messages":[{"role":"user","content":"not-for-search"}]}`, service.PlatformComposite, service.PlatformAnthropic, 7)
	key, _ := middleware.GetAPIKeyFromContext(parent)
	key.Group.RateMultiplier = 0.75
	price := 0.024
	key.Group.WebSearchPricePerCall = &price
	key.Quota = 1
	key.ConcurrencyLimit = 1
	parent.Request.Header.Set("X-Session-Id", "not-for-search")
	parent.Request.Header.Set("X-Codex-Turn-Metadata", "not-for-search")
	parent.Request.Header.Set("Authorization", "Bearer not-for-search")
	parent.Header("X-Parent", "stable")
	parent.Set(securityAuditCompletedContextKey, true)
	service.MarkResponseCommitted(parent)
	upstream := &deepseekTestTransport{}
	handler, charges, cache := chatAlphaFixture(t, upstream)
	ctx := context.WithValue(parent.Request.Context(), ctxkey.ClientRequestID, "parent-id")
	ctx = service.WithCompositeCandidatePlatforms(ctx, []string{service.PlatformAnthropic})
	mainReservation, err := handler.billingCacheService.ReserveInflight(ctx, key.User, key.Group, nil, 1)
	require.NoError(t, err)
	require.NotNil(t, mainReservation)
	defer mainReservation.HandlerDone()
	ctx = service.WithInflightReservation(ctx, mainReservation)
	parent.Request = parent.Request.WithContext(ctx)
	require.Nil(t, service.InflightReservationFromContext(service.WithoutInflightReservation(ctx)))
	upstream.respond = func(request *http.Request, accountID int64) (*http.Response, error) {
		require.Equal(t, int64(121), accountID)
		require.Empty(t, request.URL.RawQuery)
		require.Empty(t, request.Header.Get("X-Session-Id"))
		require.Empty(t, request.Header.Get("X-Codex-Turn-Metadata"))
		require.NotContains(t, request.Header.Get("Authorization"), "not-for-search")
		payload, err := io.ReadAll(request.Body)
		require.NoError(t, err)
		require.NotContains(t, string(payload), "not-for-search")
		require.Equal(t, "IANA", gjson.GetBytes(payload, "commands.search_query.0.q").String())
		require.Equal(t, 2, cache.count())
		require.NotSame(t, mainReservation, service.InflightReservationFromContext(request.Context()))
		return deepseekTestReply(http.StatusOK, strings.NewReader(`{"results":[{"title":"Found","url":"https://example.org","snippet":"IANA"}],"encrypted_output":"hidden"}`)), nil
	}
	for index, callID := range []string{"tool-1", "tool-2"} {
		data, err := handler.executeChatNetworkTool(ctx, parent, key, nil, 251, callID, "search", []byte(`{"query":"IANA"}`))
		require.NoError(t, err)
		require.Equal(t, "Found", gjson.GetBytes(data, "results.0.title").String())
		require.NotContains(t, string(data), "hidden")
		require.Len(t, charges.commands, index+1)
		charged := charges.commands[index]
		require.Equal(t, networkChildRequestID(ctx, callID), charged.RequestID)
		require.Equal(t, key.ID, charged.APIKeyID)
		require.Equal(t, service.PlatformAnthropic, charged.PlatformQuotaPlatform)
		require.Equal(t, int64(121), charged.AccountID)
		require.InDelta(t, 0.018, charged.BalanceCost, 1e-12)
		require.Equal(t, 1, cache.count())
	}
	require.NotEqual(t, charges.commands[0].RequestID, charges.commands[1].RequestID)
	require.Equal(t, charges.commands[0].RequestPayloadHash, charges.commands[1].RequestPayloadHash)
	require.Equal(t, []int64{121, 121}, upstream.accounts)
	require.Same(t, mainReservation, service.InflightReservationFromContext(parent.Request.Context()))
	require.Equal(t, "stable", writer.Header().Get("X-Parent"))
	require.Empty(t, writer.Header().Get("Content-Type"))
	require.Empty(t, writer.Body.String())
	require.True(t, service.IsResponseCommitted(parent))
	mainReservation.HandlerDone()
	require.Zero(t, cache.count())
}

func TestNetworkChatAlphaFailures(t *testing.T) {
	for _, scenario := range []string{"empty", "unknown", "quota", "expired", "invalid", "cancelled", "restricted", "chat_off", "not_enrolled"} {
		t.Run(scenario, func(t *testing.T) {
			parent, writer := fileOwnerTestContext(http.MethodPost, "/v1/messages", `{}`, service.PlatformAnthropic, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(parent)
			key.Group.RateMultiplier = 1
			ctx := parent.Request.Context()
			args := []byte(`{"query":"IANA"}`)
			switch scenario {
			case "expired":
				expired := time.Now().Add(-time.Minute)
				key.ExpiresAt = &expired
			case "quota":
				key.Quota = 0.001
			case "invalid":
				args = []byte(`{"query":" "}`)
			case "cancelled":
				var cancel context.CancelFunc
				ctx, cancel = context.WithCancel(ctx)
				cancel()
			case "restricted":
				ctx = service.WithAPIKeyGroupConstraint(ctx, &service.APIKey{AllowedAccountIDs: []int64{8000}})
			}
			upstream := &deepseekTestTransport{respond: func(_ *http.Request, _ int64) (*http.Response, error) {
				if scenario == "unknown" {
					return nil, errors.New("unknown outcome")
				}
				return deepseekTestReply(200, strings.NewReader(`{"results":[]}`)), nil
			}}
			handler, charges, cache := chatAlphaFixture(t, upstream)
			if scenario == "not_enrolled" {
				handler.cfg.Gateway.NetworkTools.APIKeyIDs = "9999"
			}
			if scenario == "chat_off" {
				handler.cfg.Gateway.NetworkTools.ChatEnabled = false
			}
			data, err := handler.executeChatNetworkTool(ctx, parent, key, nil, 991, "tool-1", "search", args)
			if scenario == "empty" {
				require.NoError(t, err)
				require.Equal(t, "[]", gjson.GetBytes(data, "results").Raw)
			} else {
				require.Error(t, err)
				require.Empty(t, data)
			}
			if scenario == "unknown" || scenario == "empty" {
				require.Equal(t, []int64{251}, upstream.accounts)
			} else {
				require.Empty(t, upstream.accounts)
			}
			if scenario == "unknown" {
				require.Equal(t, 1, cache.count())
			} else {
				require.Zero(t, cache.count())
			}
			require.Empty(t, charges.commands)
			require.Empty(t, writer.Body.String())
		})
	}
}
