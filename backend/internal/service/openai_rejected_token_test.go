//go:build unit

package service

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

// Only the repository commit replaces the row, so snapshots passed to a
// concurrent waiter retain the access token actually used for its failed dial.
type rejectedTokenTestStore struct {
	refreshAPIAccountRepo
	marks, failures int
}

func (r *rejectedTokenTestStore) MarkOpenAIRejectedAccessToken(_ context.Context, id int64, token string, until time.Time, reason string) (bool, error) {
	if r.account.ID != id || r.account.GetOpenAIAccessToken() != token || r.account.GetExtraString(OpenAIRejectedTokenMarkerKey) == reason {
		return false, nil
	}
	row := *r.account
	row.Extra = shallowCopyMap(row.Extra)
	if row.Extra == nil {
		row.Extra = map[string]any{}
	}
	row.Extra[OpenAIRejectedTokenMarkerKey] = reason
	row.TempUnschedulableUntil = &until
	row.TempUnschedulableReason = reason
	r.account = &row
	r.marks++
	return true, nil
}
func (r *rejectedTokenTestStore) BeginOpenAIRejectedTokenRefresh(_ context.Context, account *Account, generation string) (bool, error) {
	if r.account.ID != account.ID || openAIRefreshGeneration(r.account) != generation || openAIRefreshAttemptPending(r.account) {
		return false, nil
	}
	row := *r.account
	row.Extra = shallowCopyMap(row.Extra)
	row.Extra[OpenAIRejectedTokenAttemptKey] = generation
	r.account = &row
	return true, nil
}

func (r *rejectedTokenTestStore) RecordOpenAIRejectedTokenRefreshFailure(_ context.Context, id int64, token, marker, expectedRefreshToken, expectedVersion string, retry time.Time, holdReason string) (bool, error) {
	if r.account.ID != id || r.account.GetOpenAIAccessToken() != token || r.account.GetExtraString(OpenAIRejectedTokenMarkerKey) != marker || r.account.GetOpenAIRefreshToken() != expectedRefreshToken || r.account.GetCredential("_token_version") != expectedVersion {
		return false, nil
	}
	row := *r.account
	row.Extra = shallowCopyMap(row.Extra)
	row.Extra[OpenAIRejectedTokenRetryAfterKey] = retry.Unix()
	if holdReason != "" {
		row.ErrorMessage = holdReason
		row.Status = StatusError
	} else {
		delete(row.Extra, OpenAIRejectedTokenAttemptKey)
	}
	r.account = &row
	r.failures++
	return true, nil
}
func (r *rejectedTokenTestStore) OpenAIRefreshAccountDefaults(context.Context) (*OpenAIAccountDefaultsConfig, string, error) {
	panic("paid account needs no free template")
}
func (r *rejectedTokenTestStore) CommitOpenAIOAuthRefresh(_ context.Context, expected *Account, creds map[string]any, quarantine string, _ *string) (bool, error) {
	if expected.GetOpenAIAccessToken() != r.account.GetOpenAIAccessToken() {
		return false, nil
	}
	row := *r.account
	row.Credentials = creds
	row.Extra = shallowCopyMap(row.Extra)
	delete(row.Extra, OpenAIRejectedTokenMarkerKey)
	delete(row.Extra, OpenAIRejectedTokenAttemptKey)
	row.TempUnschedulableUntil = nil
	row.TempUnschedulableReason = ""
	if quarantine != "" {
		row.Status = StatusError
		row.ErrorMessage = quarantine
	}
	r.account = &row
	return true, nil
}
func newRejectedTokenStore() *rejectedTokenTestStore {
	return &rejectedTokenTestStore{refreshAPIAccountRepo: refreshAPIAccountRepo{account: &Account{ID: 21, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, Credentials: map[string]any{"access_token": "old-access", "refresh_token": "old-refresh", "expires_at": time.Now().Add(72 * time.Hour).Format(time.RFC3339), "chatgpt_account_id": "ws", "chatgpt_user_id": "user", "plan_type": "pro"}, Extra: map[string]any{}}}}
}

type rejectedTokenTestExecutor struct {
	refreshAPIExecutorStub
	evidence *OpenAITokenInfo
}

func (e *rejectedTokenTestExecutor) refreshWithEvidence(ctx context.Context, a *Account) (map[string]any, *OpenAITokenInfo, error) {
	creds, err := e.Refresh(ctx, a)
	return creds, e.evidence, err
}

func TestOpenAIRejectedTokenEarlyExpiry(t *testing.T) {
	ctx := context.Background()
	repo := newRejectedTokenStore()
	original := repo.account
	cache := newOpenAITokenCacheStub()
	cache.tokens[OpenAITokenCacheKey(original)] = "old-access"
	api := NewOAuthRefreshAPI(repo, nil)
	limits := NewRateLimitService(repo, nil, &config.Config{}, nil, nil)
	tokens := &recoverTokenInvalidatorStub{}
	limits.tokenCacheInvalidator = tokens
	body := []byte(`{"error":{"code":"token_expired"}}`)
	attempt := withOpenAIRejectedAccessToken(ctx, "old-access")
	gateway := &OpenAIGatewayService{rateLimitService: limits}
	for i := 0; i < 2; i++ {
		gateway.handleOpenAIAccountUpstreamError(attempt, original, http.StatusUnauthorized, nil, body)
	}
	require.False(t, gateway.isOpenAIAccountRuntimeBlocked(original), "the versioned hold must not leave a second runtime block")
	require.Equal(t, 1, repo.marks)
	require.Len(t, tokens.accounts, 1)
	require.Len(t, limits.rejectedTokenWake, 1)
	expired := time.Now().Add(-time.Minute)
	repo.account.TempUnschedulableUntil = &expired
	require.False(t, repo.account.IsSchedulable())
	require.False(t, repo.account.IsCredentialUsableForShadow())
	require.True(t, NewOpenAITokenRefresher(nil, repo).NeedsRefresh(repo.account, 30*time.Minute))
	provider := NewOpenAITokenProvider(repo, cache, nil)
	_, err := provider.GetAccessToken(ctx, repo.account)
	require.ErrorIs(t, err, errOpenAIRejectedTokenPending)
	require.Zero(t, cache.getCalled)
	auth := map[string]any{"chatgpt_account_id": "ws", "chatgpt_user_id": "user", "chatgpt_plan_type": "pro"}
	replacement := issue730Credentials(auth, auth, "")
	replacement = MergeCredentials(original.Credentials, replacement)
	executor := &rejectedTokenTestExecutor{evidence: &OpenAITokenInfo{AccessToken: replacement["access_token"].(string), IDToken: replacement["id_token"].(string), PlanType: "pro"}}
	executor.credentials = replacement
	provider.SetRefreshAPI(api, executor)
	entered, proceed := make(chan struct{}), make(chan struct{})
	executor.onRefresh = func() { close(entered); <-proceed }
	done := make(chan error, 2)
	gates := 0
	background := &rateLimitedOAuthRefreshExecutor{OAuthRefreshExecutor: executor, acquireRate: func(context.Context) (func(), error) { gates++; return func() {}, nil }}
	go func() { _, err := api.RefreshIfNeeded(ctx, original, background, 30*time.Minute); done <- err }()
	select {
	case <-entered:
	case err := <-done:
		t.Fatalf("background refresh returned before rotating: %v", err)
	case <-time.After(5 * time.Second):
		t.Fatal("background refresh did not reach upstream")
	}
	go func() {
		_, err := provider.RefreshRejectedAccessToken(ctx, original, openAIRejectedTokenFingerprint("old-access"))
		done <- err
	}()
	close(proceed)
	require.NoError(t, <-done)
	require.NoError(t, <-done)
	require.Equal(t, 1, executor.refreshCalls)
	require.Equal(t, 1, gates)
	require.True(t, repo.account.IsSchedulable())
	require.NotEqual(t, "old-access", repo.account.GetOpenAIAccessToken())
	token, err := provider.GetAccessToken(ctx, repo.account)
	require.NoError(t, err)
	require.Equal(t, repo.account.GetOpenAIAccessToken(), token, "stale cache value after a committed rotation")
	limits.HandleUpstreamError(attempt, original, http.StatusUnauthorized, nil, body)
	require.Equal(t, 1, repo.marks)
	require.Len(t, tokens.accounts, 1)
}

func TestOpenAIRejectedTokenBackoff(t *testing.T) {
	for _, tc := range []struct {
		name, msg string
		permanent bool
	}{{"transient", "upstream unavailable", false}, {"revoked", "invalid_grant", true}, {"unknown", "lost response", true}} {
		t.Run(tc.name, func(t *testing.T) {
			repo := newRejectedTokenStore()
			a := repo.account
			ctx := context.Background()
			marker := openAIRejectedTokenPrefix + openAIRejectedTokenFingerprint(a.GetOpenAIAccessToken())
			_, err := repo.MarkOpenAIRejectedAccessToken(ctx, a.ID, a.GetOpenAIAccessToken(), time.Now(), marker)
			require.NoError(t, err)
			cause := errors.New(tc.msg)
			if tc.name == "unknown" {
				cause = ErrOpenAIRefreshOutcomeUnknown
			}
			executor := &refreshAPIExecutorStub{err: cause}
			api := NewOAuthRefreshAPI(repo, nil)
			_, err = api.RefreshIfNeeded(ctx, a, executor, time.Minute)
			require.ErrorIs(t, err, errOpenAIRejectedTokenPending)
			require.Equal(t, tc.permanent, !repo.account.IsActive())
			require.False(t, repo.account.IsSchedulable())
			require.Equal(t, 1, repo.failures)
			if tc.name == "unknown" {
				require.Contains(t, repo.account.ErrorMessage, "outcome unknown")
				repo.account.Extra[OpenAIRejectedTokenRetryAfterKey] = time.Now().Add(-time.Hour).Unix()
			}
			_, err = api.RefreshIfNeeded(ctx, a, executor, time.Minute)
			require.NoError(t, err)
			require.Equal(t, 1, executor.refreshCalls)
			if repo.account.IsActive() {
				require.False(t, NewOpenAITokenRefresher(nil, repo).NeedsRefresh(repo.account, time.Hour))
			}
		})
	}
}
