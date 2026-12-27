//go:build unit

package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestResponsesRetrySettings(t *testing.T) {
	for _, tc := range []struct {
		name, id, window string
		allowed          bool
	}{
		{"default", "", "", true}, {"enabled", "99", "1800", true}, {"id_only", "99", "0", false}, {"window_only", "0", "900", false}, {"negative", "-1", "60", false}, {"excess", "1", "86401", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resetViperWithJWTSecret(t)
			t.Setenv("GATEWAY_RESPONSES_RETRY_API_KEY_ID", tc.id)
			t.Setenv("GATEWAY_RESPONSES_RETRY_WINDOW_SECONDS", tc.window)
			cfg, e := Load()
			if !tc.allowed {
				require.ErrorContains(t, e, "gateway.responses_retry")
				return
			}
			require.NoError(t, e)
			if tc.id == "" {
				require.Zero(t, cfg.Gateway.ResponsesRetryAPIKeyID)
				require.Zero(t, cfg.Gateway.ResponsesRetryWindowSeconds)
			} else {
				require.Equal(t, int64(99), cfg.Gateway.ResponsesRetryAPIKeyID)
				require.Equal(t, 1800, cfg.Gateway.ResponsesRetryWindowSeconds)
			}
		})
	}
}
