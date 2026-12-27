//go:build unit

package admin

import (
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/enttest"
	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func newRedeemExportFixture(t *testing.T) (*gin.Engine, *dbent.Client) {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = db.Close() })
	_, err = db.Exec("PRAGMA foreign_keys = ON")
	require.NoError(t, err)
	client := enttest.NewClient(t, enttest.WithOptions(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))))
	t.Cleanup(func() { _ = client.Close() })
	repo := repository.NewRedeemCodeRepository(client)
	admin := service.NewAdminService(nil, nil, nil, nil, nil, nil, repo, nil, nil, nil, nil, nil, nil, client, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	h := NewRedeemHandler(admin, service.NewRedeemService(repo, nil, nil, nil, nil, client, nil, nil))
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/export", h.Export)
	router.GET("/list", h.List)
	router.GET("/stats", h.GetStats)
	return router, client
}

func TestRedeemExportPreservesRedeemedBalanceAmounts(t *testing.T) {
	router, client := newRedeemExportFixture(t)
	ctx := t.Context()
	u, err := client.User.Create().SetEmail("recipient@example.invalid").SetPasswordHash("fixture").Save(ctx)
	require.NoError(t, err)
	for i, value := range []float64{0.125, 0.00000001} {
		err := client.RedeemCode.Create().SetCode(fmt.Sprintf("credit-%d", i)).SetType(service.RedeemTypeBalance).
			SetValue(value).SetStatus(service.StatusUsed).SetUsedBy(u.ID).SetUsedAt(time.Now()).Exec(ctx)
		require.NoError(t, err)
	}

	stats := httptest.NewRecorder()
	router.ServeHTTP(stats, httptest.NewRequest(http.MethodGet, "/stats", nil))
	require.Equal(t, http.StatusOK, stats.Code)
	var summary struct {
		Data struct {
			Distributed float64 `json:"total_value_distributed"`
		}
	}
	require.NoError(t, json.NewDecoder(stats.Body).Decode(&summary))
	require.Equal(t, 0.12500001, summary.Data.Distributed)

	export := httptest.NewRecorder()
	router.ServeHTTP(export, httptest.NewRequest(http.MethodGet, "/export?type=balance&status=used&sort_order=asc", nil))
	require.Equal(t, http.StatusOK, export.Code)
	rows, err := csv.NewReader(export.Body).ReadAll()
	require.NoError(t, err)
	require.Len(t, rows, 3)
	require.Equal(t, []string{"0.125", "0.00000001"}, []string{rows[1][3], rows[2][3]})
}

func TestRedeemExportAllMatchingRows(t *testing.T) {
	for _, n := range []int{1001, 10001} {
		t.Run(strconv.Itoa(n), func(t *testing.T) {
			router, client := newRedeemExportFixture(t)
			_, err := client.ExecContext(t.Context(), `WITH RECURSIVE seq(i) AS (
				SELECT 1 UNION ALL SELECT i + 1 FROM seq WHERE i < ?
			) INSERT INTO redeem_codes (id, code, type, value, status, created_at, validity_days)
			SELECT i, printf('target-%d',i), 'balance', i%2, 'unused', ?, 30 FROM seq`, n, time.Now())
			require.NoError(t, err)
			// Even IDs have value zero, odd IDs have value one. Both tie groups
			// exceed the former page size in the larger fixture.
			var wantIDs []int
			for _, first := range []int{2, 1} {
				for id := first; id <= n; id += 2 {
					wantIDs = append(wantIDs, id)
				}
			}
			for _, order := range []string{"asc", "desc"} {
				rec := httptest.NewRecorder()
				req := httptest.NewRequest(http.MethodGet, "/export?type=balance&status=unused&search=%20TaRgEt%20&sort_by=value&sort_order="+order, nil)
				router.ServeHTTP(rec, req)
				require.Equal(t, http.StatusOK, rec.Code)
				require.Equal(t, "text/csv", rec.Header().Get("Content-Type"))
				require.Equal(t, "attachment; filename=redeem_codes.csv", rec.Header().Get("Content-Disposition"))
				rows, err := csv.NewReader(rec.Body).ReadAll()
				require.NoError(t, err)
				require.Equal(t, n, len(rows)-1, "exported record count")
				require.Equal(t, []string{"id", "code", "type", "value", "status", "used_by", "used_by_email", "used_at", "expires_at", "created_at"}, rows[0])
				if order == "desc" {
					slices.Reverse(wantIDs)
				}
				for pos, id := range wantIDs {
					if rows[pos+1][0] != strconv.Itoa(id) || rows[pos+1][1] != fmt.Sprintf("target-%d", id) {
						t.Fatalf("unexpected record at position %d in %s order", pos+1, order)
					}
				}
			}
		})
	}
}

func TestRedeemExportMatchesList(t *testing.T) {
	router, client := newRedeemExportFixture(t)
	ctx := t.Context()
	past, future := time.Now().Add(-time.Hour), time.Now().Add(time.Hour)
	u, err := client.User.Create().SetEmail("test-reader@example.invalid").SetPasswordHash("fixture").Save(ctx)
	require.NoError(t, err)
	deleted, err := client.User.Create().SetEmail("deleted@example.invalid").SetPasswordHash("fixture").SetDeletedAt(past).Save(ctx)
	require.NoError(t, err)
	for i, code := range []*dbent.RedeemCodeCreate{
		client.RedeemCode.Create().SetExpiresAt(past),
		client.RedeemCode.Create().SetStatus(service.StatusExpired),
		client.RedeemCode.Create().SetExpiresAt(future),
		client.RedeemCode.Create().SetType(service.RedeemTypeInvitation),
		client.RedeemCode.Create().SetStatus(service.StatusUsed).SetUsedBy(u.ID).SetUsedAt(past).SetExpiresAt(past),
		client.RedeemCode.Create().SetStatus(service.StatusUsed).SetUsedBy(deleted.ID).SetUsedAt(past),
	} {
		_, err := code.SetCode(fmt.Sprintf("sample,\"%d", i)).SetValue(2.5).Save(ctx)
		require.NoError(t, err)
	}
	for _, tc := range []struct {
		query string
		want  int
	}{
		{"", 6},
		{"?type=balance&status=unused&search=%20sAmPle%20", 1},
		{"?status=expired&sort_by=expires_at&sort_order=asc", 2},
		{"?status=used&search=ReAdEr&sort_by=used_at", 1},
		{"?status=used&search=deleted", 0},
		{"?search=sample&sort_by=status&sort_order=asc", 6},
		{"?status=used&sort_by=used_at&sort_order=desc", 2},
		{"?type=invitation&status=used", 0},
	} {
		list := httptest.NewRecorder()
		router.ServeHTTP(list, httptest.NewRequest(http.MethodGet, "/list"+tc.query, nil))
		require.Equal(t, http.StatusOK, list.Code)
		var page struct {
			Data struct{ Items []dto.AdminRedeemCode }
		}
		require.NoError(t, json.NewDecoder(list.Body).Decode(&page))
		require.Equal(t, tc.want, len(page.Data.Items), tc.query)
		export := httptest.NewRecorder()
		router.ServeHTTP(export, httptest.NewRequest(http.MethodGet, "/export"+tc.query, nil))
		require.Equal(t, http.StatusOK, export.Code)
		rows, err := csv.NewReader(export.Body).ReadAll()
		require.NoError(t, err)
		require.Equal(t, tc.want, len(rows)-1, tc.query)
		for i, item := range page.Data.Items {
			row := rows[i+1]
			require.Equal(t, strconv.FormatInt(item.ID, 10), row[0])
			require.True(t, row[1] == item.Code)
			require.Equal(t, "2.50", row[3])
			require.Equal(t, item.Status, row[4])
			if item.User == nil {
				require.True(t, row[6] == "")
			} else {
				require.True(t, row[6] == item.User.Email && row[6] != "")
			}
		}
	}
}
