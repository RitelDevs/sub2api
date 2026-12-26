package admin

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func (s *stubAdminService) GetGroupStats(_ context.Context, id int64) (service.GroupStats, error) {
	s.advancedGroupOperationCalls++
	for _, group := range s.groups {
		if group.ID == id {
			return service.GroupStats{TotalAPIKeys: 4, ActiveAPIKeys: 2, TotalRequests: 13, TotalCost: 1.25}, nil
		}
	}
	return service.GroupStats{}, service.ErrGroupNotFound
}

func TestGroupHandlerStats(t *testing.T) {
	router, svc := setupAdminRouter()
	get := func(id string) *httptest.ResponseRecorder {
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/v1/admin/groups/"+id+"/stats", nil))
		return res
	}
	require.Equal(t, http.StatusBadRequest, get("invalid").Code)
	require.Zero(t, svc.advancedGroupOperationCalls)
	res := get("2")
	require.Equal(t, http.StatusOK, res.Code)
	require.JSONEq(t, `{"code":0,"message":"success","data":{"total_api_keys":4,"active_api_keys":2,"total_requests":13,"total_cost":1.25}}`, res.Body.String())
	res = get("99")
	require.Equal(t, http.StatusNotFound, res.Code)
	require.Contains(t, res.Body.String(), "GROUP_NOT_FOUND")
}
