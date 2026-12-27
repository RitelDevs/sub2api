//go:build unit

package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type resetMailSites struct {
	service.SubsiteRepository
	site *service.Subsite
}

func (r resetMailSites) EmailSite(_ context.Context, _ int64, requested *service.Subsite) (*service.Subsite, error) {
	if requested == nil || requested.ID != r.site.ID || requested.MatchedDomain != r.site.MatchedDomain {
		return nil, service.ErrSubsiteUnavailable
	}
	return r.site, nil
}

func TestForgotPasswordResetOrigin(t *testing.T) {
	site := &service.Subsite{ID: 7, Status: "active", MatchedDomain: "shop.example.test", SiteName: "Shop"}
	const accountOrigin = "https://account.example.test"
	for _, tc := range []struct {
		name          string
		subsite       bool
		accountCenter config.AccountCenterConfig
		frontend      string
		wantOrigin    string
	}{
		{name: "verified subsite without main frontend", subsite: true, wantOrigin: "https://shop.example.test"},
		{name: "main site cannot use request headers"},
		{
			name:          "account center overrides legacy frontend",
			accountCenter: config.AccountCenterConfig{Enabled: true, PublicOrigin: accountOrigin},
			frontend:      "https://main.example.test",
			wantOrigin:    accountOrigin,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			mailbox := startAccountCenterNativeSMTP(t)
			mailbox.mu.Lock()
			mailbox.resetOrigin = tc.wantOrigin
			mailbox.mu.Unlock()
			values := mailbox.smtpSettings()
			values[service.SettingKeyEmailVerifyEnabled] = "true"
			values[service.SettingKeyPasswordResetEnabled] = "true"
			values[service.SettingKeyFrontendURL] = tc.frontend
			repo := &accountCenterNativeMailSettings{values: values}
			cfg := &config.Config{AccountCenter: tc.accountCenter}
			settings := service.NewSettingService(repo, cfg)
			user := &service.User{ID: 2, Email: "member@example.test", Status: service.StatusActive}
			ctx := t.Context()
			var sites service.SubsiteRepository
			if tc.subsite {
				user.SubsiteID = &site.ID
				ctx = service.WithSubsiteTenant(ctx, site)
				sites = resetMailSites{site: site}
			}
			mail, err := service.ProvideEmailService(repo, &userHandlerEmailCacheStub{}, cfg, nil, sites)
			require.NoError(t, err)
			queue := service.NewEmailQueueService(mail, 1)
			defer queue.Stop()
			auth := service.NewAuthService(nil, &userHandlerRepoStub{user: user}, nil, nil, cfg, settings, mail, nil, queue, nil, nil, nil, nil)
			h := NewAuthHandler(cfg, auth, nil, settings, nil, nil, nil, nil)
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/v1/auth/forgot-password", strings.NewReader(`{"email":"member@example.test"}`))
			c.Request.Header.Set("Origin", "https://untrusted.example.test")
			c.Request.Host = "untrusted.example.test"
			h.ForgotPassword(c)
			if tc.wantOrigin == "" {
				require.Equal(t, http.StatusInternalServerError, w.Code)
				return
			}
			require.Equal(t, http.StatusOK, w.Code, w.Body.String())
			// The SMTP fixture accepts only reset links matching resetOrigin and the recipient.
			require.Eventually(t, func() bool {
				mailbox.mu.Lock()
				defer mailbox.mu.Unlock()
				return mailbox.messages[user.Email].ResetLink != ""
			}, 3*time.Second, 10*time.Millisecond)
		})
	}
}
