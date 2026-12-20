//go:build unit

package service

import (
	"bytes"
	"context"
	"fmt"
	"runtime"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func ritelTransferFixture(user int64) *ritelSessionFixture {
	fixture := newRitelSessionFixture()
	key := &APIKey{ID: 920391, UserID: user, GroupID: fixture.request.GroupID}
	fixture.client.Set("api_key", key)
	SetOpenAIHTTPResponseOwner(fixture.client, user, key.ID)
	return fixture
}

func TestOpenAIRitelSessionHandoffTimeline(test *testing.T) {
	source := ritelTransferFixture(41)
	older := source.start("http")
	newer := source.start("ws")
	ritelComplete(newer, 402)
	source.now = source.now.Add(90 * time.Minute)
	_, err := source.gateway.ExportRitelSessionHandoff()
	require.Error(test, err)
	ritelComplete(older, 401)
	older.Finish(nil, false)
	last := source.now
	source.now = last.Add(13 * time.Minute)
	data, err := source.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	require.Len(test, data, 128)
	for _, text := range []string{"thread-private", "session-private", "plain-fixture", source.request.RequestedModel} {
		require.False(test, bytes.Contains(data, []byte(text)))
	}
	for _, seconds := range []int{899, 900, 901} {
		cold := ritelTransferFixture(41)
		cold.now = last.Add(time.Duration(seconds) * time.Second)
		count, err := cold.gateway.ImportRitelSessionHandoff(data)
		require.NoError(test, err)
		_, err = cold.gateway.ImportRitelSessionHandoff(data)
		require.Error(test, err)
		turn := cold.start("http")
		if seconds < 900 {
			require.Equal(test, 1, count)
			cold.prefer(test, turn, 402, false)
		} else {
			require.Zero(test, count)
			cold.prefer(test, turn, 0, true)
		}
		turn.Finish(nil, false)
		next := cold.start("http")
		cold.prefer(test, next, 0, true)
		next.Finish(nil, false)
	}
	second := ritelTransferFixture(41)
	second.now = last.Add(14 * time.Minute)
	_, err = second.gateway.ImportRitelSessionHandoff(data)
	require.NoError(test, err)
	reshared, err := second.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	third := ritelTransferFixture(41)
	third.now = last.Add(15 * time.Minute)
	count, err := third.gateway.ImportRitelSessionHandoff(reshared)
	require.NoError(test, err)
	require.Zero(test, count)
}

func TestOpenAIRitelSessionHandoffValidatedActivity(test *testing.T) {
	source := ritelTransferFixture(41)
	ritelComplete(source.start("http"), 104)
	data, err := source.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	cold := ritelTransferFixture(41)
	cold.now = source.now.Add(14 * time.Minute)
	count, err := cold.gateway.ImportRitelSessionHandoff(data)
	require.NoError(test, err)
	require.Equal(test, 1, count)
	long := cold.start("http")
	short := cold.start("ws")
	short.Selected(&Account{Platform: PlatformOpenAI, ID: 104, Type: AccountTypeAPIKey}, OpenAIAccountScheduleDecision{})
	short.Finish(nil, false)
	cold.now = cold.now.Add(time.Hour)
	long.Finish(nil, false)
	data, err = cold.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	for _, offset := range []time.Duration{ritelAPIIdle - time.Nanosecond, ritelAPIIdle} {
		next := ritelTransferFixture(41)
		next.now = cold.now.Add(offset)
		count, err = next.gateway.ImportRitelSessionHandoff(data)
		if offset == ritelAPIIdle {
			require.ErrorIs(test, err, errRitelHandoff)
			require.Zero(test, count)
		} else {
			require.NoError(test, err)
			require.Equal(test, 1, count)
		}
	}
}

func TestOpenAIRitelSessionHandoffScope(test *testing.T) {
	source := ritelTransferFixture(41)
	ritelComplete(source.start("http"), 104)
	data, err := source.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	for _, scenario := range []string{"user", "group", "stream", "model", "missing_identity", "protected", "bound", "different_key", "ws", "oauth_wins"} {
		test.Run(scenario, func(test *testing.T) {
			cold := ritelTransferFixture(41)
			if scenario == "user" {
				cold = ritelTransferFixture(42)
			}
			count, err := cold.gateway.ImportRitelSessionHandoff(data)
			require.NoError(test, err)
			require.Equal(test, 1, count)
			key := getAPIKeyFromContext(cold.client)
			switch scenario {
			case "group":
				*cold.request.GroupID = 71
			case "stream":
				cold.payload = []byte(`{"stream_id":"second","input":"fixture"}`)
			case "model":
				cold.request.RequestedModel = "gpt-6-astra"
			case "missing_identity":
				SetOpenAIHTTPResponseOwner(cold.client, 0, 0)
				cold.client.Set(openAIHTTPResponseOwnerContextKey, nil)
			case "protected":
				cold.payload = []byte(`{"previous_response_id":"resp_fixture"}`)
			case "bound":
				scope, _ := resolveOpenAIWSExecutionScope(cold.client, cold.payload, key.ID)
				cold.gateway.getOpenAIWSStateStore().BindSessionConn(*cold.request.GroupID, scope, "local", time.Minute)
			case "different_key":
				key.ID++
				SetOpenAIWSRecoveryPrincipal(cold.client, key.UserID, key.ID)
			}
			_, turn := cold.gateway.BeginOpenAIRitelSession(context.Background(), cold.client, cold.payload, key.ID, *cold.request.GroupID, cold.request.RequestedModel, "ws")
			require.NotNil(test, turn)
			if scenario == "ws" || scenario == "oauth_wins" {
				cold.prefer(test, turn, 104, false)
				if scenario == "ws" {
					ritelComplete(turn, 104)
				} else {
					turn.Selected(&Account{Platform: PlatformOpenAI, ID: 101, Type: AccountTypeOAuth}, OpenAIAccountScheduleDecision{})
					turn.Finish(&OpenAIForwardResult{UpstreamTerminalEvent: "response.completed"}, true)
				}
				cold.now = cold.now.Add(5 * time.Minute)
				next := cold.start("http")
				if scenario == "ws" {
					cold.prefer(test, next, 104, false)
				} else {
					cold.prefer(test, next, 0, true)
				}
				next.Finish(nil, false)
			} else {
				require.Zero(test, turn.preferredID)
				turn.Finish(nil, false)
			}
		})
	}
}

func TestOpenAIRitelSessionHandoffInvalid(test *testing.T) {
	source := ritelTransferFixture(41)
	ritelComplete(source.start("http"), 104)
	data, err := source.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	damaged := bytes.Clone(data)
	damaged[27]++
	for _, raw := range [][]byte{nil, data[:7], data[:len(data)-1], damaged, bytes.Repeat(data, ritelSessionLimit)} {
		cold := ritelTransferFixture(41)
		_, err := cold.gateway.ImportRitelSessionHandoff(raw)
		require.Error(test, err)
		_, err = cold.gateway.ImportRitelSessionHandoff(data)
		require.Error(test, err)
		require.Empty(test, cold.gateway.ritelSessions.incoming)
	}
	for _, offset := range []time.Duration{-time.Second, ritelAPIIdle} {
		cold := ritelTransferFixture(41)
		cold.now = cold.now.Add(offset)
		_, err = cold.gateway.ImportRitelSessionHandoff(data)
		require.Error(test, err)
	}
	live := ritelTransferFixture(41)
	ritelComplete(live.start("http"), 105)
	_, err = live.gateway.ImportRitelSessionHandoff(data)
	require.Error(test, err)
	turn := live.start("http")
	live.prefer(test, turn, 105, false)
	turn.Finish(nil, false)
	unknown := newRitelSessionFixture()
	ritelComplete(unknown.start("http"), 104)
	data, err = unknown.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	require.Len(test, data, 48)
}

func TestOpenAIRitelSessionHandoffCapacity(test *testing.T) {
	for _, count := range []int{1, 1000, ritelSessionLimit} {
		fixture := ritelTransferFixture(17)
		sessions := &fixture.gateway.ritelSessions
		sessions.branches = make(map[ritelBranch]*ritelActivity, count)
		for index := range count {
			branch := ritelBranch{userID: 17, keyID: 901, groupID: 7, execution: fmt.Sprintf("%016x", index)}
			sessions.branches[branch] = &ritelActivity{started: 1, committed: 1, apiID: 101, model: "gpt-6-astra", idleSince: fixture.now, exportable: true}
		}
		started := time.Now()
		data, err := fixture.gateway.ExportRitelSessionHandoff()
		exported := time.Now()
		require.NoError(test, err)
		cold := ritelTransferFixture(17)
		imported, err := cold.gateway.ImportRitelSessionHandoff(data)
		finished := time.Now()
		require.NoError(test, err)
		require.Equal(test, count, imported)
		require.Len(test, data, 48+80*count)
		test.Logf("branches=%d bytes=%d export=%s import=%s", count, len(data), exported.Sub(started), finished.Sub(exported))
	}
}

func TestOpenAIRitelSessionHandoffHeap(test *testing.T) {
	read := func() uint64 {
		runtime.GC()
		var memory runtime.MemStats
		runtime.ReadMemStats(&memory)
		return memory.HeapAlloc
	}
	fixture := ritelTransferFixture(17)
	cold := ritelTransferFixture(17)
	before := read()
	sessions := &fixture.gateway.ritelSessions
	sessions.branches = make(map[ritelBranch]*ritelActivity, ritelSessionLimit)
	for index := range ritelSessionLimit {
		branch := ritelBranch{userID: 17, keyID: 901, groupID: 7, execution: fmt.Sprintf("%016x", index), session: fmt.Sprintf("%016x", index+1)}
		sessions.branches[branch] = &ritelActivity{started: 1, committed: 1, apiID: 101, model: "gpt-6-astra", idleSince: fixture.now, exportable: true}
	}
	active := read()
	data, err := fixture.gateway.ExportRitelSessionHandoff()
	require.NoError(test, err)
	encoded := read()
	count, err := cold.gateway.ImportRitelSessionHandoff(data)
	require.NoError(test, err)
	require.Equal(test, ritelSessionLimit, count)
	loaded := read()
	test.Logf("heap-deltas active=%d encoded=%d pending=%d", int64(active)-int64(before), int64(encoded)-int64(active), int64(loaded)-int64(encoded))
	runtime.KeepAlive(fixture)
	runtime.KeepAlive(data)
	runtime.KeepAlive(cold)
}
