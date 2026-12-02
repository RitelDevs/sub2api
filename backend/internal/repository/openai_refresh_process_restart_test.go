//go:build integration

package repository

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// The parent owns the wire counter and PostgreSQL readback. Both refresh
// processes initialize their own production Redis client, repository and API.
func TestOpenAIRejectedRefreshProcessRestart(t *testing.T) {
	if phase := os.Getenv("SUB2API_TEST_REFRESH_CHILD"); phase != "" {
		runRefreshRestartChild(t, phase)
		return
	}
	for _, tc := range []struct {
		name              string
		committed, manual bool
	}{
		{"response_lost", false, false},
		{"response_lost_with_operator_hold", false, true},
		{"rotation_committed", true, false},
		{"rotation_committed_with_operator_hold", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) { testRefreshProcessRestart(t, tc.committed, tc.manual) })
	}
}

// Crash after the SQL commit but before RefreshIfNeeded can consume its
// result, invalidate the token cache or release the distributed lock.
type waitAfterRefreshCommit struct{ *accountRepository }

func (r waitAfterRefreshCommit) CommitOpenAIOAuthRefresh(ctx context.Context, expected *service.Account, next map[string]any, quarantine string, revision *string) (bool, error) {
	applied, err := r.accountRepository.CommitOpenAIOAuthRefresh(ctx, expected, next, quarantine, revision)
	if applied && err == nil {
		<-ctx.Done()
	}
	return applied, err
}

func runRefreshRestartChild(t *testing.T, phase string) {
	ctx := t.Context()
	id, err := strconv.ParseInt(os.Getenv("SUB2API_TEST_REFRESH_ID"), 10, 64)
	require.NoError(t, err)
	repo := newAccountRepositoryWithSQL(integrationEntClient, integrationDB, nil)
	var accounts service.AccountRepository = repo
	if phase == "first" {
		accounts = waitAfterRefreshCommit{repo}
	}
	client := &openaiOAuthService{tokenURL: os.Getenv("SUB2API_TEST_REFRESH_URL")}
	executor := service.NewOpenAITokenRefresher(service.NewOpenAIOAuthService(nil, client), accounts)
	api := service.NewOAuthRefreshAPI(accounts, NewGeminiTokenCache(integrationRedis))
	// A second reconciliation verifies that the restarted process converges.
	for range 2 {
		a, err := accounts.GetByID(ctx, id)
		require.NoError(t, err)
		result, err := api.RefreshIfNeeded(ctx, a, executor, time.Minute)
		if phase == "first" {
			t.Fatalf("first process returned ahead of crash barrier: %v", err)
		}
		if result != nil {
			require.False(t, result.LockHeld, "restart must reconcile after the dead lease")
		}
	}
}

func testRefreshProcessRestart(t *testing.T, committed, manual bool) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	repo := newAccountRepositoryWithSQL(integrationEntClient, integrationDB, nil)
	const oldToken = "fixture-early-expiry"
	const oldRefresh = "fixture-refresh-generation-1"
	const manualReason = "operator-investigation"
	a := mustCreateAccount(t, integrationEntClient, &service.Account{
		Name: "oauth-crash-" + t.Name(), Platform: service.PlatformOpenAI,
		Credentials: map[string]any{"access_token": oldToken, "refresh_token": oldRefresh, "_token_version": "1", "plan_type": "pro", "expires_at": time.Now().Add(72 * time.Hour).Unix(), "chatgpt_account_id": "fixture-workspace", "chatgpt_user_id": "fixture-user"},
	})
	t.Cleanup(func() {
		_, err := integrationDB.Exec("DELETE FROM scheduler_outbox WHERE account_id=$1", a.ID)
		require.NoError(t, err)
		require.NoError(t, integrationEntClient.Account.DeleteOneID(a.ID).Exec(context.Background()))
	})
	held, err := repo.MarkOpenAIRejectedAccessToken(ctx, a.ID, oldToken, time.Now().Add(-time.Second), fmt.Sprintf("OpenAI OAuth rejected access token: %x", sha256.Sum256([]byte(oldToken))))
	require.NoError(t, err)
	require.True(t, held)
	cacheKey := service.OpenAITokenCacheKey(a)
	lockKey := oauthRefreshLockKeyPrefix + cacheKey
	t.Cleanup(func() { integrationRedis.Del(context.Background(), lockKey, oauthTokenKeyPrefix+cacheKey) })
	const claims = `{"sub":"fixture-user","https://api.openai.com/auth":{"chatgpt_account_id":"fixture-workspace","chatgpt_user_id":"fixture-user","chatgpt_plan_type":"pro"}}`
	rotated := "eyJhbGciOiJub25lIn0." + base64.RawURLEncoding.EncodeToString([]byte(claims)) + ".fixture"
	var calls atomic.Int32
	received := make(chan struct{})
	respond := make(chan struct{})
	var release sync.Once
	allowResponse := func() { release.Do(func() { close(respond) }) }
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.ParseForm() != nil || r.PostForm.Get("grant_type") != "refresh_token" || r.PostForm.Get("refresh_token") != oldRefresh {
			t.Error("unexpected refresh form or credential generation")
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if calls.Add(1) != 1 {
			w.WriteHeader(http.StatusBadRequest)
			fmt.Fprint(w, `{"error":"invalid_grant"}`)
			return
		}
		close(received)
		select {
		case <-r.Context().Done():
			return
		case <-respond:
		}
		if committed {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": rotated, "id_token": rotated, "refresh_token": "fixture-refresh-generation-2", "expires_in": 86400})
		}
	}))
	defer upstream.Close()
	defer allowResponse()
	child := func(phase string) *exec.Cmd {
		cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestOpenAIRejectedRefreshProcessRestart$")
		redisURL := os.Getenv("SUB2API_TEST_REDIS_URL")
		if redisURL == "" {
			u := url.URL{Scheme: "redis", Host: integrationRedis.Options().Addr, Path: fmt.Sprintf("/%d", integrationRedis.Options().DB)}
			redisURL = u.String()
		}
		cmd.Env = append(os.Environ(), "SUB2API_TEST_POSTGRES_DSN="+integrationDSN, "SUB2API_TEST_REDIS_URL="+redisURL, "SUB2API_TEST_REFRESH_CHILD="+phase, "SUB2API_TEST_REFRESH_URL="+upstream.URL, "SUB2API_TEST_REFRESH_ID="+strconv.FormatInt(a.ID, 10))
		return cmd
	}
	first := child("first")
	var output bytes.Buffer
	first.Stdout = &output
	first.Stderr = &output
	require.NoError(t, first.Start())
	done := make(chan error, 1)
	go func() { done <- first.Wait(); close(done) }()
	defer func() { _ = first.Process.Kill(); <-done }()
	select {
	case <-received:
	case <-done:
		t.Fatalf("first process exited before POST: %s", output.String())
	case <-ctx.Done():
		t.Fatal("provider did not receive POST")
	}
	if manual {
		require.NoError(t, repo.SetSchedulable(ctx, a.ID, false))
		require.NoError(t, repo.SetTempUnschedulable(ctx, a.ID, time.Now().Add(time.Hour), manualReason))
	}
	if committed {
		allowResponse()
		require.Eventually(t, func() bool {
			row, e := repo.GetByID(ctx, a.ID)
			return e == nil && row.GetOpenAIAccessToken() == rotated
		}, 4*time.Second, 10*time.Millisecond, "first process must commit the rotation before it is killed")
	}
	require.NoError(t, first.Process.Kill())
	require.Error(t, <-done)
	// Accelerate expiration only after the dead owner has been reaped. The
	// restart must acquire the real lock rather than just skip a busy account.
	exists, err := integrationRedis.PExpire(ctx, lockKey, time.Millisecond).Result()
	require.NoError(t, err)
	require.True(t, exists)
	require.Eventually(t, func() bool { return integrationRedis.Exists(ctx, lockKey).Val() == 0 }, time.Second, 10*time.Millisecond)
	out, err := child("restart").CombinedOutput()
	require.NoError(t, err, "%s", out)
	final, err := repo.GetByID(ctx, a.ID)
	require.NoError(t, err)
	t.Logf("provider POSTs for generation 1=%d, current credential rotated=%t, status=%s, schedulable=%t, manual hold=%t", calls.Load(), final.GetOpenAIAccessToken() == rotated, final.Status, final.IsSchedulable(), final.TempUnschedulableReason == manualReason)
	require.EqualValues(t, 1, calls.Load(), "never replay a refresh whose POST reached the provider")
	if committed {
		require.Equal(t, rotated, final.GetOpenAIAccessToken())
		require.Equal(t, "fixture-refresh-generation-2", final.GetOpenAIRefreshToken())
		require.NotEqual(t, "1", final.GetCredential("_token_version"))
		require.Equal(t, service.StatusActive, final.Status)
		require.Equal(t, !manual, final.IsSchedulable())
		require.NotContains(t, final.Extra, service.OpenAIRejectedTokenMarkerKey)
	} else {
		require.Equal(t, oldToken, final.GetOpenAIAccessToken())
		require.Equal(t, "1", final.GetCredential("_token_version"))
		require.Equal(t, service.StatusError, final.Status)
		require.Contains(t, final.ErrorMessage, "outcome unknown")
		require.False(t, final.IsSchedulable())
	}
	if manual {
		require.False(t, final.Schedulable)
		require.Equal(t, manualReason, final.TempUnschedulableReason)
	}
}
