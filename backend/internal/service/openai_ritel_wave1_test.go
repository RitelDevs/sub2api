//go:build unit

package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type wave1RPMCacheStub struct {
	counts map[int64]int
}

func (c *wave1RPMCacheStub) IncrementRPM(_ context.Context, accountID int64) (int, error) {
	if c.counts == nil {
		c.counts = map[int64]int{}
	}
	c.counts[accountID]++
	return c.counts[accountID], nil
}

func (c *wave1RPMCacheStub) GetRPM(_ context.Context, accountID int64) (int, error) {
	return c.counts[accountID], nil
}

func (c *wave1RPMCacheStub) GetRPMBatch(_ context.Context, accountIDs []int64) (map[int64]int, error) {
	out := make(map[int64]int, len(accountIDs))
	for _, id := range accountIDs {
		out[id] = c.counts[id]
	}
	return out, nil
}

func TestOpenAIWave1KeepaliveDecoupling(t *testing.T) {
	t.Parallel()
	gin.SetMode(gin.TestMode)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

	require.False(t, OpenAIStreamSemanticOutputStarted(c))
	require.Equal(t, -1, OpenAICompactKeepaliveAdjustedWrittenSize(c))

	// Emitting wait keepalive comments commits HTTP 200 (c.Writer.Written() == true)
	// but must NOT count as semantic model output once accounted via RecordOpenAIStreamKeepaliveBytes.
	c.Header("Content-Type", "text/event-stream")
	n, err := c.Writer.WriteString(":\n\n")
	require.NoError(t, err)
	RecordOpenAIStreamKeepaliveBytes(c, n)

	require.True(t, c.Writer.Written())
	require.Equal(t, -1, OpenAICompactKeepaliveAdjustedWrittenSize(c))
	require.False(t, OpenAIStreamSemanticOutputStarted(c))

	// Writing a single semantic byte flips OpenAIStreamSemanticOutputStarted to true.
	_, err = c.Writer.WriteString("data: {}\n\n")
	require.NoError(t, err)
	require.True(t, OpenAIStreamSemanticOutputStarted(c))
	require.Greater(t, OpenAICompactKeepaliveAdjustedWrittenSize(c), 0)
}

func TestOpenAIWave1IsRouteRateLimitExceededBody(t *testing.T) {
	t.Parallel()

	require.True(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error","message":"Rate limit exceeded"}}`)))
	require.True(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"detail":"Rate limit exceeded","error":{"code":"route_rate_limit_exceeded","message":"Rate limit exceeded"}}`)))

	// Reject non-matching codes, extra usage fields, non-string detail, or ambiguous JSON.
	require.False(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"error":{"code":"rate_limit_exceeded","message":"Rate limit exceeded"}}`)))
	require.False(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"error":{"code":"other_error","message":"route_rate_limit_exceeded"}}`)))
	require.False(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"error":{"code":"route_rate_limit_exceeded"},"usage":{"input_tokens":0}}`)))
	require.False(t, IsOpenAIRouteRateLimitExceededBody([]byte(`{"detail":{"usage":1},"error":{"code":"route_rate_limit_exceeded"}}`)))
	require.False(t, IsOpenAIRouteRateLimitExceededBody(nil))
}

func TestOpenAIWave1SpilloverStressedOAuthToAPI(t *testing.T) {
	t.Parallel()

	rpm := &wave1RPMCacheStub{counts: map[int64]int{1: 100, 2: 155}}
	svc := &OpenAIGatewayService{rpmCache: rpm}

	healthyOAuth := &Account{
		ID: 1, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"plan_type": "business_premium"},
		Extra:       map[string]any{"base_rpm": 200},
	}
	stressedOAuth := &Account{
		ID: 2, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"plan_type": "business_premium"},
		Extra:       map[string]any{"base_rpm": 200},
	}
	sameModelAPI := &Account{
		ID: 352, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"model_mapping": map[string]any{"gpt-6.3-astra": "gpt-6.3-astra"}},
		Extra:       map[string]any{"openai_responses_supported": true},
	}
	wrongModelAPI := &Account{
		ID: 326, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"model_mapping": map[string]any{"gpt-6-luna": "gpt-6-luna"}, OpenAIModelMappingModeKey: "whitelist"},
		Extra:       map[string]any{"openai_responses_supported": true},
	}
	noResponsesAPI := &Account{
		ID: 399, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"model_mapping": map[string]any{"gpt-6.3-astra": "gpt-6.3-astra"}},
		Extra:       map[string]any{"openai_responses_supported": false},
	}

	req := OpenAIAccountScheduleRequest{
		Platform:             PlatformOpenAI,
		RequestedModel:       "gpt-6.3-astra",
		SubscriptionPriority: true,
	}

	// 1. Mixed pool (one healthy OAuth + one stressed OAuth): stay OAuth-first (nil).
	got := svc.selectSpilloverOpenAIAPIAccounts(context.Background(), req, []*Account{healthyOAuth, stressedOAuth}, []*Account{sameModelAPI})
	require.Nil(t, got)

	// 2. All eligible OAuth stressed (>=75% RPM = 155/200) + same-model API exists -> spillover to sameModelAPI only.
	got = svc.selectSpilloverOpenAIAPIAccounts(context.Background(), req, []*Account{stressedOAuth}, []*Account{wrongModelAPI, noResponsesAPI, sameModelAPI})
	require.Len(t, got, 1)
	require.Equal(t, int64(352), got[0].ID)

	// 3. Sticky existing session stays on OAuth proactively (protects warm cache).
	stickyReq := req
	stickyReq.StickyAccountID = 2
	stickyReq.StickyWeighted = true
	require.Nil(t, svc.selectSpilloverOpenAIAPIAccounts(context.Background(), stickyReq, []*Account{stressedOAuth}, []*Account{sameModelAPI}))

	// 4. Non-movable strict / previous_response / compact requests never spill proactively.
	prevReq := req
	prevReq.PreviousResponseID = "resp_123"
	require.Nil(t, svc.selectSpilloverOpenAIAPIAccounts(context.Background(), prevReq, []*Account{stressedOAuth}, []*Account{sameModelAPI}))

	// 5. Explicit single-attempt route-429 API escape context prefers same-model API even when another OAuth is healthy.
	escapeCtx := WithOpenAIRoute429PreferAPI(context.Background(), true)
	got = svc.selectSpilloverOpenAIAPIAccounts(escapeCtx, req, []*Account{healthyOAuth}, []*Account{sameModelAPI})
	require.Len(t, got, 1)
	require.Equal(t, int64(352), got[0].ID)

	// 6. Repeated transient 429 burst (>=2 in 60s) triggers spillover even below 75% RPM, and clears on success.
	rpm.counts[1] = 20
	svc.recordOpenAIOAuthTransient429Burst(healthyOAuth)
	require.Nil(t, svc.selectSpilloverOpenAIAPIAccounts(context.Background(), req, []*Account{healthyOAuth}, []*Account{sameModelAPI}))
	svc.recordOpenAIOAuthTransient429Burst(healthyOAuth)
	got = svc.selectSpilloverOpenAIAPIAccounts(context.Background(), req, []*Account{healthyOAuth}, []*Account{sameModelAPI})
	require.Len(t, got, 1)
	require.Equal(t, int64(352), got[0].ID)
	svc.clearOpenAIOAuthTransient429Burst(healthyOAuth.ID)
	require.Nil(t, svc.selectSpilloverOpenAIAPIAccounts(context.Background(), req, []*Account{healthyOAuth}, []*Account{sameModelAPI}))
}

func TestOpenAIWave1RecheckSameAccountRetryOwner(t *testing.T) {
	t.Parallel()

	rpm := &wave1RPMCacheStub{counts: map[int64]int{403: 159}}
	svc := &OpenAIGatewayService{rpmCache: rpm}
	acc := &Account{
		ID: 403, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{"plan_type": "business_premium", "model_mapping": map[string]any{"gpt-6.3-astra": "gpt-6.3-astra"}},
		Extra:       map[string]any{"base_rpm": 200},
		GroupIDs:    []int64{3},
	}
	groupID := int64(3)
	pinnedCtx := WithOpenAISameAccountRetry(context.Background(), acc.ID, &UpstreamFailoverError{
		RetryableOnSameAccount:   true,
		SameAccountRetryDeadline: time.Now().Add(time.Minute),
	})

	require.True(t, svc.RecheckOpenAISameAccountRetryOwner(pinnedCtx, &groupID, acc, "gpt-6.3-astra"))

	// Crossing 80% RPM (160/200) makes the retry owner inadmissible before re-entering SelectAccount.
	rpm.counts[403] = 160
	require.False(t, svc.RecheckOpenAISameAccountRetryOwner(pinnedCtx, &groupID, acc, "gpt-6.3-astra"))

	// Expired deadline also fails recheck even when RPM is low.
	rpm.counts[403] = 10
	expiredCtx := WithOpenAISameAccountRetry(context.Background(), acc.ID, &UpstreamFailoverError{
		RetryableOnSameAccount:   true,
		SameAccountRetryDeadline: time.Now().Add(-time.Second),
	})
	require.False(t, svc.RecheckOpenAISameAccountRetryOwner(expiredCtx, &groupID, acc, "gpt-6.3-astra"))
}

func TestOpsAlertEvaluatorWave1PoolAndBalanceMetrics(t *testing.T) {
	t.Parallel()

	groupID := int64(3)
	opsSvc := &OpsService{
		getAccountAvailability: func(_ context.Context, _ string, _ *int64) (*OpsAccountAvailability, error) {
			return &OpsAccountAvailability{
				Group: &GroupAvailability{GroupID: groupID, TotalAccounts: 6, AvailableCount: 3},
				Accounts: map[int64]*AccountAvailability{
					408: {AccountID: 408, AccountType: AccountTypeOAuth, IsAvailable: true},
					409: {AccountID: 409, AccountType: AccountTypeOAuth, IsAvailable: true},
					388: {AccountID: 388, AccountType: AccountTypeOAuth, HasError: true, ErrorMessage: "Token revoked (401)"},
					88:  {AccountID: 88, AccountType: AccountTypeOAuth, IsRateLimited: true},
					352: {AccountID: 352, AccountType: AccountTypeAPIKey, IsAvailable: true},
					354: {AccountID: 354, AccountType: AccountTypeAPIKey, HasError: true, ErrorMessage: UpstreamBalanceExhaustedError},
					172: {AccountID: 172, AccountType: AccountTypeAPIKey, HasError: true, ErrorMessage: "Access forbidden (403): Insufficient account balance | consecutive_403=3/3"},
				},
			}, nil
		},
	}
	eval := &OpsAlertEvaluatorService{opsService: opsSvc}

	now := time.Now().UTC()
	v, ok := eval.computeRuleMetric(context.Background(), &OpsAlertRule{MetricType: "oauth_available_accounts"}, nil, now.Add(-time.Minute), now, PlatformOpenAI, &groupID)
	require.True(t, ok)
	require.Equal(t, float64(2), v)

	v, ok = eval.computeRuleMetric(context.Background(), &OpsAlertRule{MetricType: "apikey_available_accounts"}, nil, now.Add(-time.Minute), now, PlatformOpenAI, &groupID)
	require.True(t, ok)
	require.Equal(t, float64(1), v)

	v, ok = eval.computeRuleMetric(context.Background(), &OpsAlertRule{MetricType: "apikey_balance_exhausted_count"}, nil, now.Add(-time.Minute), now, PlatformOpenAI, &groupID)
	require.True(t, ok)
	require.Equal(t, float64(2), v)
}
