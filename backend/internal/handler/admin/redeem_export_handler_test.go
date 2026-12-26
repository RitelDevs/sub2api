package admin

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type redeemExportStub struct {
	service.RedeemCodeRepository
	filter service.RedeemCodeFilter
	calls  int
	walk   func(func(service.RedeemCode, string) error) error
}

func (s *redeemExportStub) WalkRedeemCodes(_ context.Context, f service.RedeemCodeFilter, _ time.Time, visit func(service.RedeemCode, string) error) error {
	s.filter = f
	s.calls++
	if s.walk != nil {
		return s.walk(visit)
	}
	return nil
}

func setupRedeemExportRouter() (*gin.Engine, *redeemExportStub) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	repo := &redeemExportStub{}
	h := NewRedeemHandler(nil, service.NewRedeemService(repo, nil, nil, nil, nil, nil, nil, nil))
	router.GET("/api/v1/admin/redeem-codes/export", h.Export)
	return router, repo
}

func TestRedeemExportPassesSearchAndSort(t *testing.T) {
	router, repo := setupRedeemExportRouter()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/redeem-codes/export?type=balance&status=unused&search=%20ABC%20&sort_by=value&sort_order=asc", nil)
	router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, 1, repo.calls)
	require.Equal(t, service.RedeemCodeFilter{CodeType: "balance", Status: "unused", Search: "ABC", SortBy: "value", SortOrder: "asc"}, repo.filter)
}

func TestRedeemExportSortDefaults(t *testing.T) {
	router, repo := setupRedeemExportRouter()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/redeem-codes/export", nil)
	router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, 1, repo.calls)
	require.Equal(t, service.RedeemCodeFilter{SortBy: "id", SortOrder: "desc"}, repo.filter)
	require.Equal(t, 1, strings.Count(rec.Body.String(), "\n"), "empty export should contain only the header")
}

func TestRedeemExportFailureAndCancellation(t *testing.T) {
	for _, scenario := range []string{"before first write", "cancelled", "after first write", "reader panic"} {
		t.Run(scenario, func(t *testing.T) {
			router, repo := setupRedeemExportRouter()
			rec := httptest.NewRecorder()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/api/v1/admin/redeem-codes/export", nil)
			repo.walk = func(visit func(service.RedeemCode, string) error) error {
				if scenario == "cancelled" {
					cancel()
					err := visit(service.RedeemCode{}, "")
					require.ErrorIs(t, err, context.Canceled)
					return err
				}
				if scenario == "after first write" || scenario == "reader panic" {
					for i := 0; i < 256; i++ {
						require.NoError(t, visit(service.RedeemCode{ID: int64(i + 1)}, ""))
					}
				}
				if scenario == "reader panic" {
					panic("synthetic reader panic")
				}
				return errors.New("private database detail")
			}
			if scenario == "after first write" || scenario == "reader panic" {
				require.PanicsWithValue(t, http.ErrAbortHandler, func() { router.ServeHTTP(rec, req) })
				require.Positive(t, rec.Body.Len())
				require.False(t, strings.Contains(rec.Body.String(), "Failed to export"))
				return
			}
			router.ServeHTTP(rec, req)
			require.Equal(t, http.StatusInternalServerError, rec.Code)
			require.Empty(t, rec.Header().Get("Content-Disposition"))
			require.Contains(t, rec.Header().Get("Content-Type"), "application/json")
			require.False(t, strings.Contains(rec.Body.String(), "private database detail"))
		})
	}
}
