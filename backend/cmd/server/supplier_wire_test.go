package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type supplierSettings struct{ service.SettingRepository }

func (supplierSettings) GetMultiple(context.Context, []string) (map[string]string, error) {
	return nil, service.ErrSettingNotFound
}

type supplierLoads struct{ service.ConcurrencyCache }

func (supplierLoads) GetAccountConcurrencyBatch(context.Context, []int64) (map[int64]int, error) {
	return map[int64]int{42: 3}, nil
}

type supplierTraffic struct{ service.OpsRepository }

func (supplierTraffic) GetRealtimeTrafficSummary(context.Context, *service.OpsDashboardFilter) (*service.OpsRealtimeTrafficSummary, error) {
	return &service.OpsRealtimeTrafficSummary{QPS: service.OpsRateSummary{Current: 2}}, nil
}

func TestSupplierWiringServesPortalAndProtectsAdminRoutes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer db.Close()
	mock.ExpectQuery("SELECT").WithArgs(int64(12)).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(7))
	mock.ExpectQuery("SELECT").WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"profile"}).AddRow(`{"id":7}`))
	mock.ExpectQuery("SELECT").WillReturnRows(sqlmock.NewRows([]string{"id", "platform"}).AddRow(42, "openai"))

	concurrency := service.NewConcurrencyService(supplierLoads{})
	defer concurrency.StopAPIKeyQueue()
	supplier := handler.ProvideSupplierHandler(db, nil, nil, nil, nil, nil, concurrency, supplierTraffic{})
	// Exercise the same aggregate as the server. Both registrars skip nil suppliers.
	h := handler.ProvideHandlers(
		nil, nil, nil, nil, &handler.MCPOAuthHandler{}, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
		&handler.AdminHandlers{}, &handler.GatewayHandler{}, &handler.OpenAIGatewayHandler{},
		nil, nil, nil, nil, nil, nil, nil, nil, nil, handler.NewAsyncImageHandler(nil, nil),
		nil, nil, nil, supplier, nil, nil, nil, nil,
	)
	cfg := &config.Config{Runtime: config.RuntimeConfig{Role: config.RuntimeRoleServing}}
	cfg.Pricing.DataDir = t.TempDir()
	settings := service.NewSettingService(supplierSettings{}, cfg)
	jwt := func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 12}) }
	deny := func(c *gin.Context) { c.AbortWithStatus(http.StatusUnauthorized) }
	router := server.SetupRouter(gin.New(), h, jwt, deny, deny, deny, deny, deny,
		nil, nil, nil, settings, nil, cfg, nil)

	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/supplier/overview", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.JSONEq(t, `{"profile":{"id":7},"items":[{"platform":"openai","rpm":120,"tpm":0,"concurrency":3}]}`, w.Body.String())
	require.NoError(t, mock.ExpectationsWereMet())

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/admin/suppliers", nil))
	require.Equal(t, http.StatusUnauthorized, w.Code)
}
