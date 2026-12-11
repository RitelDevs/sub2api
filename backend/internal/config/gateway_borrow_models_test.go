package config

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestGatewayBorrowAutomaticScopesAndLegacyDefaults(t *testing.T) {
	legacy := CodexGatewayPinConfig{Enabled: true, SourceAccountIDs: []int64{1}, TargetAccountIDs: []int64{2}}
	require.NoError(t, legacy.Validate())
	require.True(t, legacy.TargetRequiresModel(2, "gpt-6-astra"))
	require.False(t, legacy.TargetRequiresModel(2, "gpt-6.1-sol"))
	auto := AstraRoutingSettings{AutoQuality: true, CookiePool: CodexGatewayPinConfig{Enabled: true, Models: []string{"gpt-6-astra", "gpt-6.1-sol"}, TargetAccountIDs: []int64{2}, TargetModels: map[string][]string{"2": {"gpt-6.1-sol"}}}, SchedulingGroupIDs: []int64{10}, WSSession: CodexWSAnchorConfig{AccountIDs: []int64{2}}}
	resolved, err := ResolveAstraDependencies(auto)
	require.NoError(t, err)
	require.Empty(t, resolved.CookiePool.TargetAccountIDs, "retired cross-account cookie pool settings are cleared")
	auto.SchedulingGroupIDs[0] = 99
	auto.WSSession.AccountIDs[0] = 99
	require.Equal(t, []int64{10}, resolved.SchedulingGroupIDs, "detached configuration cannot inherit caller slice mutations")
	require.Equal(t, []int64{2}, resolved.WSSession.AccountIDs, "detached configuration cannot inherit caller slice mutations")
	legacy.Models = []string{"gpt-6-luna"}
	require.Error(t, legacy.Validate())
	legacy.Models = []string{"gpt-6-astra", "gpt-6.1-sol"}
	legacy.SourceAccountIDs = []int64{2}
	require.Error(t, legacy.Validate(), "empty-source compatibility must not allow overlapping donor/target IDs")
}
