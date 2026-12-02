//go:build unit

package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type handshakeRefreshRepo struct {
	AccountRepository
	current *Account
	pool    []Account
	reads   int
	stall   chan struct{}
	entered chan struct{}
}

func (r *handshakeRefreshRepo) GetByID(_ context.Context, _ int64) (*Account, error) {
	if r.stall != nil {
		close(r.entered)
		<-r.stall
	}
	r.reads++
	return r.current, nil
}

func (r *handshakeRefreshRepo) ListSchedulableUngroupedByPlatform(context.Context, string) ([]Account, error) {
	return r.pool, nil
}

func (r *handshakeRefreshRepo) GetOpenAITurnAdmission(context.Context, int64) (*Account, *Account, error) {
	return r.current, nil, nil
}

func TestOpenAIWSHandshakeSyncRefresh(t *testing.T) {
	const allowed = "gpt-6-luna"
	for _, tc := range []struct {
		name           string
		bound, hasPeer bool
		owner, model   string
		retry          bool
		deny           string
	}{
		{"bound with peer", true, true, "workspace", allowed, true, ""},
		{"single pool", false, false, "workspace", allowed, true, ""},
		{"priority partition has other peer", false, true, "workspace", allowed, false, ""},
		{"workspace changed", true, false, "other", allowed, false, "account_binding_changed"},
		{"paid model denied after rotation", true, false, "workspace", "gpt-6-astra", false, "model_not_supported"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			original := &Account{ID: 7, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, Credentials: map[string]any{"refresh_token": "fixture", "access_token": "rejected", "chatgpt_account_id": "workspace", "chatgpt_user_id": "user"}}
			token := reauthTestJWT(map[string]any{"https://api.openai.com/auth": map[string]any{"chatgpt_account_id": tc.owner, "chatgpt_user_id": "user"}})
			fresh := *original
			fresh.Credentials = shallowCopyMap(original.Credentials)
			fresh.Credentials["access_token"] = token
			fresh.Credentials["plan_type"] = "free"
			fresh.Credentials["model_mapping"] = map[string]any{allowed: allowed}
			repo := &handshakeRefreshRepo{current: &fresh, pool: []Account{fresh}}
			if tc.hasPeer {
				repo.pool = append(repo.pool, Account{ID: 8, Platform: PlatformOpenAI, Status: StatusActive, Schedulable: true})
			}
			provider := NewOpenAITokenProvider(repo, nil, nil)
			provider.SetRefreshAPI(NewOAuthRefreshAPI(repo, nil), &refreshAPIExecutorStub{})
			s := &OpenAIGatewayService{accountRepo: repo, openAITokenProvider: provider, cfg: &config.Config{}}
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest("GET", "/v1/responses", nil)
			c.Set("api_key", &APIKey{})
			ctx := WithOpenAIHandshakeRefreshSelection(c.Request.Context(), OpenAIAccountScheduleDecision{SelectedAccountID: 7, CandidateCount: 1, StickyPreviousHit: tc.bound}, tc.model, true)
			ctx = withOpenAIRejectedAccessToken(ctx, "rejected")
			err := s.openAIWSRecoveredHandshakeRetry(ctx, c, original, tc.model)
			if tc.deny != "" {
				var denied *OpenAITurnAdmissionError
				require.ErrorAs(t, err, &denied)
				require.Equal(t, tc.deny, denied.Reason)
				return
			}
			if !tc.retry {
				require.NoError(t, err)
				require.Zero(t, repo.reads, "ordinary failover does not wait for the token service")
				return
			}
			var retry *UpstreamFailoverError
			require.ErrorAs(t, err, &retry)
			require.True(t, IsRecoveredOpenAIHandshake(retry))
			require.True(t, retry.SameAccountRetryOnly())
			require.Equal(t, 1, retry.SameAccountRetryMax)
			pinned := WithOpenAISameAccountRetry(ctx, original.ID, retry)
			require.NoError(t, checkOpenAIRecoveredHandshake(pinned, c, 7, token))
			require.Error(t, checkOpenAIRecoveredHandshake(pinned, c, 8, token))
			require.Error(t, checkOpenAIRecoveredHandshake(pinned, c, 7, "rejected"))
			require.NoError(t, s.openAIWSRecoveredHandshakeRetry(pinned, c, original, tc.model), "at most one refresh")
			stale := fresh
			stale.Credentials = shallowCopyMap(fresh.Credentials)
			stale.Credentials["chatgpt_account_id"] = "other"
			repo.current = &stale
			_, err = s.AdmitOpenAITurn(pinned, c, &stale, tc.model)
			require.Error(t, err, "freshly reselected row cannot change owner before dispatch")
			retry.SameAccountRetryDeadline = time.Now().Add(-time.Second)
			expired := WithOpenAISameAccountRetry(ctx, original.ID, retry)
			require.Error(t, checkOpenAIRecoveredHandshake(expired, c, 7, token))
		})
	}
}

func TestOpenAIWSHandshakeSyncRefreshCallerDeadline(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		original := &Account{ID: 7, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, Credentials: map[string]any{"refresh_token": "fixture", "access_token": "rejected"}}
		repo := &handshakeRefreshRepo{current: original, stall: make(chan struct{}), entered: make(chan struct{})}
		defer close(repo.stall)
		provider := NewOpenAITokenProvider(repo, nil, nil)
		provider.SetRefreshAPI(NewOAuthRefreshAPI(repo, nil), &refreshAPIExecutorStub{})
		s := &OpenAIGatewayService{accountRepo: repo, openAITokenProvider: provider, cfg: &config.Config{}}
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		deadline := time.Now().Add(50 * time.Millisecond)
		client, cancel := context.WithDeadline(context.Background(), deadline)
		defer cancel()
		c.Request = httptest.NewRequestWithContext(client, "GET", "/v1/responses", nil)
		ctx := WithOpenAIHandshakeRefreshSelection(context.Background(), OpenAIAccountScheduleDecision{SelectedAccountID: 7, StickyPreviousHit: true}, "gpt-6-luna", true)
		ctx = withOpenAIRejectedAccessToken(ctx, "rejected")
		done := make(chan error, 1)
		go func() { done <- s.openAIWSRecoveredHandshakeRetry(ctx, c, original, "gpt-6-luna") }()
		<-repo.entered
		synctest.Wait()
		require.Empty(t, done, "request must join the in-flight refresh")
		select {
		case err := <-done:
			require.NoError(t, err, "timeout must not issue a redial permit")
			require.Equal(t, deadline, time.Now(), "request must return at the original client deadline while persistence is blocked")
		case <-time.After(time.Second):
			t.Fatal("client remained blocked past its deadline")
		}
	})
}

type handshakeRotationDialer struct {
	*wsSSETestDialer
	repo          *handshakeRefreshRepo
	rotated       *Account
	authorization []string
}

func (d *handshakeRotationDialer) Dial(ctx context.Context, endpoint string, headers http.Header, proxy string) (openAIWSClientConn, int, http.Header, error) {
	d.authorization = append(d.authorization, headers.Get("Authorization"))
	if len(d.authorization) == 1 {
		// A background rotation finishes while the old bearer is on the wire.
		d.repo.current = d.rotated
		return nil, http.StatusUnauthorized, nil, &openAIWSHandshakeError{Body: []byte(`{"error":{"code":"token_expired","message":"expired"}}`), Err: errors.New("upgrade rejected")}
	}
	return d.wsSSETestDialer.Dial(ctx, endpoint, headers, proxy)
}

func TestOpenAIWSHandshakeSyncRefreshAcceleratedRedial(t *testing.T) {
	account := wsSSETestAccount()
	account.Credentials["refresh_token"] = "fixture"
	account.Credentials["expires_at"] = time.Now().Add(48 * time.Hour).Format(time.RFC3339)
	account.Credentials["chatgpt_account_id"] = "workspace"
	account.Credentials["chatgpt_user_id"] = "user"
	fresh := *account
	fresh.Credentials = shallowCopyMap(account.Credentials)
	fresh.Credentials["access_token"] = reauthTestJWT(map[string]any{"https://api.openai.com/auth": map[string]any{"chatgpt_account_id": "workspace", "chatgpt_user_id": "user"}})
	repo := &handshakeRefreshRepo{current: account, pool: []Account{*account}}
	final := &openAIWSCaptureConn{events: [][]byte{[]byte(`{"type":"response.completed","response":{"id":"resp_rotated","model":"gpt-5.1","usage":{"input_tokens":7,"output_tokens":2}}}`)}}
	inner := &wsSSETestDialer{conn: final}
	dialer := &handshakeRotationDialer{wsSSETestDialer: inner, repo: repo, rotated: &fresh}
	svc := wsSSETestService(t, inner, &httpUpstreamRecorder{})
	svc.openaiWSPool.setClientDialerForTest(dialer)
	svc.accountRepo = repo
	svc.openAITokenProvider = NewOpenAITokenProvider(repo, nil, nil)
	svc.openAITokenProvider.SetRefreshAPI(NewOAuthRefreshAPI(repo, nil), &refreshAPIExecutorStub{})
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	SetOpenAIClientTransport(c, OpenAIClientTransportHTTP)
	c.Set("api_key", &APIKey{})
	ctx := WithOpenAIHandshakeRefreshSelection(c.Request.Context(), OpenAIAccountScheduleDecision{SelectedAccountID: account.ID, CandidateCount: 1}, "gpt-5.1", true)
	result, err := svc.Forward(ctx, c, account, []byte(wsSSETestRequest))
	var retry *UpstreamFailoverError
	require.Nil(t, result)
	require.ErrorAs(t, err, &retry)
	require.True(t, IsRecoveredOpenAIHandshake(retry))
	require.False(t, c.Writer.Written())
	ctx = WithOpenAISameAccountRetry(ctx, account.ID, retry)
	result, err = svc.Forward(ctx, c, &fresh, []byte(wsSSETestRequest))
	require.NoError(t, err)
	require.Equal(t, []string{"Bearer " + account.GetOpenAIAccessToken(), "Bearer " + fresh.GetOpenAIAccessToken()}, dialer.authorization)
	require.Equal(t, 7, result.Usage.InputTokens)
	require.Equal(t, 2, result.Usage.OutputTokens)
	final.mu.Lock()
	defer final.mu.Unlock()
	require.Len(t, final.writes, 1)
}
