//go:build unit

package admin

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/adminaccess"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type weeklyQuotaSettingsRepo struct {
	settingHandlerRepoStub
	reads int
	err   error
}

func (r *weeklyQuotaSettingsRepo) GetMultiple(ctx context.Context, keys []string) (map[string]string, error) {
	r.reads++
	if r.err != nil {
		return nil, r.err
	}
	return r.settingHandlerRepoStub.GetMultiple(ctx, keys)
}

func (r *weeklyQuotaSettingsRepo) Set(_ context.Context, key, value string) error {
	if r.err != nil {
		return r.err
	}
	r.values[key] = value
	return nil
}

func weeklyQuotaRequest(ctx context.Context, handler gin.HandlerFunc, method, path, body, etag string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	if etag != "" {
		c.Request.Header.Set("If-None-Match", etag)
	}
	handler(c)
	c.Writer.WriteHeaderNow()
	return rec
}

const (
	weeklyQuotaSettingsPath = "/api/v1/admin/settings/openai-weekly-quota"
	weeklyQuotaSummaryPath  = "/api/v1/admin/accounts/openai-weekly-quota"
	weeklyQuotaListPath     = "/api/v1/admin/accounts?include_weekly_quota=true"
)

func TestOpenAIWeeklyQuotaChangeReachesSummaryAndList(t *testing.T) {
	ctx := t.Context()
	repo := &weeklyQuotaSettingsRepo{settingHandlerRepoStub: settingHandlerRepoStub{values: map[string]string{}}}
	settings := service.NewSettingService(repo, nil)
	sh := &SettingHandler{settingService: settings}
	svc := newStubAdminService()
	now := time.Now().UTC()
	reset := now.Add(time.Hour)
	svc.accounts = []service.Account{
		{ID: 11, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth, Status: service.StatusActive, Schedulable: true, RateLimitResetAt: &reset,
			Credentials: map[string]any{"plan_type": "self_serve_business_prolite"},
			Extra:       map[string]any{"codex_7d_used_percent": 40, "codex_7d_window_minutes": 10080, "codex_usage_updated_at": now.Format(time.RFC3339), "codex_7d_reset_at": reset.Format(time.RFC3339)}},
		{ID: 12, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth, Status: service.StatusActive, Schedulable: true, Credentials: map[string]any{"plan_type": "prolite"}},
	}
	h := &AccountHandler{adminService: svc}
	h.SetSettingService(settings)
	list := func(etag string) *httptest.ResponseRecorder {
		return weeklyQuotaRequest(ctx, h.List, http.MethodGet, weeklyQuotaListPath, "", etag)
	}
	before := list("")
	require.Equal(t, http.StatusOK, before.Code)
	require.Equal(t, 1, repo.reads)
	etag := before.Header().Get("ETag")
	require.NotEmpty(t, etag)
	oldVersion := gjson.GetBytes(before.Body.Bytes(), "data.items.0.weekly_quota.policy_version").String()
	require.NotEmpty(t, oldVersion)
	require.Equal(t, http.StatusNotModified, list(etag).Code)

	body := `{"plan":"self_serve_business_prolite","weekly_limit":2456.78}`
	saved := weeklyQuotaRequest(ctx, sh.UpdateOpenAIWeeklyQuotaLimit, http.MethodPut, weeklyQuotaSettingsPath, body, "")
	require.Equal(t, http.StatusOK, saved.Code, saved.Body.String())
	require.JSONEq(t, body, gjson.GetBytes(saved.Body.Bytes(), "data").Raw)
	require.Len(t, repo.values, 1)

	repo.reads = 0
	after := list(etag)
	require.Equal(t, http.StatusOK, after.Code)
	require.NotEqual(t, etag, after.Header().Get("ETag"))
	require.Equal(t, 1, repo.reads)
	q := gjson.GetBytes(after.Body.Bytes(), "data.items.0.weekly_quota")
	require.True(t, q.Get("eligible").Bool())
	require.Equal(t, 2456.78, q.Get("weekly_limit").Float())
	require.Equal(t, 40.0, q.Get("used_percent").Float())
	require.Equal(t, 1474.068, q.Get("remaining").Float())
	require.NotEqual(t, oldVersion, q.Get("policy_version").String())
	missing := gjson.GetBytes(after.Body.Bytes(), "data.items.1.weekly_quota")
	require.True(t, missing.Get("eligible").Exists())
	require.False(t, missing.Get("eligible").Bool())
	require.Equal(t, q.Get("policy_version").String(), missing.Get("policy_version").String())

	summary := weeklyQuotaRequest(ctx, h.GetOpenAIWeeklyQuota, http.MethodGet, weeklyQuotaSummaryPath, "", "")
	require.Equal(t, http.StatusOK, summary.Code, summary.Body.String())
	require.Equal(t, "no-store", summary.Header().Get("Cache-Control"))
	require.Equal(t, 2, repo.reads)
	data := gjson.GetBytes(summary.Body.Bytes(), "data")
	require.Equal(t, q.Get("remaining").Float(), data.Get("total_remaining").Float())
	require.Equal(t, q.Get("weekly_limit").Float(), data.Get("total_weekly_limit").Float())
	require.Equal(t, q.Get("weekly_limit").Float(), data.Get(`tiers.#(plan=="self_serve_business_prolite").weekly_limit`).Float())
	require.False(t, data.Get("items").Exists())
	require.NotContains(t, summary.Body.String(), "policy_version")
}

func TestOpenAIWeeklyQuotaListOptInAndScope(t *testing.T) {
	ctx := t.Context()
	repo := &weeklyQuotaSettingsRepo{}
	svc := newStubAdminService()
	svc.accounts = []service.Account{
		{ID: 1, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth, GroupIDs: []int64{1}},
		{ID: 2, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey, GroupIDs: []int64{1}},
	}
	h := &AccountHandler{adminService: svc, settingService: service.NewSettingService(repo, nil)}
	for _, tc := range []struct {
		ctx  context.Context
		path string
	}{
		{ctx, "/api/v1/admin/accounts"},
		{ctx, weeklyQuotaListPath + "&lite=1"},
		{service.WithObserverScope(ctx, []int64{1}), weeklyQuotaListPath},
		{adminaccess.WithPrincipal(ctx, &adminaccess.Principal{}), weeklyQuotaListPath},
	} {
		rec := weeklyQuotaRequest(tc.ctx, h.List, http.MethodGet, tc.path, "", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, rec.Body.String(), `"weekly_quota"`)
	}
	require.Zero(t, repo.reads)
	full := adminaccess.WithPrincipal(ctx, &adminaccess.Principal{Policy: adminaccess.Policy{FullAccess: true}})
	rec := weeklyQuotaRequest(full, h.List, http.MethodGet, weeklyQuotaListPath, "", "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.True(t, gjson.GetBytes(rec.Body.Bytes(), "data.items.0.weekly_quota").Exists())
	require.False(t, gjson.GetBytes(rec.Body.Bytes(), "data.items.1.weekly_quota").Exists())
}

func TestOpenAIWeeklyQuotaSettingsInvalidOrUnavailable(t *testing.T) {
	ctx := t.Context()
	repo := &weeklyQuotaSettingsRepo{settingHandlerRepoStub: settingHandlerRepoStub{values: map[string]string{}}}
	settings := service.NewSettingService(repo, nil)
	sh := &SettingHandler{settingService: settings}
	put := func(body string) *httptest.ResponseRecorder {
		return weeklyQuotaRequest(ctx, sh.UpdateOpenAIWeeklyQuotaLimit, http.MethodPut, weeklyQuotaSettingsPath, body, "")
	}
	for _, body := range []string{
		`null`, `{}`, `{"plan":"team"}`, `{"plan":"team","weekly_limit":null}`,
		`{"plan":"team","weekly_limit":"14"}`, `{"plan":"team","weekly_limit":-5}`,
		`{"plan":"unknown","weekly_limit":100}`, `{"plan":"team","weekly_limit":100.001}`,
		`{"plan":"team","weekly_limit":12,"billing":true}`, `{"plan":"team","weekly_limit":12} {}`,
	} {
		require.Equal(t, http.StatusBadRequest, put(body).Code, body)
	}
	require.Empty(t, repo.values)
	repo.err = errors.New("storage issue")
	require.Equal(t, http.StatusInternalServerError, put(`{"plan":"team","weekly_limit":144}`).Code)
	svc := newStubAdminService()
	svc.accounts = []service.Account{{ID: 1, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth}}
	h := &AccountHandler{adminService: svc, settingService: settings}
	summary := weeklyQuotaRequest(ctx, h.GetOpenAIWeeklyQuota, http.MethodGet, weeklyQuotaSummaryPath, "", "")
	require.Equal(t, http.StatusServiceUnavailable, summary.Code)
	require.NotContains(t, summary.Body.String(), repo.err.Error())
	require.Zero(t, svc.lastListAccounts.calls)
	list := weeklyQuotaRequest(ctx, h.List, http.MethodGet, weeklyQuotaListPath, "", "")
	require.Equal(t, http.StatusOK, list.Code)
	require.EqualValues(t, 1, gjson.GetBytes(list.Body.Bytes(), "data.items.0.id").Int())
	require.False(t, gjson.GetBytes(list.Body.Bytes(), "data.items.0.weekly_quota").Exists())
}
