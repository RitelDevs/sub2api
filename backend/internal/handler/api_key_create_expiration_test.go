//go:build unit

package handler

import (
	"database/sql"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/apikey"
	"github.com/Wei-Shaw/sub2api/ent/enttest"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func TestAPIKeyCreateExpiration(t *testing.T) {
	db, err := sql.Open("sqlite", "file:api_key_create_expiration?mode=memory&cache=shared&_pragma=foreign_keys(1)")
	require.NoError(t, err)
	client := enttest.NewClient(t, enttest.WithOptions(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))))
	t.Cleanup(func() { _ = client.Close() })
	user, err := client.User.Create().SetEmail("expiry@example.com").SetPasswordHash("hash").Save(t.Context())
	require.NoError(t, err)
	svc := service.NewAPIKeyService(repository.NewAPIKeyRepository(client, db), repository.NewUserRepository(client, db), nil, nil, nil, nil, &config.Config{})
	handler := NewAPIKeyHandler(svc)

	const now = "2026-12-02T10:00:00Z"
	for _, tc := range []struct {
		name, now, fields string
		status            int
		storedUTC         string
	}{
		{"ten-minutes", now, `"expires_at":"2026-12-02T10:10:00.000Z"`, http.StatusOK, "2026-12-02T10:10:00Z"},
		{"midnight", "2026-12-02T23:55:00+08:00", `"expires_at":"2026-12-03T00:05:00+08:00"`, http.StatusOK, "2026-12-02T16:05:00Z"},
		{"dst", "2026-11-01T01:55:00-07:00", `"expires_at":"2026-11-01T01:05:00-08:00"`, http.StatusOK, "2026-11-01T09:05:00Z"},
		{"past", now, `"expires_at":"2026-12-02T09:59:00Z"`, http.StatusBadRequest, ""},
		{"equal", now, `"expires_at":"2026-12-02T10:00:00Z"`, http.StatusBadRequest, ""},
		{"empty", now, `"expires_at":""`, http.StatusBadRequest, ""},
		{"null", now, `"expires_at":null`, http.StatusBadRequest, ""},
		{"missing-offset", now, `"expires_at":"2026-12-02T10:10:00"`, http.StatusBadRequest, ""},
		{"conflict", now, `"expires_at":"2026-12-02T10:10:00Z","expires_in_days":1`, http.StatusBadRequest, ""},
		{"legacy-days", now, `"expires_in_days":2`, http.StatusOK, "2026-12-04T10:00:00Z"},
		{"omitted", now, "", http.StatusOK, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				clock, err := time.Parse(time.RFC3339, tc.now)
				require.NoError(t, err)
				time.Sleep(time.Until(clock)) // Advance the synthetic clock from its 2000 epoch.
				body := fmt.Sprintf(`{"name":%q`, tc.name)
				if tc.fields != "" {
					body += "," + tc.fields
				}
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/keys", strings.NewReader(body+"}"))
				c.Request.Header.Set("Content-Type", "application/json")
				c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: user.ID})
				handler.Create(c)
				require.Equal(t, tc.status, rec.Code, rec.Body.String())
			})

			key, err := client.APIKey.Query().Where(apikey.NameEQ(tc.name)).Only(t.Context())
			if tc.status == http.StatusBadRequest {
				require.True(t, dbent.IsNotFound(err), "rejected request persisted a key or lookup failed: %v", err)
				return
			}
			require.NoError(t, err)
			if tc.storedUTC == "" {
				require.Nil(t, key.ExpiresAt)
				return
			}
			require.NotNil(t, key.ExpiresAt)
			require.Equal(t, tc.storedUTC, key.ExpiresAt.UTC().Format(time.RFC3339Nano))
		})
	}
}
