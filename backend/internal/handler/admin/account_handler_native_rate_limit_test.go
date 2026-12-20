package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type nativeRateLimitHandlerRepo struct {
	service.AccountRepository
	calls    int
	id       int64
	observed service.NativeRateLimitClearObservation
	cleared  bool
}

func (r *nativeRateLimitHandlerRepo) ClearNativeRateLimitIfObserved(_ context.Context, id int64, observed service.NativeRateLimitClearObservation) (bool, error) {
	r.calls++
	r.id, r.observed = id, observed
	return r.cleared, nil
}

func TestClearNativeRateLimitHandler(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const tokenHash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	const generation = `"observed_rate_limited_at":"2026-10-02T16:00:00.123456+00:00",`
	const deadline = `"observed_rate_limit_reset_at":"2026-10-03T16:00:00.654321Z"`
	const token = `,"observed_access_token_sha256":"` + tokenHash + `"`
	const workspace = `,"observed_chatgpt_account_id_sha256":"` + emptyHash + `"`
	const proxy = `,"observed_proxy_id":25`
	const body = `{` + generation + deadline + token + workspace + proxy + `}`
	replace := func(from, to string) string { return strings.Replace(body, from, to, 1) }
	for _, tc := range []struct {
		name, id, body string
		code           int
		calls          int
		cleared        bool
	}{
		{"match", "113", body, 200, 1, true},
		{"mismatch no-op", "113", body, 200, 1, false},
		{"no proxy", "113", replace(proxy, `,"observed_proxy_id":null`), 200, 1, true},
		{"missing proxy observation", "113", replace(proxy, ""), 400, 0, false},
		{"missing generation", "113", replace(generation, ""), 400, 0, false},
		{"invalid generation", "113", replace("2026-10-02", "invalid"), 400, 0, false},
		{"submicrosecond generation", "113", replace(".123456", ".123456001"), 400, 0, false},
		{"submicrosecond deadline", "113", replace(".654321", ".654321999"), 400, 0, false},
		{"invalid proxy", "113", replace(proxy, `,"observed_proxy_id":"25"`), 400, 0, false},
		{"zero proxy", "113", replace(proxy, `,"observed_proxy_id":0`), 400, 0, false},
		{"missing token hash", "113", replace(token, ""), 400, 0, false},
		{"empty token", "113", replace(tokenHash, emptyHash), 400, 0, false},
		{"invalid hash", "113", replace(tokenHash, "raw-token"), 400, 0, false},
		{"missing workspace hash", "113", replace(workspace, ""), 400, 0, false},
		{"invalid workspace hash", "113", replace(emptyHash, "abc"), 400, 0, false},
		{"empty observation", "113", `{}`, 400, 0, false},
		{"invalid ID", "0", body, 400, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &nativeRateLimitHandlerRepo{cleared: tc.cleared}
			h := &AccountHandler{rateLimitService: service.NewRateLimitService(repo, nil, nil, nil, nil)}
			router := gin.New()
			router.POST("/accounts/:id/clear-native-rate-limit", h.ClearNativeRateLimit)
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/accounts/"+tc.id+"/clear-native-rate-limit", bytes.NewBufferString(tc.body))
			req.Header.Set("Content-Type", "application/json")
			router.ServeHTTP(rec, req)
			require.Equal(t, tc.code, rec.Code, rec.Body.String())
			require.Equal(t, tc.calls, repo.calls)
			if tc.calls == 1 {
				var result struct {
					Data struct {
						ID      int64 `json:"id"`
						Cleared bool  `json:"cleared"`
					} `json:"data"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
				require.Equal(t, int64(113), result.Data.ID)
				require.Equal(t, tc.cleared, result.Data.Cleared)
				require.Equal(t, int64(113), repo.id)
				require.Equal(t, 123456000, repo.observed.RateLimitedAt.Nanosecond())
				require.Equal(t, 654321000, repo.observed.RateLimitResetAt.Nanosecond())
				require.Equal(t, tokenHash, repo.observed.AccessTokenSHA256)
				require.Equal(t, emptyHash, repo.observed.ChatGPTAccountIDSHA256)
				if tc.name == "no proxy" {
					require.Nil(t, repo.observed.ProxyID)
				} else {
					require.Equal(t, int64(25), *repo.observed.ProxyID)
				}
			}
		})
	}
}
