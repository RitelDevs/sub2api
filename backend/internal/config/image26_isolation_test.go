package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestImage26IsolationConfig(t *testing.T) {
	resetViperWithJWTSecret(t)
	cfg, err := Load()
	require.NoError(t, err)
	require.False(t, cfg.Gateway.Image26IsolationEnabled)
	t.Setenv("GATEWAY_IMAGE26_ISOLATION_ENABLED", "true")
	cfg, err = Load()
	require.NoError(t, err)
	require.True(t, cfg.Gateway.Image26IsolationEnabled)
	require.False(t, cfg.Gateway.NetworkTools.Enabled)
	cfg.RunMode = RunModeSimple
	require.ErrorContains(t, cfg.Validate(), "gateway.image26_isolation_enabled")
}
