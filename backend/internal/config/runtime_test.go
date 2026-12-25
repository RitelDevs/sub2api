package config

import (
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestRuntimeRolesPreserveDefaultsAndRejectTypos(t *testing.T) {
	require.True(t, (*Config)(nil).RunsBackgroundJobs())
	for _, tc := range []struct {
		role                       string
		routes, jobs, validateOnly bool
	}{
		{"", true, true, false},
		{RuntimeRoleFull, true, true, false},
		{RuntimeRoleGateway, false, false, false},
		{RuntimeRoleServing, true, false, true},
	} {
		cfg := &Config{Runtime: RuntimeConfig{Role: tc.role}}
		require.NoError(t, cfg.validateRuntime())
		require.Equal(t, tc.routes, cfg.ServesFullRoutes(), tc.role)
		require.Equal(t, tc.jobs, cfg.RunsBackgroundJobs(), tc.role)
		require.Equal(t, tc.validateOnly, cfg.ValidateOnlyStartup(), tc.role)
	}
	cfg := &Config{Runtime: RuntimeConfig{Role: "gateawy"}}
	require.ErrorContains(t, cfg.validateRuntime(), "runtime.role")
}

func TestServingRolePreventsAutoSetupBeforeBootstrap(t *testing.T) {
	resetViperWithJWTSecret(t)
	t.Setenv("RUNTIME_ROLE", RuntimeRoleServing)
	t.Setenv("DATABASE_MIGRATION_MODE", DatabaseMigrationModeApply)
	for _, load := range []func() (*Config, error){LoadForMigrations, LoadForBootstrap} {
		cfg, err := load()
		require.NoError(t, err)
		require.Equal(t, RuntimeRoleServing, cfg.Runtime.Role)
		require.True(t, cfg.ValidateOnlyStartup())
	}
}

func TestRuntimeDrainBudgets(t *testing.T) {
	require.Equal(t, 5*time.Second, (ServerConfig{}).ShutdownTimeout())
	cfg := &Config{Server: ServerConfig{GracefulShutdownTimeout: 240, ShutdownDrainDelay: 10}}
	require.NoError(t, cfg.validateRuntime())
	require.Equal(t, 240*time.Second, cfg.Server.ShutdownTimeout())
	for _, value := range []int{-1, 3601} {
		cfg.Server.GracefulShutdownTimeout = value
		require.Error(t, cfg.validateRuntime())
	}
	cfg.Server.GracefulShutdownTimeout = 240
	for _, value := range []int{-1, 301} {
		cfg.Server.ShutdownDrainDelay = value
		require.Error(t, cfg.validateRuntime())
	}
}

func TestRuntimeRoleAndDrainEnvironmentOverrides(t *testing.T) {
	resetViperWithJWTSecret(t)
	t.Setenv("RUNTIME_ROLE", "gateway")
	t.Setenv("SERVER_GRACEFUL_SHUTDOWN_TIMEOUT", "240")
	t.Setenv("SERVER_SHUTDOWN_DRAIN_DELAY", "10")
	cfg, err := Load()
	require.NoError(t, err)
	require.Equal(t, RuntimeRoleGateway, cfg.Runtime.Role)
	require.False(t, cfg.RunsBackgroundJobs())
	require.Equal(t, 240*time.Second, cfg.Server.ShutdownTimeout())
	require.Equal(t, 10, cfg.Server.ShutdownDrainDelay)
}
