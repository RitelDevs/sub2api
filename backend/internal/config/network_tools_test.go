package config

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/spf13/viper"
	"github.com/stretchr/testify/require"
)

func TestLoadNetworkToolsDisabledByDefault(t *testing.T) {
	resetViperWithJWTSecret(t)
	cfg, err := Load()
	require.NoError(t, err)
	require.Equal(t, GatewayNetworkToolsConfig{PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}, cfg.Gateway.NetworkTools)
	for _, platform := range append(domain.ConcretePlatformIDs(), domain.PlatformComposite) {
		pools, model := cfg.Gateway.NetworkToolPools(platform, 11)
		require.Empty(t, pools)
		require.Empty(t, model)
	}
}

func TestNetworkToolPoolsLegacyScope(t *testing.T) {
	gateway := GatewayConfig{DeepSeekTools: GatewayDeepSeekToolsConfig{Enabled: true, SearchGroupID: 77, SearchModel: "gpt-6-astra"}}
	for _, platform := range append(domain.ConcretePlatformIDs(), domain.PlatformComposite) {
		pools, model := gateway.NetworkToolPools(platform, 11)
		if platform == domain.PlatformDeepseek {
			require.Equal(t, []int64{77}, pools)
			require.Equal(t, "gpt-6-astra", model)
		} else {
			require.Empty(t, pools)
			require.Empty(t, model)
		}
	}
	gateway.NetworkTools.Enabled = true
	gateway.NetworkTools.APIKeyIDs = "11"
	pools, model := gateway.NetworkToolPools(domain.PlatformDeepseek, 11)
	require.Empty(t, pools)
	require.Empty(t, model)
}

func TestLoadNetworkToolsExplicitOverride(t *testing.T) {
	resetViperWithJWTSecret(t)
	t.Setenv("GATEWAY_NETWORK_TOOLS_ENABLED", "true")
	t.Setenv("GATEWAY_NETWORK_TOOLS_API_KEY_IDS", "*")
	t.Setenv("GATEWAY_NETWORK_TOOLS_PRIMARY_GROUP_ID", "38")
	t.Setenv("GATEWAY_NETWORK_TOOLS_FALLBACK_GROUP_ID", "24")
	t.Setenv("GATEWAY_NETWORK_TOOLS_SEARCH_MODEL", " gpt-6.2-astra ")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_ENABLED", "true")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_SEARCH_GROUP_ID", "77")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_SEARCH_MODEL", "gpt-6-astra")
	cfg, err := Load()
	require.NoError(t, err)
	for _, platform := range append(domain.ConcretePlatformIDs(), domain.PlatformComposite) {
		pools, model := cfg.Gateway.NetworkToolPools(platform, 11)
		require.Equal(t, []int64{38, 24}, pools)
		require.Equal(t, "gpt-6.2-astra", model)
	}
	for _, platform := range []string{"", "unknown"} {
		pools, model := cfg.Gateway.NetworkToolPools(platform, 11)
		require.Empty(t, pools)
		require.Empty(t, model)
	}
}

func TestNetworkToolsCanary(t *testing.T) {
	resetViperWithJWTSecret(t)
	t.Setenv("GATEWAY_NETWORK_TOOLS_ENABLED", "true")
	t.Setenv("GATEWAY_NETWORK_TOOLS_API_KEY_IDS", "11,108")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_ENABLED", "true")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_SEARCH_GROUP_ID", "12")
	t.Setenv("GATEWAY_DEEPSEEK_TOOLS_SEARCH_MODEL", "gpt-6.1-terra")
	cfg, err := Load()
	require.NoError(t, err)
	for _, id := range []int64{11, 108} {
		require.True(t, cfg.Gateway.NetworkTools.EnabledForKey(id))
		require.False(t, cfg.Gateway.NetworkTools.ChatEnabledForKey(id))
		pools, model := cfg.Gateway.NetworkToolPools(domain.PlatformDeepseek, id)
		require.Equal(t, []int64{25, 12}, pools)
		require.Equal(t, "gpt-6.3-astra", model)
	}
	t.Setenv("GATEWAY_NETWORK_TOOLS_CHAT_ENABLED", "true")
	cfg, err = Load()
	require.NoError(t, err)
	require.True(t, cfg.Gateway.NetworkTools.ChatEnabledForKey(11))
	for _, id := range []int64{-1, 0, 1, 10, 18, 111, 1080} {
		require.False(t, cfg.Gateway.NetworkTools.EnabledForKey(id))
		require.False(t, cfg.Gateway.NetworkTools.ChatEnabledForKey(id))
		pools, model := cfg.Gateway.NetworkToolPools(domain.PlatformDeepseek, id)
		require.Equal(t, []int64{12}, pools)
		require.Equal(t, "gpt-6.1-terra", model)
		pools, _ = cfg.Gateway.NetworkToolPools(domain.PlatformGemini, id)
		require.Empty(t, pools)
	}
	cfg.Gateway.NetworkTools.Enabled = false
	require.False(t, cfg.Gateway.NetworkTools.ChatEnabledForKey(11))
}

func TestLoadNetworkToolsRejectsInvalidConfiguration(t *testing.T) {
	for _, test := range []struct {
		field string
		value any
	}{
		{"primary_group_id", 0}, {"primary_group_id", 25.3},
		{"fallback_group_id", -1}, {"fallback_group_id", 25},
		{"api_key_ids", ""}, {"api_key_ids", "0"}, {"api_key_ids", "-3"}, {"api_key_ids", "01"}, {"api_key_ids", "1,,2"}, {"api_key_ids", "*,3"}, {"api_key_ids", "9223372036854775808"}, {"api_key_ids", 1.1},
		{"search_model", "  "}, {"search_model", "gpt-6\nastra"}, {"search_model", 42},
	} {
		t.Run(test.field, func(t *testing.T) {
			resetViperWithJWTSecret(t)
			t.Setenv("GATEWAY_NETWORK_TOOLS_ENABLED", "true")
			if test.field != "api_key_ids" {
				t.Setenv("GATEWAY_NETWORK_TOOLS_API_KEY_IDS", "11")
			}
			viper.Set("gateway.network_tools."+test.field, test.value)
			_, err := Load()
			require.ErrorContains(t, err, "gateway.network_tools."+test.field)
		})
	}
	t.Run("simple", func(t *testing.T) {
		t.Setenv("GATEWAY_NETWORK_TOOLS_API_KEY_IDS", "11")
		resetViperWithJWTSecret(t)
		t.Setenv("GATEWAY_NETWORK_TOOLS_ENABLED", "true")
		t.Setenv("RUN_MODE", "simple")
		_, err := Load()
		require.ErrorContains(t, err, "gateway.network_tools")
	})
}
