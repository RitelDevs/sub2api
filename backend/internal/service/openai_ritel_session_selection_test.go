package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

const ritelSelectionModel = "gpt-6-astra"

func ritelSelectionAccounts() []Account {
	return []Account{
		{ID: 101, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, GroupIDs: []int64{1}, Concurrency: 1,
			Credentials: map[string]any{"plan_type": "plus"}},
		{ID: 102, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true, GroupIDs: []int64{1}, Concurrency: 1,
			Credentials: map[string]any{"model_mapping": map[string]any{ritelSelectionModel: ritelSelectionModel}},
			Extra:       map[string]any{"openai_responses_supported": true}},
	}
}

func ritelSelectionRequest(weighted bool) OpenAIAccountScheduleRequest {
	groupID := int64(1)
	return OpenAIAccountScheduleRequest{
		GroupID: &groupID, Platform: PlatformOpenAI, RequestedModel: ritelSelectionModel, SessionHash: "selection-test",
		RequiredCapability: OpenAIEndpointCapabilityChatCompletions, SubscriptionPriority: true, StickyWeighted: weighted,
		UseUpstreamTokenCost: true, InboundEndpoint: "/v1/responses",
	}
}

func ritelSelectionContext(ctx context.Context, preferredID int64, expired bool) context.Context {
	return withOpenAIRitelSessionTurn(ctx, &OpenAIRitelSessionTurn{
		preferredID: preferredID, expired: expired, groupID: 1, model: ritelSelectionModel,
	})
}

func ritelSelectionScheduler(accounts []Account, stickyID int64, slots schedulerTestConcurrencyCache) (*defaultOpenAIAccountScheduler, *schedulerTestGatewayCache) {
	cache := &schedulerTestGatewayCache{sessionBindings: map[string]int64{}}
	if stickyID > 0 {
		cache.sessionBindings["openai:selection-test"] = stickyID
	}
	gateway := &OpenAIGatewayService{
		cfg:                newSchedulerTestSubscriptionPriorityConfig(),
		accountRepo:        schedulerGroupAwareOpenAIAccountRepo{schedulerTestOpenAIAccountRepo{accounts: accounts}},
		cache:              cache,
		concurrencyService: NewConcurrencyService(slots),
	}
	return &defaultOpenAIAccountScheduler{service: gateway, stats: newOpenAIAccountRuntimeStats()}, cache
}

func TestOpenAIRitelSessionSelectionPriority(t *testing.T) {
	for _, mode := range []string{"unweighted", "weighted"} {
		for _, test := range []struct {
			name        string
			preferredID int64
			stickyID    int64
			expired     bool
			busy        int64
			wantID      int64
			acquires    []int64
		}{
			{"confirmed takeover", 102, 0, false, 0, 102, []int64{102}},
			{"confirmed with old API sticky", 102, 102, false, 0, 102, []int64{102}},
			{"confirmed branch overrides different soft sticky", 102, 101, false, 0, 102, []int64{102}},
			{"expired", 102, 102, true, 0, 101, []int64{101}},
			{"no success for branch", 0, 102, true, 0, 101, []int64{101}},
			{"no proof keeps OAuth", 0, 101, true, 0, 101, []int64{101}},
			{"expired can still fall back to API", 102, 102, true, 101, 102, []int64{101, 101, 102}},
			{"preferred loses slot race", 102, 102, false, 102, 101, []int64{102, 101}},
			{"unknown API", 999, 0, false, 0, 101, []int64{101}},
		} {
			t.Run(mode+"/"+test.name, func(t *testing.T) {
				var acquired, released []int64
				slots := schedulerTestConcurrencyCache{acquiredIDs: &acquired, releasedIDs: &released, acquireResults: map[int64]bool{test.busy: false}}
				scheduler, cache := ritelSelectionScheduler(ritelSelectionAccounts(), test.stickyID, slots)
				ctx := ritelSelectionContext(context.Background(), test.preferredID, test.expired)
				selection, _, err := scheduler.Select(ctx, ritelSelectionRequest(mode == "weighted"))
				require.NoError(t, err)
				require.NotNil(t, selection)
				require.True(t, selection.Acquired)
				require.Nil(t, selection.WaitPlan)
				require.Equal(t, test.wantID, selection.Account.ID)
				require.Equal(t, test.acquires, acquired)
				require.Empty(t, cache.deletedSessions)
				selection.ReleaseFunc()
				require.Equal(t, []int64{test.wantID}, released)
			})
		}
	}
}

func TestOpenAIRitelSessionSelectionUsesEligiblePool(t *testing.T) {
	for _, mode := range []string{"full", "excluded", "restricted key", "group removed", "inactive", "paused", "quota", "wrong mapping", "responses unsupported", "profit veto", "BPS first"} {
		t.Run(mode, func(t *testing.T) {
			accounts := ritelSelectionAccounts()
			preferred := &accounts[1]
			var acquired []int64
			slots := schedulerTestConcurrencyCache{acquiredIDs: &acquired}
			request := ritelSelectionRequest(false)
			ctx := context.Background()
			switch mode {
			case "full":
				slots.loadMap = map[int64]*AccountLoadInfo{102: {AccountID: 102, CurrentConcurrency: 1, LoadRate: 100}}
			case "excluded":
				request.ExcludedIDs = map[int64]struct{}{102: {}}
			case "restricted key":
				ctx = WithAPIKeyGroupConstraint(ctx, &APIKey{AllowedAccountIDs: []int64{101}})
			case "group removed":
				preferred.GroupIDs = []int64{2}
			case "inactive":
				preferred.Status = StatusDisabled
			case "paused":
				preferred.Schedulable = false
			case "quota":
				deadline := time.Now().Add(time.Hour)
				preferred.RateLimitResetAt = &deadline
			case "wrong mapping":
				preferred.Credentials["model_mapping"] = map[string]any{ritelSelectionModel: "gpt-6-luna"}
			case "responses unsupported":
				preferred.Extra["openai_responses_supported"] = false
			case "profit veto":
				profitControlTestAccountWithRate(preferred, 2)
				profitControlTestAccountWithRate(&accounts[0], 0.2)
				ctx = profitControlTestCtx(profitControlTestGroup(1, 0.3, 0))
			case "BPS first":
				accounts[0].Extra = map[string]any{"openai_excel_bps": true}
			}
			scheduler, _ := ritelSelectionScheduler(accounts, 0, slots)
			if mode == "profit veto" {
				ctx = scheduler.service.withOpenAIProfitControlGate(ctx, request.GroupID)
			}
			ctx = ritelSelectionContext(ctx, 102, false)
			selection, _, err := scheduler.Select(ctx, request)
			require.NoError(t, err)
			require.NotNil(t, selection)
			require.True(t, selection.Acquired)
			require.Equal(t, int64(101), selection.Account.ID)
			require.Equal(t, []int64{101}, acquired)
			selection.ReleaseFunc()
		})
	}
}

func TestOpenAIRitelSessionSelectionRechecksFreshIdentity(t *testing.T) {
	for _, mode := range []string{"model moved", "group removed", "response support lost", "paused"} {
		t.Run(mode, func(t *testing.T) {
			stale, latest := ritelSelectionAccounts(), ritelSelectionAccounts()
			switch mode {
			case "model moved":
				latest[1].Credentials["model_mapping"] = map[string]any{ritelSelectionModel: "gpt-6-luna"}
			case "group removed":
				latest[1].GroupIDs = []int64{2}
			case "response support lost":
				latest[1].Extra["openai_responses_supported"] = false
			case "paused":
				latest[1].Schedulable = false
			}
			var acquired, released []int64
			scheduler, cache := ritelSelectionScheduler(latest, 0, schedulerTestConcurrencyCache{acquiredIDs: &acquired, releasedIDs: &released})
			scheduler.service.schedulerSnapshot = &SchedulerSnapshotService{cache: &openAISnapshotCacheStub{
				snapshotAccounts: []*Account{&stale[0], &stale[1]},
				accountsByID:     map[int64]*Account{101: &stale[0], 102: &stale[1]},
			}}
			ctx := ritelSelectionContext(context.Background(), 102, false)
			selection, _, err := scheduler.Select(ctx, ritelSelectionRequest(true))
			require.NoError(t, err)
			require.NotNil(t, selection)
			require.Equal(t, int64(101), selection.Account.ID)
			require.Equal(t, []int64{102, 101}, acquired)
			require.Equal(t, []int64{102}, released)
			require.Equal(t, int64(101), cache.sessionBindings["openai:selection-test"])
			selection.ReleaseFunc()
		})
	}
}

func TestOpenAIRitelSessionSelectionPreservesOwnership(t *testing.T) {
	for _, mode := range []string{"no turn", "disabled", "strict", "agent owner", "previous", "guardian", "retry", "route escape", "compact", "native compact", "image", "protected", "encrypted"} {
		t.Run(mode, func(t *testing.T) {
			scheduler, cache := ritelSelectionScheduler(ritelSelectionAccounts(), 102, schedulerTestConcurrencyCache{})
			request := ritelSelectionRequest(false)
			request.StickyAccountID = 102
			ctx := ritelSelectionContext(context.Background(), 102, true)
			switch mode {
			case "no turn":
				ctx = context.Background()
			case "disabled":
				request.SubscriptionPriority = false
			case "strict":
				request.StrictSessionAffinity = true
			case "agent owner":
				ctx = context.WithValue(ctx, openAIAgentRecoveryContextKey{}, &openAIAgentRecoveryRequest{owner: &openAIAgentRecoveryBinding{accountID: 102}})
			case "previous":
				request.PreviousResponseID = "resp_test"
			case "guardian":
				request.GuardianParentAccountID = 102
			case "retry":
				ctx = WithOpenAISameAccountRetry(ctx, 102, &UpstreamFailoverError{RetryableOnSameAccount: true})
			case "route escape":
				ctx = WithOpenAIRoute429PreferAPI(ctx, true)
			case "compact":
				request.RequireCompact = true
			case "native compact":
				request.RequiredCapability = OpenAIEndpointCapabilityResponsesCompact
			case "image":
				request.RequiredImageCapability = OpenAIImagesCapabilityBasic
			case "protected":
				request.PreserveStickyBinding = true
			case "encrypted":
				request.EncryptedReasoning = true
			}
			attempt, skip := scheduler.prepareRitelSessionSelection(ctx, &request)
			require.Nil(t, attempt)
			require.False(t, skip)
			require.Equal(t, int64(102), request.StickyAccountID)
			require.Equal(t, int64(102), cache.sessionBindings["openai:selection-test"])
			require.Empty(t, cache.deletedSessions)
		})
	}
}

func TestOpenAIRitelSessionSelectionWSTransport(t *testing.T) {
	for _, transport := range []OpenAIUpstreamTransport{OpenAIUpstreamTransportResponsesWebsocketV2Ingress, OpenAIUpstreamTransportResponsesSharedIngress} {
		for _, mode := range []string{OpenAIWSIngressModeCtxPool, OpenAIWSIngressModeHTTPBridge, OpenAIWSIngressModeOff} {
			t.Run(string(transport)+"/"+mode, func(t *testing.T) {
				accounts := ritelSelectionAccounts()
				accounts[0].Extra = map[string]any{"openai_oauth_responses_websockets_v2_mode": OpenAIWSIngressModeCtxPool}
				accounts[1].Extra["openai_apikey_responses_websockets_v2_mode"] = mode
				var acquired []int64
				scheduler, _ := ritelSelectionScheduler(accounts, 0, schedulerTestConcurrencyCache{acquiredIDs: &acquired})
				scheduler.service.cfg = newSchedulerTestOpenAIWSV2Config()
				scheduler.service.cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
				scheduler.service.cfg.Gateway.OpenAIWS.SharedResponsesAccountPool = transport == OpenAIUpstreamTransportResponsesSharedIngress
				scheduler.service.cfg.Gateway.OpenAIWS.HTTPBridgeEnabled = true
				request := ritelSelectionRequest(false)
				request.RequiredTransport = transport
				ctx := ritelSelectionContext(context.Background(), 102, false)
				selection, _, err := scheduler.Select(ctx, request)
				require.NoError(t, err)
				require.NotNil(t, selection)
				wantID := int64(101)
				if mode == OpenAIWSIngressModeCtxPool {
					wantID = 102
				}
				require.Equal(t, wantID, selection.Account.ID)
				require.Equal(t, []int64{wantID}, acquired)
				selection.ReleaseFunc()
			})
		}
	}
}
