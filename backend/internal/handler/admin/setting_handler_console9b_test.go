package admin

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// The feature partition sends the switch only; URL/key drafts belong to gateway.
func TestConsole9bPrismPartialEnableUsesStoredCredentials(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{
		service.SettingKeyPrismBrowserEnabled:     "false",
		service.SettingKeyPrismBrowserBaseURL:     "http://saved-adapter:8319/v1",
		service.SettingKeyPrismBrowserAPIKey:      strings.Repeat("k", 32),
		service.SettingKeySiteName:                "Preserved site",
		service.SettingKeySMTPHost:                "smtp.example.test",
		service.SettingKeySMTPPassword:            "stored-smtp-secret",
		service.SettingKeyGoogleOAuthClientSecret: "stored-google-secret",
	})
	before := make(map[string]string, len(repo.values))
	for k, v := range repo.values {
		before[k] = v
	}
	rec := doUpdateSettings(t, h, map[string]any{"prism_browser_enabled": true}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "true", repo.values[service.SettingKeyPrismBrowserEnabled])
	for k, v := range before {
		if k != service.SettingKeyPrismBrowserEnabled {
			require.Equal(t, v, repo.values[k], k)
		}
	}
	require.NotContains(t, rec.Body.String(), strings.Repeat("k", 32))
	require.NotContains(t, rec.Body.String(), "stored-smtp-secret")
	require.NotContains(t, rec.Body.String(), "stored-google-secret")
	// Any later save of the feature partition also includes the still-enabled switch.
	rec = doUpdateSettings(t, h, map[string]any{"prism_browser_enabled": true, "excel_bps_enabled": false}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "http://saved-adapter:8319/v1", repo.values[service.SettingKeyPrismBrowserBaseURL])
}

func TestConsole9bPrismPartialEnableStillValidatesExplicitURLAndKey(t *testing.T) {
	for _, tc := range []struct {
		name    string
		payload map[string]any
		key     string
		status  int
	}{
		{"explicit empty URL", map[string]any{"prism_browser_enabled": true, "prism_browser_base_url": ""}, strings.Repeat("k", 32), http.StatusBadRequest},
		{"explicit short key", map[string]any{"prism_browser_enabled": true, "prism_browser_api_key": "short"}, strings.Repeat("k", 32), http.StatusBadRequest},
		{"missing stored key", map[string]any{"prism_browser_enabled": true}, "", http.StatusBadRequest},
		{"gateway replaces URL and key", map[string]any{"prism_browser_enabled": true, "prism_browser_base_url": "http://new-adapter:8319/v1", "prism_browser_api_key": strings.Repeat("n", 32)}, strings.Repeat("k", 32), http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, repo := newStepUpSwitchTestHandler(t, map[string]string{
				service.SettingKeyPrismBrowserEnabled: "false",
				service.SettingKeyPrismBrowserBaseURL: "http://saved-adapter:8319/v1",
				service.SettingKeyPrismBrowserAPIKey:  tc.key,
			})
			rec := doUpdateSettings(t, h, tc.payload, nil)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			if tc.status != http.StatusOK {
				require.Equal(t, "false", repo.values[service.SettingKeyPrismBrowserEnabled])
				require.Equal(t, tc.key, repo.values[service.SettingKeyPrismBrowserAPIKey])
			} else {
				require.Equal(t, "http://new-adapter:8319/v1", repo.values[service.SettingKeyPrismBrowserBaseURL])
				require.Equal(t, strings.Repeat("n", 32), repo.values[service.SettingKeyPrismBrowserAPIKey])
			}
		})
	}
}

func TestConsole9bPartialEmailSavePreservesOtherPartitionsAndSecret(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{
		service.SettingKeySiteName:                "Unchanged site",
		service.SettingKeySMTPPassword:            "stored-smtp-secret",
		service.SettingKeyGoogleOAuthClientSecret: "stored-google-secret",
		service.SettingKeyPrismBrowserAPIKey:      strings.Repeat("k", 32),
	})
	rec := doUpdateSettings(t, h, map[string]any{"smtp_host": "smtp.new.test", "smtp_password": "", "smtp_from_email": "sender@example.test"}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "smtp.new.test", repo.values[service.SettingKeySMTPHost])
	require.Equal(t, "sender@example.test", repo.values[service.SettingKeySMTPFrom])
	require.Equal(t, "stored-smtp-secret", repo.values[service.SettingKeySMTPPassword])
	require.Equal(t, "stored-google-secret", repo.values[service.SettingKeyGoogleOAuthClientSecret])
	require.Equal(t, "Unchanged site", repo.values[service.SettingKeySiteName])
	rec = doUpdateSettings(t, h, map[string]any{"smtp_password": "replacement-smtp-secret"}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "replacement-smtp-secret", repo.values[service.SettingKeySMTPPassword])
	require.NotContains(t, rec.Body.String(), "replacement-smtp-secret")
	require.Equal(t, "stored-google-secret", repo.values[service.SettingKeyGoogleOAuthClientSecret])
}

func TestConsole9bFeatureAndPaymentPartitionsKeepOmittedConfig(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{
		service.SettingPaymentEnabled:                         "true",
		service.SettingMinRechargeAmount:                      "12.50",
		service.SettingProductNamePrefix:                      "Saved prefix",
		service.SettingRechargeFeeRate:                        "6.00",
		service.SettingKeySMTPPassword:                        "stored-smtp-secret",
		service.SettingKeyAuthSourceDefaultEmailBalance:       "12.50000000",
		service.SettingKeyAuthSourceDefaultEmailConcurrency:   "7",
		service.SettingKeyAuthSourceDefaultEmailSubscriptions: `[{"group_id":11,"validity_days":30}]`,
	})
	h.paymentConfigService = service.NewPaymentConfigService(nil, repo, nil)
	before := make(map[string]string, len(repo.values))
	for k, v := range repo.values {
		before[k] = v
	}
	rec := doUpdateSettings(t, h, map[string]any{"payment_enabled": false}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "false", repo.values[service.SettingPaymentEnabled])
	for k, v := range before {
		if k != service.SettingPaymentEnabled {
			require.Equal(t, v, repo.values[k], k)
		}
	}
	rec = doUpdateSettings(t, h, map[string]any{"payment_help_text": "New help"}, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "New help", repo.values[service.SettingHelpText])
	require.Equal(t, "false", repo.values[service.SettingPaymentEnabled])
	require.Equal(t, "12.50", repo.values[service.SettingMinRechargeAmount])
	require.Equal(t, "Saved prefix", repo.values[service.SettingProductNamePrefix])
	require.Equal(t, "6.00", repo.values[service.SettingRechargeFeeRate])
	require.Equal(t, "12.50000000", repo.values[service.SettingKeyAuthSourceDefaultEmailBalance])
	require.Equal(t, "stored-smtp-secret", repo.values[service.SettingKeySMTPPassword])
}

func doGetSettings(h *SettingHandler) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/admin/settings", nil)
	h.GetSettings(c)
	return rec
}

func TestSettingsBalanceRetailRoundTrip(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{
		service.SettingMerchantTestUserIDs: "[41]",
		service.SettingRechargeFeeRate:     "3.00",
	})
	h.paymentConfigService = service.NewPaymentConfigService(nil, repo, nil)
	want := map[string]any{
		"balance_retail_pricing_enabled":   true,
		"balance_retail_cost_rate":         3.25,
		"balance_retail_fixed_cost_gbp":    0.45,
		"balance_retail_quote_ttl_seconds": 600.0,
		"balance_retail_fx_source":         "ecb",
		"balance_retail_fx_usd_per_gbp":    1.34,
		"balance_retail_fx_cny_per_gbp":    9.6,
		"balance_retail_fx_asof":           "2026-09-30T00:00:00Z",
		"balance_retail_fx_max_age_hours":  72.0,
	}
	check := func(rec *httptest.ResponseRecorder) {
		t.Helper()
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct{ Data map[string]any }
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		for key, value := range want {
			require.Equal(t, value, body.Data[key], key)
		}
		require.NotContains(t, body.Data, "merchant_test_user_ids")
		require.NotContains(t, body.Data, "merchant_test_access")
	}
	check(doUpdateSettings(t, h, want, nil))
	check(doGetSettings(h))

	want["balance_retail_pricing_enabled"] = false
	want["balance_retail_fixed_cost_gbp"] = 0.0
	check(doUpdateSettings(t, h, map[string]any{
		"balance_retail_pricing_enabled": false, "balance_retail_fixed_cost_gbp": 0,
		"merchant_test_user_ids": []int{99}, "recharge_fee_rate": 7,
	}, nil))
	check(doUpdateSettings(t, h, map[string]any{"payment_help_text": "unrelated"}, nil))
	check(doGetSettings(h))
	require.Equal(t, "false", repo.values[service.SettingBalanceRetailPricingEnabled])
	require.Equal(t, "0", repo.values[service.SettingBalanceRetailFixedCostGBP])
	require.Equal(t, "[41]", repo.values[service.SettingMerchantTestUserIDs])
	require.Equal(t, "3.00", repo.values[service.SettingRechargeFeeRate])
}

func TestSettingsBalanceRetailInvalidPatchPreventsPartialWrite(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{service.SettingKeySiteName: "Original"})
	h.paymentConfigService = service.NewPaymentConfigService(nil, repo, nil)
	rec := doUpdateSettings(t, h, map[string]any{
		"site_name": "Changed", "payment_help_text": "Changed", "balance_retail_fx_usd_per_gbp": 0,
	}, nil)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "INVALID_RETAIL_PRICING_CONFIG")
	require.Equal(t, "Original", repo.values[service.SettingKeySiteName])
	require.Empty(t, repo.lastUpdates)
}

type paymentReadFailure struct{ *settingHandlerRepoStub }

func (paymentReadFailure) GetMultiple(context.Context, []string) (map[string]string, error) {
	return nil, errors.New("payment settings unavailable")
}

func TestSettingsBalanceRetailReadFailureNeverReturnsDefaults(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{service.SettingBalanceRetailPricingEnabled: "true"})
	h.paymentConfigService = service.NewPaymentConfigService(nil, paymentReadFailure{repo}, nil)
	t.Run("GET", func(t *testing.T) {
		require.Equal(t, http.StatusInternalServerError, doGetSettings(h).Code)
	})
	t.Run("PUT readback", func(t *testing.T) {
		rec := doUpdateSettings(t, h, map[string]any{"balance_retail_cost_rate": 0}, nil)
		require.Equal(t, http.StatusInternalServerError, rec.Code)
	})
}

func TestSettingsBalanceRetailWithoutPaymentService(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{})
	rec := doGetSettings(h)
	require.Equal(t, http.StatusOK, rec.Code)
	require.NotContains(t, rec.Body.String(), `"balance_retail_`)
	rec = doUpdateSettings(t, h, map[string]any{"balance_retail_pricing_enabled": false, "site_name": "Changed"}, nil)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Empty(t, repo.lastUpdates)
}
