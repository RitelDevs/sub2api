//go:build unit

package service

import (
	"context"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type ritelPrewriteAfterMissCache struct {
	*schedulerTestGatewayCache
	key      string
	inserted bool
}

func (cache *ritelPrewriteAfterMissCache) GetSessionAccountID(ctx context.Context, groupID int64, sessionHash string) (int64, error) {
	accountID, err := cache.schedulerTestGatewayCache.GetSessionAccountID(ctx, groupID, sessionHash)
	if sessionHash == cache.key && err == ErrStickySessionNotFound && !cache.inserted {
		cache.sessionBindings[sessionHash] = 102
		cache.inserted = true
	}
	return accountID, err
}

func TestOpenAIRitelSessionBoundaryFullTable(test *testing.T) {
	for _, mode := range []string{"unweighted", "weighted"} {
		for _, occupancy := range []string{"inflight", "idle_20_minutes"} {
			test.Run(mode+"/"+occupancy, func(test *testing.T) {
				now := time.Unix(1700000000, 0)
				request := ritelSelectionRequest(mode == "weighted")
				scheduler, _ := ritelSelectionScheduler(ritelSelectionAccounts(), 102, schedulerTestConcurrencyCache{})
				sessions := &scheduler.service.ritelSessions
				sessions.clock = func() time.Time { return now }
				sessions.branches = make(map[ritelBranch]*ritelActivity, ritelSessionLimit)
				occupants := make([]ritelActivity, ritelSessionLimit)
				branchAt := func(index int) ritelBranch {
					return ritelBranch{groupID: *request.GroupID, execution: "occupied-" + strconv.Itoa(index)}
				}
				for index := range occupants {
					activity := &occupants[index]
					activity.idleSince = now.Add(-20 * time.Minute)
					activity.started, activity.committed = 1, 1
					activity.apiID, activity.model = 102, request.RequestedModel
					if occupancy == "inflight" {
						activity.started++
						activity.inflight = 1
					}
					sessions.branches[branchAt(index)] = activity
				}
				turn := &OpenAIRitelSessionTurn{sessions: sessions, groupID: *request.GroupID, model: request.RequestedModel, transport: "http"}
				sessions.begin(turn, ritelBranch{groupID: *request.GroupID, execution: "new-branch"})
				defer turn.Finish(nil, false)
				if occupancy == "inflight" {
					for index := range occupants {
						if sessions.branches[branchAt(index)] != &occupants[index] || occupants[index].inflight != 1 {
							test.Fatalf("inflight branch %d was displaced", index)
						}
					}
				}
				selection, _, err := scheduler.Select(turn.Context(context.Background()), request)
				require.NoError(test, err)
				require.NotNil(test, selection)
				require.True(test, selection.Acquired)
				defer selection.ReleaseFunc()
				require.Equal(test, int64(101), selection.Account.ID)
			})
		}
	}
}

func TestOpenAIRitelSessionBoundaryStickyRead(test *testing.T) {
	for _, mode := range []string{"unweighted", "weighted"} {
		for _, scenario := range []struct {
			name        string
			expired     bool
			oauthSticky bool
			apiOnly     bool
			wantID      int64
		}{
			{name: "prewrite_after_miss", wantID: 101},
			{name: "expired_prewrite_after_miss", expired: true, wantID: 101},
			{name: "prewrite_without_eligible_oauth", apiOnly: true, wantID: 102},
			{name: "ordinary_oauth_sticky", oauthSticky: true, wantID: 101},
		} {
			test.Run(mode+"/"+scenario.name, func(test *testing.T) {
				request := ritelSelectionRequest(mode == "weighted")
				accounts := ritelSelectionAccounts()
				if scenario.apiOnly {
					accounts = accounts[1:]
				}
				var stickyID int64
				if scenario.oauthSticky {
					stickyID = 101
				}
				scheduler, cache := ritelSelectionScheduler(accounts, stickyID, schedulerTestConcurrencyCache{})
				prewrite := &ritelPrewriteAfterMissCache{schedulerTestGatewayCache: cache, key: "openai:" + request.SessionHash}
				scheduler.service.cache = prewrite
				sessions := &scheduler.service.ritelSessions
				branch := ritelBranch{groupID: *request.GroupID, execution: "sticky-read"}
				if scenario.expired {
					sessions.branches = map[ritelBranch]*ritelActivity{branch: {
						started: 1, committed: 1, idleSince: time.Now().Add(-20 * time.Minute), apiID: 102, model: request.RequestedModel,
					}}
				}
				turn := &OpenAIRitelSessionTurn{sessions: sessions, groupID: *request.GroupID, model: request.RequestedModel, transport: "http"}
				sessions.begin(turn, branch)
				defer turn.Finish(nil, false)
				selection, decision, err := scheduler.Select(turn.Context(context.Background()), request)
				require.NoError(test, err)
				require.NotNil(test, selection)
				require.True(test, selection.Acquired)
				defer selection.ReleaseFunc()
				require.Equal(test, scenario.wantID, selection.Account.ID)
				if scenario.oauthSticky {
					require.True(test, decision.StickySessionHit)
				} else {
					require.True(test, prewrite.inserted)
				}
			})
		}
	}
}

func TestOpenAIRitelSessionBoundaryParallelStreams(test *testing.T) {
	for _, mode := range []string{"unweighted", "weighted"} {
		for _, transport := range []string{"http", "ws"} {
			test.Run(mode+"/"+transport, func(test *testing.T) {
				fixture := newRitelSessionFixture()
				request := ritelSelectionRequest(mode == "weighted")
				scheduler, _ := ritelSelectionScheduler(ritelSelectionAccounts(), 102, schedulerTestConcurrencyCache{})
				fixture.gateway = scheduler.service
				fixture.request = request
				fixture.payload = []byte(`{"stream_id":"first","input":"fixture"}`)
				ritelComplete(fixture.start(transport), 102)
				fixture.payload = []byte(`{"stream_id":"second","input":"fixture"}`)
				ctx := WithOpenAIWSHandshakeClientSource(context.Background(), fixture.payload)
				ctx, turn := scheduler.service.BeginOpenAIRitelSession(ctx, fixture.client, fixture.payload, 920391, *request.GroupID, request.RequestedModel, transport)
				require.NotNil(test, turn)
				defer turn.Finish(nil, false)
				require.Equal(test, openAIWSAccountBound, openAIWSPayloadPortability(fixture.payload))
				require.Equal(test, openAIWSAccountBound, ctx.Value(openAIWSPortabilityClientSourceKey{}))
				selection, _, err := scheduler.Select(ctx, request)
				require.NoError(test, err)
				require.NotNil(test, selection)
				defer selection.ReleaseFunc()
				require.Equal(test, int64(101), selection.Account.ID)
				request.StickyAccountID = 102
				_, skip := scheduler.prepareRitelSessionSelection(ctx, &request)
				require.True(test, skip)
				require.Zero(test, request.StickyAccountID)
				fixture.payload = []byte(`{"stream_id":"first","input":"fixture"}`)
				original := fixture.start(transport)
				fixture.prefer(test, original, 102, false)
				original.Finish(nil, false)
			})
		}
	}
}

func TestOpenAIRitelSessionBoundaryStreamGuards(test *testing.T) {
	fixture := newRitelSessionFixture()
	for _, raw := range []string{
		`{"stream_id":"one","input":"fixture","previous_response_id":"resp_fixture"}`,
		`{"stream_id":"one","input":"fixture","conversation":"bound"}`,
		`{"stream_id":"one","input":"fixture","unknown":true}`,
		`{"stream_id":"one","input":[{"type":"item_reference","id":"item_demo"}]}`,
	} {
		fixture.payload = []byte(raw)
		turn := fixture.start("ws")
		require.NotNil(test, turn)
		fixture.prefer(test, turn, 0, false)
		turn.Finish(nil, false)
	}
	for _, raw := range []string{`{"stream_id":"a","stream_id":"b","input":"fixture"}`, `{"stream_id":" a ","input":"fixture"}`} {
		fixture.payload = []byte(raw)
		require.Nil(test, fixture.start("http"))
	}
}
