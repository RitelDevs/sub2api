package config

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

type GatewayNetworkToolsConfig struct {
	Enabled         bool   `mapstructure:"enabled"`
	APIKeyIDs       string `mapstructure:"api_key_ids"`
	ChatEnabled     bool   `mapstructure:"chat_enabled"`
	PrimaryGroupID  int64  `mapstructure:"primary_group_id"`
	FallbackGroupID int64  `mapstructure:"fallback_group_id"`
	SearchModel     string `mapstructure:"search_model"`
}

func (tools GatewayNetworkToolsConfig) Validate() error {
	if !tools.Enabled {
		return nil
	}
	if tools.PrimaryGroupID <= 0 {
		return fmt.Errorf("gateway.network_tools.primary_group_id must be positive")
	}
	if tools.FallbackGroupID <= 0 || tools.FallbackGroupID == tools.PrimaryGroupID {
		return fmt.Errorf("gateway.network_tools.fallback_group_id must be positive and distinct from primary_group_id")
	}
	model := strings.TrimSpace(tools.SearchModel)
	if model == "" || strings.IndexFunc(model, unicode.IsSpace) >= 0 || strings.IndexFunc(model, unicode.IsControl) >= 0 {
		return fmt.Errorf("gateway.network_tools.search_model must be a non-empty model ID")
	}
	if tools.APIKeyIDs != "*" {
		for token := range strings.SplitSeq(tools.APIKeyIDs, ",") {
			id, err := strconv.ParseInt(token, 10, 64)
			if err != nil || id <= 0 || strconv.FormatInt(id, 10) != token {
				return fmt.Errorf("gateway.network_tools.api_key_ids must be a comma-separated list of positive numeric IDs or an explicit *")
			}
		}
	}
	return nil
}

func (tools GatewayNetworkToolsConfig) EnabledForKey(keyID int64) bool {
	if !tools.Enabled || keyID <= 0 {
		return false
	}
	if tools.APIKeyIDs == "*" {
		return true
	}
	want := strconv.FormatInt(keyID, 10)
	for id := range strings.SplitSeq(tools.APIKeyIDs, ",") {
		if id == want {
			return true
		}
	}
	return false
}

func (tools GatewayNetworkToolsConfig) ChatEnabledForKey(keyID int64) bool {
	return tools.ChatEnabled && tools.EnabledForKey(keyID)
}

func (gateway GatewayConfig) NetworkToolPools(platform string, keyID int64) ([]int64, string) {
	if tools := gateway.NetworkTools; tools.EnabledForKey(keyID) {
		if !domain.IsGroupPlatform(platform) || tools.Validate() != nil {
			return nil, ""
		}
		return []int64{tools.PrimaryGroupID, tools.FallbackGroupID}, strings.TrimSpace(tools.SearchModel)
	}
	legacy := gateway.DeepSeekTools
	if platform == domain.PlatformDeepseek && legacy.Enabled && legacy.SearchGroupID > 0 && strings.TrimSpace(legacy.SearchModel) != "" {
		return []int64{legacy.SearchGroupID}, strings.TrimSpace(legacy.SearchModel)
	}
	return nil, ""
}
