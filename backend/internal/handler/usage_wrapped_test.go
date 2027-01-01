package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"testing/synctest"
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

func newWrappedTestRouter(stub service.UsageLogRepository, authed bool) *gin.Engine {
	gin.SetMode(gin.TestMode)
	svc := service.NewUsageService(stub, nil, nil, nil)
	h := NewUsageHandler(svc, nil, nil, nil, nil)
	r := gin.New()
	if authed {
		r.Use(func(c *gin.Context) {
			c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 42})
			c.Set(middleware2.ContextKeyJWTMainSiteUserID, int64(42))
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

func TestUsageWrapped_UnavailableIsNotAnEmptyYear(t *testing.T) {
	r := newWrappedTestRouter(struct{ service.UsageLogRepository }{}, true)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2024&tz=UTC", nil))
	require.Equal(t, http.StatusServiceUnavailable, w.Code)
	require.Contains(t, w.Body.String(), "WRAPPED_UNAVAILABLE")
	require.NotContains(t, w.Body.String(), `"summary"`)
}

func TestUsageWrapped_LocalYearAndCacheBoundaries(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		// Shanghai is in January, New York is still in December.
		time.Sleep(time.Until(time.Date(2026, 12, 31, 20, 0, 0, 0, time.UTC)))
		stub := &wrappedUsageRepoStub{}
		router := newWrappedTestRouter(stub, true)
		get := func(query string, status int, cache string) {
			t.Helper()
			w := httptest.NewRecorder()
			router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?"+query, nil))
			require.Equal(t, status, w.Code, w.Body.String())
			require.Equal(t, cache, w.Header().Get("X-Usage-Stats-Cache"))
		}
		get("timezone=Asia/Shanghai", 200, "miss")
		require.Equal(t, 2026, stub.lastYear)
		get("year=2026&tz=Asia/Chongqing", 200, "hit")
		get("year=2027&tz=Asia/Shanghai", 200, "miss")
		get("year=2027&tz=America/New_York", 400, "")
		get("tz=US/Eastern", 200, "miss")
		require.Equal(t, "America/New_York", stub.lastTZ)
		require.Equal(t, "2026-01-01T05:00:00Z", stub.lastStart.Format(time.RFC3339))
		time.Sleep(16 * time.Second)
		get("tz=America/New_York", 200, "miss")
		get("tz=Asia/Shanghai", 200, "hit")
		get("tz=Local", 400, "")
	})
}

type wrappedBlockingRepo struct {
	service.UsageLogRepository
	calls   atomic.Int32
	release chan struct{}
}

func (r *wrappedBlockingRepo) GetUserAnnualWrapped(ctx context.Context, _ int64, year int, _, _ time.Time, tz string) (*usagestats.UserAnnualWrapped, error) {
	r.calls.Add(1)
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-r.release:
		return &usagestats.UserAnnualWrapped{Year: year, Timezone: tz, Summary: usagestats.UserAnnualWrappedSummary{WalletDebit: 1.25, SubscriptionCost: 2}}, nil
	}
}

func TestUsageWrapped_ConcurrentCancellationAndRefreshBudget(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		time.Sleep(time.Until(time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)))
		repo := &wrappedBlockingRepo{release: make(chan struct{})}
		router := newWrappedTestRouter(repo, true)
		request := func(ctx context.Context, query string) <-chan *httptest.ResponseRecorder {
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				w := httptest.NewRecorder()
				router.ServeHTTP(w, httptest.NewRequestWithContext(ctx, http.MethodGet, "/api/v1/usage/wrapped?timezone=UTC"+query, nil))
				done <- w
			}()
			return done
		}
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		first := request(ctx, "")
		synctest.Wait()
		second := request(t.Context(), "")
		synctest.Wait()
		cancel()
		require.Equal(t, 499, (<-first).Code)
		close(repo.release)
		w := <-second
		require.Equal(t, 200, w.Code)
		require.Contains(t, w.Body.String(), `"wallet_debit":1.25`)
		require.Contains(t, w.Body.String(), `"subscription_cost":2`)
		require.Equal(t, int32(1), repo.calls.Load())
		require.Equal(t, "hit", (<-request(t.Context(), "")).Header().Get("X-Usage-Stats-Cache"))

		// Forced reads bypass cache, but share the same bounded scan budget. A
		// canceled queued refresh must not reach storage. Timeout must free slots.
		repo.release = make(chan struct{})
		var reads []<-chan *httptest.ResponseRecorder
		for range 4 {
			reads = append(reads, request(t.Context(), "&nocache=1"))
		}
		synctest.Wait()
		queuedCtx, stop := context.WithCancel(t.Context())
		queued := request(queuedCtx, "&refresh=true")
		synctest.Wait()
		stop()
		require.Equal(t, 499, (<-queued).Code)
		require.Equal(t, int32(5), repo.calls.Load())
		for _, read := range reads {
			w := <-read
			require.Equal(t, 503, w.Code)
			require.Contains(t, w.Body.String(), "WRAPPED_TIMEOUT")
		}
		close(repo.release)
		require.Equal(t, 200, (<-request(t.Context(), "&nocache=1")).Code)
		require.Equal(t, "hit", (<-request(t.Context(), "")).Header().Get("X-Usage-Stats-Cache"))
	})
}
