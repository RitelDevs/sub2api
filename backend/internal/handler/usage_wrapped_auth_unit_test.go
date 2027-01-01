//go:build unit

package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestUsageWrapped_WarmCacheStillRequiresCurrentUserAndSite(t *testing.T) {
	siteID := int64(12)
	u := &service.User{ID: 42, Email: "wrapped@example.test", Status: service.StatusActive, Role: service.RoleUser, TokenVersion: 1, TokenVersionResolved: true}
	users := &userHandlerRepoStub{user: u}
	cfg := &config.Config{}
	cfg.JWT.Secret = "wrapped-synthetic-local-test-only-key"
	cfg.JWT.AccessTokenExpireMinutes = 10
	auth := service.NewAuthService(nil, users, nil, nil, cfg, nil, nil, nil, nil, nil, nil, nil, nil)
	mw := middleware.NewJWTAuthMiddleware(auth, service.NewUserService(users, nil, nil, nil), nil, nil)
	stub := &wrappedUsageRepoStub{}
	h := NewUsageHandler(service.NewUsageService(stub, nil, nil, nil), nil, nil, nil, nil)
	r := gin.New()
	r.GET("/api/v1/usage/wrapped", gin.HandlerFunc(mw), func(c *gin.Context) {
		subject, ok := middleware.GetAuthSubjectFromContext(c)
		require.True(t, ok)
		require.Equal(t, middleware.AuthSubject{UserID: u.ID, Concurrency: u.Concurrency}, subject)
		c.Next()
	}, h.Wrapped)
	get := func(token string, site int64, status int, cache string) {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?year=2024&timezone=UTC&user_id=99&subsite_id=99", nil)
		if site > 0 {
			req = req.WithContext(service.WithSubsiteTenant(req.Context(), &service.Subsite{ID: site, Status: "active"}))
		}
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, status, w.Code, w.Body.String())
		require.Equal(t, cache, w.Header().Get("X-Usage-Stats-Cache"))
		require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
		if status == http.StatusForbidden {
			require.Contains(t, w.Body.String(), `"code":"SITE_ACCESS_DENIED"`)
			require.NotContains(t, w.Body.String(), `"summary"`)
		}
	}
	token, err := auth.GenerateToken(t.Context(), u)
	require.NoError(t, err)
	get(token, 0, 200, "miss")
	require.Equal(t, int64(42), stub.lastUID)
	get(token, 0, 200, "hit")
	get(token, 12, 403, "") // main account on a subsite
	u.SubsiteID = &siteID
	get(token, 0, 403, "") // same JWT and warm key, now a subsite account
	get(token, 12, 403, "")
	u.SubsiteID = nil
	u.TokenVersion++
	get(token, 0, 401, "")
	require.Equal(t, 1, stub.calls)
	u.ID = 99
	token, err = auth.GenerateToken(t.Context(), u)
	require.NoError(t, err)
	get(token, 0, 200, "miss")
	require.Equal(t, int64(99), stub.lastUID)
}

func TestUsageWrapped_DeniesUnverifiedOrChangedSubjectBeforeReading(t *testing.T) {
	stub := &wrappedUsageRepoStub{}
	h := NewUsageHandler(service.NewUsageService(stub, nil, nil, nil), nil, nil, nil, nil)
	for _, verifiedID := range []int64{0, 99} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/usage/wrapped?nocache=1&year=bad", nil)
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
		if verifiedID > 0 {
			c.Set(middleware.ContextKeyJWTMainSiteUserID, verifiedID)
		}
		h.Wrapped(c)
		require.Equal(t, http.StatusForbidden, w.Code)
	}
	require.Zero(t, stub.calls)
}

func TestUsageWrapped_SelfProfileAfterLoginAndTokenRotation(t *testing.T) {
	for _, mode := range []string{"native", "account-center"} {
		t.Run(mode, func(t *testing.T) {
			cfg := &config.Config{JWT: config.JWTConfig{Secret: "synthetic-wrapped-auth-test-key", ExpireHour: 1, RefreshTokenExpireDays: 1}, AccountCenter: config.AccountCenterConfig{Enabled: mode == "account-center"}}
			u := &service.User{ID: 42, Email: "profile@example.test", PasswordHash: "synthetic-hash", Role: service.RoleUser, Status: service.StatusActive}
			users := &userHandlerRepoStub{user: u}
			svc := service.NewUserService(users, nil, nil, nil)
			settings := service.NewSettingService(&userHandlerEpochRepo{values: map[string]string{}}, cfg)
			cache := &accountCenterResponseRefreshCache{records: make(map[string][]byte)}
			auth := service.NewAuthService(nil, users, nil, cache, cfg, settings, nil, nil, nil, nil, nil, nil, nil)
			h := NewAuthHandler(cfg, auth, svc, settings, nil, nil, nil, nil)
			r := gin.New()
			r.POST("/login", func(c *gin.Context) { h.respondWithTokenPair(c, u) })
			r.POST("/refresh", h.RefreshToken)
			r.GET("/auth/me", gin.HandlerFunc(middleware.NewJWTAuthMiddleware(auth, svc, nil, nil)), h.GetCurrentUser)
			login := httptest.NewRecorder()
			r.ServeHTTP(login, httptest.NewRequest(http.MethodPost, "/login", nil))
			require.Equal(t, 200, login.Code)
			var signed struct {
				Data AuthResponse `json:"data"`
			}
			require.NoError(t, json.Unmarshal(login.Body.Bytes(), &signed))
			require.NotNil(t, signed.Data.User)
			require.True(t, signed.Data.User.UsageWrappedEnabled)
			body, err := json.Marshal(RefreshTokenRequest{RefreshToken: signed.Data.RefreshToken})
			require.NoError(t, err)
			refreshed := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/refresh", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			r.ServeHTTP(refreshed, req)
			require.Equal(t, 200, refreshed.Code)
			require.NotContains(t, refreshed.Body.String(), "usage_wrapped_enabled")
			var rotated struct {
				Data RefreshTokenResponse `json:"data"`
			}
			require.NoError(t, json.Unmarshal(refreshed.Body.Bytes(), &rotated))
			profile := func(want bool) {
				t.Helper()
				w := httptest.NewRecorder()
				req := httptest.NewRequest(http.MethodGet, "/auth/me", nil)
				req.Header.Set("Authorization", "Bearer "+rotated.Data.AccessToken)
				r.ServeHTTP(w, req)
				require.Equal(t, 200, w.Code)
				var result struct {
					Data map[string]any `json:"data"`
				}
				require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
				require.Equal(t, want, result.Data["usage_wrapped_enabled"])
			}
			profile(true)
			siteID := int64(5)
			u.SubsiteID = &siteID
			profile(false)
			for _, v := range []any{dto.UserFromService(u), dto.UserFromServiceAdmin(u), dto.PublicSettings{}} {
				raw, err := json.Marshal(v)
				require.NoError(t, err)
				require.NotContains(t, string(raw), "usage_wrapped_enabled")
			}
			t.Log("login user=true, rotated credentials have no profile, /auth/me=true then false after membership change")
		})
	}
}
