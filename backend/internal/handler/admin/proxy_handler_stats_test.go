package admin

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func (s *stubAdminService) GetProxyStats(_ context.Context, id int64) (service.ProxyStats, error) {
	for _, p := range s.proxies {
		if p.ID == id {
			return service.ProxyStats{
				TotalAccounts: 3, ActiveAccounts: 2, SuccessRate: 50, RequestStatsStatus: "observed",
				ProxyOperationStats: service.ProxyOperationStats{
					TotalRequests: 2, SuccessfulRequests: 1, SuccessRateSamples: 2,
					AverageLatency: 0, AverageLatencySamples: 2,
				},
			}, nil
		}
	}
	return service.ProxyStats{}, service.ErrProxyNotFound
}

func TestProxyHandlerStats(t *testing.T) {
	router, _ := setupAdminRouter()
	get := func(id string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/admin/proxies/"+id+"/stats", nil))
		return w
	}
	require.Equal(t, http.StatusBadRequest, get("invalid").Code)
	missing := get("99")
	require.Equal(t, http.StatusNotFound, missing.Code)
	require.Contains(t, missing.Body.String(), "PROXY_NOT_FOUND")
	w := get("4")
	require.Equal(t, http.StatusOK, w.Code)
	var body struct{ Data map[string]any }
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
	require.Subset(t, body.Data, map[string]any{
		"total_accounts": 3.0, "active_accounts": 2.0, "total_requests": 2.0,
		"success_rate": 50.0, "average_latency": 0.0, "request_stats_status": "observed",
		"success_rate_samples": 2.0, "average_latency_samples": 2.0,
	})
}
