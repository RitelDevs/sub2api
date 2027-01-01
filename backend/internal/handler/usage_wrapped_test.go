package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type wrappedUsageRepoStub struct {
	service.UsageLogRepository
	calls     int
	lastUID   int64
	lastYear  int
	lastStart time.Time
	lastEnd   time.Time
	lastTZ    string
	result    *usagestats.UserAnnualWrapped
}

func (s *wrappedUsageRepoStub) GetUserAnnualWrapped(
	_ context.Context,
	userID int64,
	year int,
	startTime, endTime time.Time,
	tz string,
) (*usagestats.UserAnnualWrapped, error) {
	s.calls++
	s.lastUID = userID
	s.lastYear = year
	s.lastStart = startTime
	s.lastEnd = endTime
	s.lastTZ = tz
	if s.result != nil {
		return s.result, nil
	}
	return &usagestats.UserAnnualWrapped{
		Scope:     "site_only",
		Year:      year,
		Timezone:  tz,
		Summary:   usagestats.UserAnnualWrappedSummary{TotalTokens: 123456, Requests: 10, ActiveDays: 3, PeakMonth: 12},
		Monthly:   make([]usagestats.UserAnnualWrappedMonth, 12),
		TopModels: []usagestats.UserAnnualWrappedModel{},
	}, nil
}

func newWrappedTestRouter(stub *wrappedUsageRepoStub, authed bool) *gin.Engine {
	gin.SetMode(gin.TestMode)
	svc := service.NewUsageService(stub, nil, nil, nil)
	h := NewUsageHandler(svc, nil, nil, nil, nil)
	r := gin.New()
	if authed {
		r.Use(func(c *gin.Context) {
			c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 42})
			c.Next()
		})
	}
	r.GET("/api/v1/usage/wrapped", h.Wrapped)
	return r
}

func TestUsageWrapped_ValidatesParamsAndCaches(t *testing.T) {
	stub := &wrappedUsageRepoStub{}
	r := newWrappedTestRouter(stub, true)

	// Explicit year and timezone
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2025&timezone=Asia/Shanghai", nil)
	r.ServeHTTP(w, req)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, 1, stub.calls)
	require.Equal(t, int64(42), stub.lastUID)
	require.Equal(t, 2025, stub.lastYear)
	require.Equal(t, "Asia/Shanghai", stub.lastTZ)
	require.Equal(t, "2024-12-31T16:00:00Z", stub.lastStart.Format(time.RFC3339))
	require.Equal(t, "2025-12-31T16:00:00Z", stub.lastEnd.Format(time.RFC3339))

	var body struct {
		Code int                          `json:"code"`
		Data usagestats.UserAnnualWrapped `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
	require.Equal(t, "site_only", body.Data.Scope)
	require.Equal(t, int64(123456), body.Data.Summary.TotalTokens)

	// Second call hits read cache
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2025&timezone=Asia/Shanghai", nil))
	require.Equal(t, http.StatusOK, w2.Code)
	require.Equal(t, 1, stub.calls)

	// nocache=1 bypasses cache
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2025&timezone=Asia/Shanghai&nocache=1", nil))
	require.Equal(t, http.StatusOK, w3.Code)
	require.Equal(t, 2, stub.calls)

	// Invalid timezone rejected
	w4 := httptest.NewRecorder()
	r.ServeHTTP(w4, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2025&timezone=Mars/Olympus", nil))
	require.Equal(t, http.StatusBadRequest, w4.Code)

	// Out-of-range year rejected
	w5 := httptest.NewRecorder()
	r.ServeHTTP(w5, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=1999", nil))
	require.Equal(t, http.StatusBadRequest, w5.Code)
}

func TestUsageWrapped_Unauthorized(t *testing.T) {
	stub := &wrappedUsageRepoStub{}
	r := newWrappedTestRouter(stub, false)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped", nil))
	require.Equal(t, http.StatusUnauthorized, w.Code)
	require.Zero(t, stub.calls)
}
