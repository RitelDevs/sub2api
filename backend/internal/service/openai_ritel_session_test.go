//go:build unit

package service

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type ritelSessionFixture struct {
	now     time.Time
	gateway *OpenAIGatewayService
	client  *gin.Context
	request OpenAIAccountScheduleRequest
	payload []byte
}

func newRitelSessionFixture() *ritelSessionFixture {
	client, _ := gin.CreateTestContext(httptest.NewRecorder())
	client.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	client.Request.Header.Set("session-id", "session-private")
	client.Request.Header.Set("thread-id", "thread-private")
	group := int64(72)
	fixture := &ritelSessionFixture{
		now: time.Unix(1700000000, 0), gateway: &OpenAIGatewayService{cfg: &config.Config{}}, client: client,
		request: OpenAIAccountScheduleRequest{GroupID: &group, RequestedModel: "gpt-6.3-astra"},
		payload: []byte(`{"model":"gpt-6.3-astra","input":"plain-fixture"}`),
	}
	fixture.gateway.ritelSessions.clock = func() time.Time { return fixture.now }
	return fixture
}

func (fixture *ritelSessionFixture) start(transport string) *OpenAIRitelSessionTurn {
	_, turn := fixture.gateway.BeginOpenAIRitelSession(context.Background(), fixture.client, fixture.payload, 920391, *fixture.request.GroupID, fixture.request.RequestedModel, transport)
	return turn
}

func (fixture *ritelSessionFixture) prefer(test *testing.T, turn *OpenAIRitelSessionTurn, expected int64, expired bool) {
	test.Helper()
	accountID, isExpired := openAIRitelSessionPreference(turn.Context(context.Background()), fixture.request)
	require.Equal(test, expected, accountID)
	require.Equal(test, expired, isExpired)
}

func ritelComplete(turn *OpenAIRitelSessionTurn, accountID int64) {
	turn.Selected(&Account{Platform: PlatformOpenAI, ID: accountID, Type: AccountTypeAPIKey}, OpenAIAccountScheduleDecision{})
	turn.Finish(&OpenAIForwardResult{sessionDelivered: true, UpstreamTerminalEvent: "response.completed"}, true)
}

func TestOpenAIRitelSessionIdle(test *testing.T) {
	for _, elapsed := range []time.Duration{ritelAPIIdle - time.Second, ritelAPIIdle, ritelAPIIdle + time.Second} {
		test.Run(elapsed.String(), func(test *testing.T) {
			fixture := newRitelSessionFixture()
			ritelComplete(fixture.start("http"), 401)
			fixture.now = fixture.now.Add(elapsed)
			turn := fixture.start("ws")
			fixture.prefer(test, turn, 401, elapsed >= ritelAPIIdle)
			turn.Finish(nil, false)
			if elapsed >= ritelAPIIdle {
				next := fixture.start("http")
				fixture.prefer(test, next, 0, true)
				next.Finish(nil, false)
			}
		})
	}
}

func TestOpenAIRitelSessionLastInflightAndLateDelivery(test *testing.T) {
	fixture := newRitelSessionFixture()
	ritelComplete(fixture.start("http"), 401)
	older := fixture.start("ws")
	fixture.now = fixture.now.Add(90 * time.Minute)
	newer := fixture.start("http")
	fixture.prefer(test, newer, 401, false)
	ritelComplete(newer, 402)
	fixture.now = fixture.now.Add(20 * time.Minute)
	stillBusy := fixture.start("http")
	fixture.prefer(test, stillBusy, 402, false)
	stillBusy.Finish(nil, false)
	ritelComplete(older, 401)
	older.Finish(nil, false)
	fixture.now = fixture.now.Add(ritelAPIIdle - time.Second)
	next := fixture.start("ws")
	fixture.prefer(test, next, 402, false)
	next.Finish(nil, false)
	require.Zero(test, older.activity.inflight)
	fixture.now = fixture.now.Add(ritelAPIIdle)
	final := fixture.start("http")
	fixture.prefer(test, final, 402, true)
	final.Finish(nil, false)
}

func TestOpenAIRitelSessionParallelFinish(test *testing.T) {
	fixture := newRitelSessionFixture()
	var wait sync.WaitGroup
	for index := range 32 {
		turn := fixture.start("http")
		wait.Add(1)
		go func() {
			defer wait.Done()
			ritelComplete(turn, int64(500+index))
			turn.Finish(nil, false)
		}()
	}
	wait.Wait()
	turn := fixture.start("http")
	fixture.prefer(test, turn, 531, false)
	turn.Finish(nil, false)
	require.Zero(test, turn.activity.inflight)
}

func TestOpenAIRitelSessionInsufficientEvidence(test *testing.T) {
	fixture := newRitelSessionFixture()
	for _, invalid := range []*OpenAIForwardResult{nil, {}, {sessionDelivered: true, ClientDisconnect: true}, {sessionDelivered: true, streamReadIncomplete: true}, {sessionDelivered: true, UpstreamModel: "other"}, {sessionDelivered: true, UpstreamResponseModel: "gpt-6.2-sol"}, {sessionDelivered: true, AuthConnectionID: "managed"}} {
		turn := fixture.start("http")
		turn.Selected(&Account{ID: 401, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}, OpenAIAccountScheduleDecision{})
		turn.Finish(invalid, true)
	}
	turn := fixture.start("http")
	fixture.prefer(test, turn, 0, true)
	ritelComplete(turn, 401)
	fixture.client.Request.Header.Del("thread-id")
	require.Nil(test, fixture.start("http"))
	fixture.client.Request.Header.Set("thread-id", "thread-private")
	fixture.payload = []byte(`{"client_metadata":{"thread_id":"contradiction"}}`)
	require.Nil(test, fixture.start("http"))
	fixture.payload = []byte(`{"generate":false}`)
	require.Nil(test, fixture.start("ws"))
	fixture.payload = []byte(`{"input":[{"type":"compaction"}]}`)
	guarded := fixture.start("http")
	fixture.prefer(test, guarded, 0, false)
	guarded.Finish(nil, false)
}

func TestOpenAIRitelSessionTerminalAndIdentity(test *testing.T) {
	require.False(test, ritelTerminalIDKnown([]byte(`{"status":"completed"}`), "id", ""))
	require.False(test, ritelTerminalIDKnown([]byte(`{"response":{"status":"completed"}}`), "response.id", "resp_created"))
	require.False(test, ritelTerminalIDKnown([]byte(`{"response":{"id":"resp_other"}}`), "response.id", "resp_created"))
	require.True(test, ritelTerminalIDKnown([]byte(`{"response":{"id":"resp_created"}}`), "response.id", "resp_created"))
	fixture := newRitelSessionFixture()
	fixture.payload = []byte(`{"input":"test","client_metadata":{"session_id":"session-A"}}`)
	require.Nil(test, fixture.start("http"))
	fixture.client.Request.Header.Del("session-id")
	ritelComplete(fixture.start("http"), 403)
	fixture.payload = []byte(`{"input":"test","client_metadata":{"session_id":"session-B"}}`)
	other := fixture.start("http")
	fixture.prefer(test, other, 0, true)
	other.Finish(nil, false)
	fixture.payload = []byte(`{"input":"test","client_metadata":{"session_id":"session-A"}}`)
	scope, _ := resolveOpenAIWSExecutionScope(fixture.client, fixture.payload, 920391)
	fixture.gateway.getOpenAIWSStateStore().BindSessionConn(*fixture.request.GroupID, scope, "connection", time.Minute)
	bound := fixture.start("ws")
	fixture.request.StickyAccountID = 403
	fixture.prefer(test, bound, 0, false)
	bound.Finish(nil, false)
}

func TestOpenAIRitelSessionDiagnostics(test *testing.T) {
	fixture := newRitelSessionFixture()
	var output bytes.Buffer
	original := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&output, nil)))
	test.Cleanup(func() { slog.SetDefault(original) })
	ritelComplete(fixture.start("http"), 931237)
	require.Empty(test, output.String())
	fixture.gateway.cfg.Gateway.OpenAIScheduler.ContinuationDiagnostics = true
	first := fixture.start("http")
	ritelComplete(first, 931237)
	require.Equal(test, "unknown", first.diagnostic(true).change)
	second := fixture.start("ws")
	ctx := second.Context(context.Background())
	recordOpenAIRitelSessionSelection(ctx, "preferred_api_busy")
	recordOpenAIRitelSessionSelection(ctx, "private-untrusted-text")
	recordOpenAIRitelTrustedSource(ctx, 931237)
	ritelComplete(second, 812321)
	require.Equal(test, ritelContinuationDiagnostic{"changed", "different", "preferred_api_busy", "unsafe"}, second.diagnostic(true))
	third := fixture.start("http")
	ritelComplete(third, 812321)
	require.Equal(test, ritelContinuationDiagnostic{"same", "unknown", "unknown", "portable"}, third.diagnostic(true))
	fixture.client.Request.Header.Del("thread-id")
	unknown := fixture.start("http")
	ritelComplete(unknown, 931237)
	require.Equal(test, ritelContinuationDiagnostic{"unknown", "unknown", "unknown", "unknown"}, unknown.diagnostic(true))
	for _, forbidden := range []string{"session-private", "thread-private", "plain-fixture", "private-untrusted-text", "gpt-6.3-astra", "931237", "812321", "920391"} {
		require.NotContains(test, output.String(), forbidden)
	}
	require.Contains(test, output.String(), `"account_change":"changed"`)
}
