package service

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type quotaRecoveryTestRepo struct {
	AccountRepository
	mu       sync.Mutex
	account  Account
	writes   int
	clears   int
	writeErr error
	clearErr error
}

func (r *quotaRecoveryTestRepo) GetByID(context.Context, int64) (*Account, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	a := r.account
	return &a, nil
}
func (r *quotaRecoveryTestRepo) UpdateExtra(_ context.Context, _ int64, updates map[string]any) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.writes++
	if r.writeErr != nil {
		return r.writeErr
	}
	r.account.Extra = updates
	return nil
}
func (r *quotaRecoveryTestRepo) ClearNativeRateLimitIfObserved(_ context.Context, id int64, observed NativeRateLimitClearObservation) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.clears++
	if r.clearErr != nil {
		return false, r.clearErr
	}
	a := &r.account
	if !observed.Valid() || a.ID != id || a.Status != StatusActive || !a.Schedulable || a.RateLimitedAt == nil || a.RateLimitResetAt == nil ||
		!a.RateLimitedAt.Equal(observed.RateLimitedAt) || !a.RateLimitResetAt.Equal(observed.RateLimitResetAt) ||
		!sameOptionalInt64(a.ProxyID, observed.ProxyID) || hashToken(a.GetOpenAIAccessToken()) != observed.AccessTokenSHA256 ||
		hashToken(a.GetChatGPTAccountID()) != observed.ChatGPTAccountIDSHA256 ||
		(observed.FallbackOrganizationSHA256 != "" && hashToken(a.GetCredential("organization_id")) != observed.FallbackOrganizationSHA256) {
		return false, nil
	}
	a.RateLimitedAt, a.RateLimitResetAt = nil, nil
	return true, nil
}
func quotaRecoveryAccount() Account {
	now := time.Now().Truncate(time.Microsecond)
	limited, reset := now.Add(-time.Hour), now.Add(4*24*time.Hour)
	return Account{ID: 123, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, RateLimitedAt: &limited, RateLimitResetAt: &reset, Credentials: map[string]any{"access_token": "fake-token", "chatgpt_account_id": "test-account"}}
}
func zeroQuotaUpdates() map[string]any {
	return map[string]any{
		"codex_5h_used_percent": float64(0), "codex_7d_used_percent": float64(0),
		"codex_5h_window_minutes": 300, "codex_7d_window_minutes": 10080,
		"codex_usage_updated_at": time.Now().UTC().Format(time.RFC3339Nano),
	}
}

func TestOpenAIQuotaRecoverySnapshotGuards(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(map[string]any)
		want   bool
	}{
		{"fresh zero", func(map[string]any) {}, true},
		{"missing 5h window", func(updates map[string]any) { delete(updates, "codex_5h_window_minutes") }, false},
		{"wrong weekly window", func(updates map[string]any) { updates["codex_7d_window_minutes"] = 1440 }, false},
		{"invalid weekly proof", func(updates map[string]any) { updates[openAI429WeeklyInvalidAtKey] = time.Now() }, false},
		{"partial", func(m map[string]any) { delete(m, "codex_7d_used_percent") }, false},
		{"exhausted", func(m map[string]any) { m["codex_7d_used_percent"] = float64(100) }, false},
		{"nonzero", func(m map[string]any) { m["codex_5h_used_percent"] = 0.1 }, false},
		{"negative", func(m map[string]any) { m["codex_5h_used_percent"] = float64(-1) }, false},
		{"nan", func(m map[string]any) { m["codex_5h_used_percent"] = math.NaN() }, false},
		{"infinite", func(m map[string]any) { m["codex_5h_used_percent"] = math.Inf(1) }, false},
		{"string zero", func(m map[string]any) { m["codex_5h_used_percent"] = "0" }, false},
		{"missing timestamp", func(m map[string]any) { delete(m, "codex_usage_updated_at") }, false},
		{"invalid timestamp", func(m map[string]any) { m["codex_usage_updated_at"] = "bad" }, false},
		{"stale", func(m map[string]any) {
			m["codex_usage_updated_at"] = time.Now().Add(-11 * time.Minute).Format(time.RFC3339)
		}, false},
		{"before 429", func(m map[string]any) {
			m["codex_usage_updated_at"] = time.Now().Add(-2 * time.Hour).Format(time.RFC3339)
		}, false},
		{"future", func(m map[string]any) { m["codex_usage_updated_at"] = time.Now().Add(time.Hour).Format(time.RFC3339) }, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &quotaRecoveryTestRepo{account: quotaRecoveryAccount()}
			updates := zeroQuotaUpdates()
			tc.change(updates)
			recoverOpenAIQuotaRateLimit(context.Background(), repo, observeOpenAIQuotaRecovery(&repo.account, time.Now()), updates)
			require.Equal(t, tc.want, repo.account.RateLimitResetAt == nil)
			if !tc.want {
				require.Zero(t, repo.clears)
			}
		})
	}
}

func TestOpenAIQuotaRecoveryObservationGuards(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*Account)
	}{
		{"api key", func(a *Account) { a.Type = AccountTypeAPIKey }},
		{"other platform", func(a *Account) { a.Platform = PlatformGrok }},
		{"shadow", func(a *Account) { id := int64(999); a.ParentAccountID = &id }},
		{"human pause", func(account *Account) { account.Schedulable = false }},
		{"inactive", func(account *Account) { account.Status = StatusDisabled }},
		{"invalid proxy", func(account *Account) { account.ProxyID = new(int64) }},
		{"missing credentials", func(account *Account) { account.Credentials = map[string]any{} }},
		{"empty token", func(account *Account) { account.Credentials["access_token"] = " \t" }},
		{"invalid token type", func(account *Account) { account.Credentials["access_token"] = 123 }},
		{"invalid workspace type", func(account *Account) { account.Credentials["chatgpt_account_id"] = false }},
		{"agent identity", func(account *Account) { account.Credentials[openAIAuthModeCredentialKey] = OpenAIAuthModeAgentIdentity }},
		{"no generation", func(a *Account) { a.RateLimitedAt = nil }},
		{"expired", func(a *Account) { ts := time.Now().Add(-time.Minute); a.RateLimitResetAt = &ts }},
		{"future generation", func(a *Account) { ts := time.Now().Add(time.Minute); a.RateLimitedAt = &ts }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := quotaRecoveryAccount()
			tc.change(&a)
			require.Nil(t, observeOpenAIQuotaRecovery(&a, time.Now()))
		})
	}
	require.Nil(t, observeOpenAIQuotaRecovery(nil, time.Now()))
}

func TestOpenAIQuotaRecoveryCapturesRequestIdentity(t *testing.T) {
	account := quotaRecoveryAccount()
	account.Proxy = &Proxy{ID: 25, Protocol: "http", Host: "127.0.0.1", Port: 8123}
	account.ProxyID = &account.Proxy.ID
	account.Credentials["chatgpt_account_id"] = " 工作区 "
	observed := observeOpenAIQuotaRecovery(&account, time.Now())
	require.NotNil(t, observed)
	require.True(t, observed.matchesProxy(&account, account.Proxy.URL()))
	require.False(t, observed.matchesProxy(&account, ""))
	require.False(t, observed.matchesProxy(&account, "http://127.0.0.1:8822"))
	account.Proxy.ID++
	account.Credentials["access_token"] = "rotated"
	delete(account.Credentials, "chatgpt_account_id")
	require.Equal(t, int64(25), *observed.ProxyID)
	require.False(t, observed.matchesProxy(&account, account.Proxy.URL()))
	require.Equal(t, hashToken("fake-token"), observed.AccessTokenSHA256)
	require.Equal(t, hashToken(" 工作区 "), observed.ChatGPTAccountIDSHA256)
	account.ProxyID, account.Proxy = nil, nil
	observed = observeOpenAIQuotaRecovery(&account, time.Now())
	require.NotNil(t, observed)
	require.True(t, observed.matchesProxy(&account, ""))
	require.False(t, observed.matchesProxy(&account, "http://127.0.0.1:8123"))
	require.Equal(t, hashToken(""), observed.ChatGPTAccountIDSHA256)
}

const recoveredQuotaBody = "{\"rate_limit\":{\"allowed\":true,\"limit_reached\":false,\"primary_window\":{\"used_percent\":0,\"limit_window_seconds\":18000},\"secondary_window\":{\"used_percent\":0,\"limit_window_seconds\":604800}}}"

func TestOpenAIQuotaRecoveryRejectsAmbiguousPayload(t *testing.T) {
	for _, replacement := range []string{
		`"used_percent":99,"used_percent":0`, `"used_percent":0,"USED_PERCENT":99`, `"used_percent":1e-999`, `"used_percent":"0"`,
		`"used_percent":0,"reset_after_seconds":-1`, `"used_percent":0,"reset_after_seconds":18001`,
		`"used_percent":0,"reset_at":1`, `"used_percent":0,"reset_at":null`,
	} {
		body := strings.Replace(recoveredQuotaBody, `"used_percent":0`, replacement, 1)
		require.Nil(t, openAIQuotaRecoveryUsageUpdates([]byte(body), time.Now()), replacement)
	}
	for _, body := range []string{
		strings.Replace(recoveredQuotaBody, `"allowed":true`, `"allowed":false,"allowed":true`, 1),
		strings.Replace(recoveredQuotaBody, `"allowed":true`, `"allowed":true,"ALLOWED":false`, 1),
		strings.Replace(recoveredQuotaBody, `"rate_limit":`, `"rate_limit":null,"rate_limit":`, 1),
		strings.Replace(recoveredQuotaBody, `"rate_limit":`, `"error":{"code":"usage_limit_reached"},"rate_limit":`, 1),
	} {
		require.Nil(t, openAIQuotaRecoveryUsageUpdates([]byte(body), time.Now()))
	}
}

func TestOpenAIQuotaRecoveryRawHeaderEvidence(t *testing.T) {
	base := make(http.Header)
	base.Set("X-Codex-Primary-Used-Percent", "0.00")
	base.Set("X-Codex-Primary-Window-Minutes", "300")
	base.Set("X-Codex-Secondary-Used-Percent", "0")
	base.Set("X-Codex-Secondary-Window-Minutes", "10080")
	require.True(t, openAIQuotaRecoveryHeadersValid(base, true))
	require.False(t, openAIQuotaRecoveryHeadersValid(nil, true))
	require.True(t, openAIQuotaRecoveryHeadersValid(nil, false))
	swapped := base.Clone()
	swapped.Set("X-Codex-Primary-Window-Minutes", "10080")
	swapped.Set("X-Codex-Secondary-Window-Minutes", "300")
	swapped.Set("X-Codex-Secondary-Reset-After-Seconds", "18000")
	require.True(t, openAIQuotaRecoveryHeadersValid(swapped, true))
	for _, test := range []struct {
		name   string
		key    string
		values []string
	}{
		{"zero length", "X-Codex-Primary-Window-Minutes", []string{"0"}},
		{"daily", "X-Codex-Secondary-Window-Minutes", []string{"1440"}},
		{"duplicate window", "X-Codex-Secondary-Window-Minutes", []string{"300"}},
		{"ambiguous window", "X-Codex-Secondary-Window-Minutes", []string{"10080", "300"}},
		{"missing window", "X-Codex-Primary-Window-Minutes", nil},
		{"missing usage", "X-Codex-Secondary-Used-Percent", nil},
		{"nonzero", "X-Codex-Primary-Used-Percent", []string{"0.01"}},
		{"underflow", "X-Codex-Primary-Used-Percent", []string{"1e-999"}},
		{"mixed usage", "X-Codex-Primary-Used-Percent", []string{"0", "100"}},
		{"joined usage", "X-Codex-Primary-Used-Percent", []string{"0, 100"}},
		{"invalid short reset", "X-Codex-Primary-Reset-After-Seconds", []string{"18001"}},
		{"invalid weekly reset", "X-Codex-Secondary-Reset-After-Seconds", []string{"0"}},
		{"conflicting reset", "X-Codex-Primary-Reset-After-Seconds", []string{"100", "200"}},
		{"conflicting retry", "Retry-After", []string{"90"}},
		{"disallowed", "X-Codex-Allowed", []string{"false"}},
		{"reached", "X-Codex-Secondary-Limit-Reached", []string{"true"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			headers := base.Clone()
			headers.Del(test.key)
			for _, value := range test.values {
				headers.Add(test.key, value)
			}
			require.False(t, openAIQuotaRecoveryHeadersValid(headers, true))
			require.False(t, openAIQuotaRecoveryHeadersValid(headers, false))
		})
	}
}

func TestOpenAIQuotaRecoveryUsagePayloadPresence(t *testing.T) {
	for _, mode := range []string{"complete", "missing usage", "null usage", "missing allowed", "disallowed", "limited", "missing limit flag", "duplicate window", "unknown window", "nonzero", "empty", "invalid", "swapped"} {
		t.Run(mode, func(t *testing.T) {
			var payload map[string]any
			require.NoError(t, json.Unmarshal([]byte(recoveredQuotaBody), &payload))
			limit, ok := payload["rate_limit"].(map[string]any)
			require.True(t, ok)
			primary, ok := limit["primary_window"].(map[string]any)
			require.True(t, ok)
			switch mode {
			case "missing usage":
				delete(primary, "used_percent")
			case "null usage":
				primary["used_percent"] = nil
			case "missing allowed":
				delete(limit, "allowed")
			case "disallowed":
				limit["allowed"] = false
			case "limited":
				limit["limit_reached"] = true
			case "missing limit flag":
				delete(limit, "limit_reached")
			case "duplicate window":
				primary["limit_window_seconds"] = 604800
			case "unknown window":
				primary["limit_window_seconds"] = 60
			case "nonzero":
				primary["used_percent"] = 1
			case "empty":
				payload = map[string]any{}
			case "swapped":
				limit["primary_window"], limit["secondary_window"] = limit["secondary_window"], limit["primary_window"]
			}
			body, err := json.Marshal(payload)
			require.NoError(t, err)
			if mode == "invalid" {
				body = []byte("{")
			}
			require.Equal(t, mode == "complete" || mode == "swapped", len(openAIQuotaRecoveryUsageUpdates(body, time.Now())) > 0)
		})
	}
}

func TestOpenAIQuotaRecoveryQueryUsage(t *testing.T) {
	for _, mode := range []string{"recovered", "rearmed", "same deadline rearmed", "write failed", "clear failed", "429", "missing data", "token rotated", "workspace changed", "proxy changed", "proxy unresolved", "legacy recovered", "legacy org changed", "paused"} {
		t.Run(mode, func(t *testing.T) {
			repo := &quotaRecoveryTestRepo{account: quotaRecoveryAccount()}
			if strings.HasPrefix(mode, "legacy") {
				delete(repo.account.Credentials, "chatgpt_account_id")
				repo.account.Credentials["organization_id"] = "old-org"
			}
			if mode == "proxy unresolved" {
				proxyID := int64(25)
				repo.account.ProxyID = &proxyID
			}
			if mode == "write failed" {
				repo.writeErr = errors.New("write failed")
			}
			if mode == "clear failed" {
				repo.clearErr = errors.New("clear failed")
			}
			cache := &stubQuotaTokenCache{tokens: map[string]string{OpenAITokenCacheKey(&repo.account): "fake-token"}}
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				if r.URL.Path != "/backend-api/wham/usage" {
					_, _ = w.Write([]byte("{}"))
					return
				}
				if mode == "429" {
					w.WriteHeader(429)
					_, _ = w.Write([]byte(recoveredQuotaBody))
					return
				}
				if strings.Contains(mode, "rearmed") {
					repo.mu.Lock()
					limited := time.Now()
					reset := time.Now().Add(time.Hour)
					repo.account.RateLimitedAt = &limited
					if mode == "rearmed" {
						repo.account.RateLimitResetAt = &reset
					}
					repo.mu.Unlock()
				}
				if mode == "missing data" {
					_, _ = w.Write([]byte("{}"))
					return
				}
				repo.mu.Lock()
				switch mode {
				case "token rotated":
					repo.account.Credentials["access_token"] = "new-token"
				case "workspace changed":
					repo.account.Credentials["chatgpt_account_id"] = "new-workspace"
				case "legacy org changed":
					repo.account.Credentials["organization_id"] = "new-org"
				case "proxy changed":
					proxyID := int64(25)
					repo.account.ProxyID = &proxyID
				case "paused":
					repo.account.Schedulable = false
				}
				repo.mu.Unlock()
				_, _ = w.Write([]byte(recoveredQuotaBody))
			}))
			defer srv.Close()
			svc := NewOpenAIQuotaService(repo, nil, NewOpenAITokenProvider(repo, cache, nil), newQuotaRedirectingFactory(srv), nil)
			_, err := svc.QueryUsage(context.Background(), 123)
			if mode == "429" {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
			current, err := repo.GetByID(context.Background(), 123)
			require.NoError(t, err)
			require.Equal(t, mode == "recovered" || mode == "legacy recovered", current.RateLimitResetAt == nil)
			if mode == "write failed" || mode == "429" || mode == "missing data" || mode == "proxy unresolved" {
				require.Zero(t, repo.clears)
			}
		})
	}
}

func TestOpenAIQuotaRecoveryProbeResponse(t *testing.T) {
	for _, status := range []int{200, 429, 401, 503} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			repo := &quotaRecoveryTestRepo{account: quotaRecoveryAccount()}
			svc := &AccountUsageService{accountRepo: repo}
			resp := &http.Response{StatusCode: status, Header: make(http.Header)}
			resp.Header.Set("x-codex-primary-used-percent", "0")
			resp.Header.Set("x-codex-primary-window-minutes", "300")
			resp.Header.Set("x-codex-secondary-used-percent", "0")
			resp.Header.Set("x-codex-secondary-window-minutes", "10080")
			_, err := svc.persistOpenAICodexProbeResponse(123, resp, observeOpenAIQuotaRecovery(&repo.account, time.Now()))
			require.NoError(t, err)
			require.Eventually(t, func() bool {
				repo.mu.Lock()
				defer repo.mu.Unlock()
				return repo.writes == 1 && (status != 200 || repo.clears == 1)
			}, time.Second, time.Millisecond)
			current, err := repo.GetByID(context.Background(), 123)
			require.NoError(t, err)
			require.Equal(t, status == 200, current.RateLimitResetAt == nil)
		})
	}
}

func TestOpenAIQuotaRecoveryUnblocksRuntimeScheduling(t *testing.T) {
	repo := &quotaRecoveryTestRepo{account: quotaRecoveryAccount()}
	gateway := &OpenAIGatewayService{}
	gateway.BlockAccountScheduling(&repo.account, *repo.account.RateLimitResetAt, "429")
	require.True(t, gateway.isOpenAIAccountRequestRuntimeBlocked(&repo.account, "gpt-5", false))
	recoverOpenAIQuotaRateLimit(context.Background(), repo, observeOpenAIQuotaRecovery(&repo.account, time.Now()), zeroQuotaUpdates())
	require.False(t, gateway.isOpenAIAccountRequestRuntimeBlocked(&repo.account, "gpt-5", false))
}
