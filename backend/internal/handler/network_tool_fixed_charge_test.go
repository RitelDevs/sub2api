//go:build unit

package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestNetworkToolFixedChargeLimits(t *testing.T) {
	for _, scenario := range []string{"balance", "key", "key_without_inflight", "subscription", "pending_key", "pending_subscription"} {
		t.Run(scenario, func(t *testing.T) {
			upstream := &deepseekTestTransport{}
			handler, charges, _ := chatAlphaFixture(t, upstream)
			handler.cfg.Gateway.NetworkTools.APIKeyIDs = "101"
			handler.cfg.Gateway.NetworkTools.ChatEnabled = false
			handler.cfg.Billing.InflightReservation.Enabled = scenario != "key_without_inflight"
			cache := &cachedBillingReservationCache{balance: 5}
			handler.billingCacheService = service.NewBillingCacheService(cache, nil, nil, nil, nil, nil, handler.cfg, nil)
			t.Cleanup(handler.billingCacheService.Stop)
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{"query":"IANA"}`, service.PlatformAnthropic, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group.RateMultiplier = 1
			key.Quota = 1
			var pending string
			switch scenario {
			case "balance":
				cache.balance = 0.001
			case "key", "key_without_inflight":
				key.QuotaUsed = 0.999
			case "pending_key":
				pending = "apikey:101"
			case "subscription", "pending_subscription":
				limit := 1.0
				key.Group.SubscriptionType = service.SubscriptionTypeSubscription
				key.Group.DailyLimitUSD = &limit
				cache.sub = &service.SubscriptionCacheData{Status: service.SubscriptionStatusActive, ExpiresAt: time.Now().Add(time.Hour)}
				request.Set(string(middleware.ContextKeySubscription), &service.UserSubscription{
					ID: 13, UserID: key.UserID, GroupID: key.Group.ID, Status: cache.sub.Status, ExpiresAt: cache.sub.ExpiresAt,
				})
				if scenario == "subscription" {
					cache.sub.DailyUsage = 0.999
				} else {
					pending = "sub:13"
				}
			}
			if pending != "" {
				_, err := cache.ReserveInflightScope(context.Background(), pending, "other", 0.999, time.Minute)
				require.NoError(t, err)
			}
			handler.NetworkTool(request, "search")
			require.Equal(t, http.StatusForbidden, recorder.Code, recorder.Body.String())
			require.Empty(t, upstream.accounts)
			require.Empty(t, charges.commands)
			for scope, holds := range cache.reserved {
				if scope == pending {
					require.Equal(t, map[string]float64{"other": 0.999}, holds)
				} else {
					require.Empty(t, holds)
				}
			}
		})
	}
}

func TestNetworkToolFixedChargeOutcomes(t *testing.T) {
	const success = `{"results":[{"title":"Found","url":"https://example.org","snippet":"IANA"}]}`
	for _, scenario := range []struct {
		name    string
		status  int
		body    string
		held    int
		charged bool
	}{
		{"success", 200, success, 0, true},
		{"empty", 200, `{"results":[]}`, 0, false},
		{"rejected", 400, `{"error":{"param":"query","message":"Bad request"}}`, 0, false},
		{"transport_unknown", 0, "", 1, false},
		{"timeout", 408, `{"error":{"message":"timeout"}}`, 1, false},
		{"upstream_unknown", 503, `{"error":{"message":"unavailable"}}`, 1, false},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			upstream := &deepseekTestTransport{respond: func(request *http.Request, _ int64) (*http.Response, error) {
				reservation := service.InflightReservationFromContext(request.Context())
				require.InDelta(t, 0.018, reservation.Amount(), 1e-12)
				if scenario.status == 0 {
					return nil, errors.New("unknown after send")
				}
				return deepseekTestReply(scenario.status, strings.NewReader(scenario.body)), nil
			}}
			handler, charges, cache := chatAlphaFixture(t, upstream)
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{"query":"IANA"}`, service.PlatformGemini, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			price := 0.024
			key.Group.WebSearchPricePerCall = &price
			key.Group.RateMultiplier = 0.75
			key.Quota = 0.018
			handler.NetworkTool(request, "search")
			require.Equal(t, []int64{251}, upstream.accounts)
			require.Equal(t, scenario.held, cache.count())
			if scenario.status == 200 {
				require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			} else {
				require.GreaterOrEqual(t, recorder.Code, http.StatusBadRequest)
			}
			if scenario.charged {
				require.Len(t, charges.commands, 1)
				require.InDelta(t, 0.018, charges.commands[0].APIKeyQuotaCost, 1e-12)
			} else {
				require.Empty(t, charges.commands)
			}
		})
	}
}

func TestNetworkToolFixedChargePreservesLegacyAdmission(t *testing.T) {
	for _, scenario := range []string{"native_alpha", "legacy_deepseek", "free_shared"} {
		t.Run(scenario, func(t *testing.T) {
			handler, _, cache := chatAlphaFixture(t, &deepseekTestTransport{})
			request, _ := fileOwnerTestContext(http.MethodPost, "/v1/tools/search", `{}`, service.PlatformDeepseek, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group.RateMultiplier = 1
			key.Quota = 0.001
			bridge := &networkToolBridge{platform: service.PlatformDeepseek}
			switch scenario {
			case "native_alpha":
				key.Group.Platform = service.PlatformOpenAI
				bridge = nil
			case "legacy_deepseek":
				handler.cfg.Gateway.NetworkTools.APIKeyIDs = "102"
				handler.cfg.Gateway.DeepSeekTools.Enabled = true
			case "free_shared":
				key.Group.WebSearchPricePerCall = new(float64)
			}
			done, err := handler.reserveAlphaSearchCharge(request, key, nil, bridge, handler.cfg.Gateway.NetworkTools.SearchModel, nil)
			require.NoError(t, err)
			if scenario == "free_shared" {
				require.Zero(t, cache.count())
			}
			done()
			require.Zero(t, cache.count())
		})
	}
}
