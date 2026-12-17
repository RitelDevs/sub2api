//go:build unit

package admin

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidateOpsAlertRulePayloadWave1PoolMetrics(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name      string
		metric    string
		operator  string
		threshold float64
		wantErr   bool
	}{
		{"oauth_floor_valid", "oauth_available_accounts", "<", 3, false},
		{"apikey_floor_valid", "apikey_available_accounts", "<", 2, false},
		{"apikey_balance_exhausted_valid", "apikey_balance_exhausted_count", ">=", 1, false},
		{"negative_threshold_rejected", "oauth_available_accounts", "<", -1, true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			body, err := json.Marshal(map[string]any{
				"name":        tc.name,
				"metric_type": tc.metric,
				"operator":    tc.operator,
				"threshold":   tc.threshold,
			})
			require.NoError(t, err)
			var raw map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(body, &raw))

			got, err := validateOpsAlertRulePayload(raw)
			if tc.wantErr {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.metric, got.MetricType)
			require.Equal(t, tc.operator, got.Operator)
			require.Equal(t, tc.threshold, got.Threshold)
		})
	}
}
