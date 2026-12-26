//go:build unit

package admin

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func TestRedeemCodeStats(t *testing.T) {
	ctx := t.Context()
	db, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.SQLite, db)))
	t.Cleanup(func() { _ = client.Close() })
	repo := repository.NewRedeemCodeRepository(client)
	svc := service.NewRedeemService(repo, nil, nil, nil, nil, client, nil, nil)
	router := gin.New()
	const path = "/api/v1/admin/redeem-codes/stats"
	router.GET(path, NewRedeemHandler(nil, svc).GetStats)
	get := func(ctx context.Context) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, http.MethodGet, path, nil))
		return rec
	}

	_, err = db.ExecContext(ctx, `
		CREATE TABLE redeem_codes (code TEXT PRIMARY KEY, type TEXT, value NUMERIC DEFAULT 0, status TEXT,
			expires_at TIMESTAMP, group_id INTEGER, validity_days INTEGER NOT NULL DEFAULT 30);
		CREATE TABLE groups (id INTEGER PRIMARY KEY, subscription_type TEXT, deleted_at TIMESTAMP);
		CREATE TABLE users (id INTEGER PRIMARY KEY, deleted_at TIMESTAMP);
		CREATE TABLE user_subscriptions (user_id INTEGER, group_id INTEGER, deleted_at TIMESTAMP);
		CREATE TABLE payment_orders (recharge_code TEXT);
		INSERT INTO payment_orders VALUES ('internal'), ('pending');
		INSERT INTO redeem_codes (code, type, value, status, expires_at) VALUES
			('qq-reward', 'admin_balance', 100, 'used', NULL),
			('admin', 'admin_concurrency', 20, 'used', NULL),
			('internal', 'balance', 50, 'used', NULL),
			('pending', 'balance', 50, 'unused', NULL)`)
	require.NoError(t, err)
	rec := get(ctx)
	require.Equal(t, http.StatusOK, rec.Code)
	require.JSONEq(t, `{"code":0,"message":"success","data":{
		"has_data":false,"total_codes":0,"active_codes":0,"unused_codes":0,"used_codes":0,
		"expired_codes":0,"disabled_codes":0,"total_value":0,"total_value_distributed":0,
		"by_type":{"balance":0,"concurrency":0,"subscription":0,"invitation":0,"trial":0}}}`, rec.Body.String())

	_, err = db.ExecContext(ctx, `INSERT INTO redeem_codes (code, type, status) VALUES ('invite', 'invitation', 'unused')`)
	require.NoError(t, err)
	stats, err := svc.GetStats(ctx)
	require.NoError(t, err)
	require.Equal(t, true, stats["has_data"])
	require.Equal(t, int64(1), stats["active_codes"])
	require.Equal(t, 0.0, stats["total_value_distributed"])

	_, err = db.ExecContext(ctx, `
		INSERT INTO groups VALUES (1, 'subscription', NULL), (2, 'subscription', CURRENT_TIMESTAMP), (3, 'standard', NULL);
		INSERT INTO users VALUES (1, NULL), (2, CURRENT_TIMESTAMP), (3, NULL);
		INSERT INTO user_subscriptions VALUES (1, 1, CURRENT_TIMESTAMP), (2, 1, NULL);
		INSERT INTO redeem_codes (code, type, status, group_id, validity_days) VALUES
			('pending-plan', 'subscription', 'unused', 1, 30),
			('default-term', 'subscription', 'unused', 1, 0),
			('reduce-term', 'subscription', 'unused', 1, -1),
			('missing-group', 'subscription', 'unused', NULL, 30),
			('deleted-group', 'subscription', 'unused', 2, 30),
			('standard-group', 'subscription', 'unused', 3, 30),
			('unused-trial', 'trial', 'unused', NULL, 30)`)
	require.NoError(t, err)
	now := time.Now().UTC()
	_, err = db.ExecContext(ctx, `INSERT INTO redeem_codes (code, type, value, status, expires_at) VALUES
		('PAY-manual', 'balance', 10.25, 'used', $1),
		('credit', 'balance', 0.125, 'used', NULL),
		('refund', 'balance', -4.75, 'used', NULL),
		('active', 'balance', 2, 'unused', $2),
		('boundary', 'balance', 3, 'unused', $1),
		('disabled', 'balance', 5, 'disabled', $1),
		('expired', 'balance', 7, 'expired', $2),
		('parallel', 'concurrency', 40, 'unused', NULL),
		('plan', 'subscription', 99, 'used', NULL),
		('legacy', 'trial', 9, 'expired', NULL)`, now, now.Add(24*time.Hour))
	require.NoError(t, err)
	atBoundary, err := repo.(service.RedeemCodeStatsReader).GetRedeemCodeStats(ctx, now)
	require.NoError(t, err)
	require.Equal(t, int64(3), atBoundary.ExpiredCodes)
	require.Equal(t, int64(10), atBoundary.UnusedCodes)
	require.Equal(t, int64(5), atBoundary.ActiveCodes)
	rec = get(ctx)
	require.Equal(t, http.StatusOK, rec.Code)
	require.JSONEq(t, `{"code":0,"message":"success","data":{
		"has_data":true,"total_codes":18,"active_codes":5,"unused_codes":10,"used_codes":4,
		"expired_codes":3,"disabled_codes":1,"total_value":27.375,"total_value_distributed":10.375,
		"by_type":{"balance":7,"concurrency":1,"subscription":7,"invitation":1,"trial":2}}}`, rec.Body.String())

	// Two possible recipients make the reduction usable, but it is still one code.
	_, err = db.ExecContext(ctx, `INSERT INTO user_subscriptions VALUES (1, 1, NULL), (3, 1, NULL)`)
	require.NoError(t, err)
	stats, err = svc.GetStats(ctx)
	require.NoError(t, err)
	require.Equal(t, int64(10), stats["unused_codes"])
	require.Equal(t, int64(6), stats["active_codes"])

	canceled, cancel := context.WithCancel(ctx)
	cancel()
	rec = get(canceled)
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	require.NotContains(t, rec.Body.String(), "total_codes")
}
