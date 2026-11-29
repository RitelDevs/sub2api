//go:build unit && bridgewarmup

package service

import (
	"errors"
	"io"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestHTTPBridgeWarmupGuards(t *testing.T) {
	for _, raw := range []string{
		`{"generate":true,"generate":false,"input":[]}`,
		`{"generate":"false","input":[]}`,
		`{"generate":false,"input":"non-array input"}`,
		`{"generate":false,"input":[],"previous_response_id":"resp_foreign"}`,
		`{"generate":false,"input":[],"conversation":"conv_foreign"}`,
		`{"generate":false,"input":[],"prompt":{"id":"fixture"}}`,
		`{"generate":false,"input":[],"input":[1]}`,
	} {
		var w openAIWSHTTPWarmup
		writes := 0
		result, handled, err := w.accept(nil, []byte(raw), "gpt-5.1", "", 1, func([]byte) error { writes++; return nil })
		require.True(t, handled)
		require.ErrorIs(t, err, ErrOpenAIWSUnsupportedWarmup)
		require.Nil(t, result)
		require.Zero(t, writes)
	}
	var w openAIWSHTTPWarmup
	_, handled, err := w.accept(nil, []byte(`{"generate":false,"input":[]}`), "gpt-5.1", "", 2, func([]byte) error { t.Fatal("must not write"); return nil })
	require.True(t, handled)
	require.ErrorIs(t, err, ErrOpenAIWSUnsupportedWarmup)
	_, handled, err = w.accept(nil, []byte(`{"generate":true,"input":[]}`), "gpt-5.1", "", 1, nil)
	require.False(t, handled)
	require.NoError(t, err)
	_, _, err = w.accept(nil, []byte(`{"generate":false,"input":[]}`), "gpt-5.1", "", 1, func([]byte) error { return io.ErrClosedPipe })
	require.True(t, errors.Is(err, io.ErrClosedPipe))
}

func TestHTTPBridgeWarmupDefaultsAndForeignPointer(t *testing.T) {
	var w openAIWSHTTPWarmup
	_, _, err := w.accept(nil, []byte(`{"generate":false,"model":"gpt-5.1","input":[],"instructions":"old","max_output_tokens":256,"metadata":{"n":9007199254740993}}`), "gpt-5.1", "", 1, func([]byte) error { return nil })
	require.NoError(t, err)
	next, err := w.nextFrame(nil, []byte(`{"type":"response.create","input":["new"],"instructions":"override","previous_response_id":"resp_foreign"}`), 1<<20)
	require.NoError(t, err)
	require.Equal(t, "override", gjson.GetBytes(next, "instructions").String())
	require.Equal(t, "resp_foreign", gjson.GetBytes(next, "previous_response_id").String())
	require.Equal(t, "9007199254740993", gjson.GetBytes(next, "metadata.n").Raw)
	require.False(t, gjson.GetBytes(next, "generate").Exists())
	require.Nil(t, w.defaults)
}

func TestHTTPBridgeWarmupOptionalNulls(t *testing.T) {
	for _, source := range []string{
		`{"generate":false,"model":"gpt-5.1"}`,
		`{"generate":false,"model":"gpt-5.1","input":null,"previous_response_id":null,"conversation":null,"prompt":null}`,
	} {
		var w openAIWSHTTPWarmup
		writes := 0
		result, handled, err := w.accept(nil, []byte(source), "gpt-5.1", "", 1, func([]byte) error { writes++; return nil })
		require.NoError(t, err)
		require.True(t, handled)
		require.NotNil(t, result)
		require.Equal(t, 2, writes)
	}
}

func TestHTTPBridgeWarmupHistoryIsPrivate(t *testing.T) {
	const prefill = `{"generate":false,"model":"gpt-5.1","input":[{"role":"user","content":"restored context","id":9007199254740993}],"client_metadata":{"thread_id":"thread-one","x-codex-window-id":"window-one"}}`
	start := func(t *testing.T) openAIWSHTTPWarmup {
		t.Helper()
		var w openAIWSHTTPWarmup
		_, handled, err := w.accept(nil, []byte(prefill), "gpt-5.1", "window-one", 1, func([]byte) error { return nil })
		require.NoError(t, err)
		require.True(t, handled)
		return w
	}
	for _, test := range []struct {
		name    string
		fields  string
		inherit bool
	}{
		{name: "delta", fields: `,"input":[{"role":"user","content":"next"}]`, inherit: true},
		{name: "empty delta", fields: `,"input":[]`, inherit: true},
		{name: "other thread", fields: `,"client_metadata":{"thread_id":"thread-two"}`},
		{name: "other window", fields: `,"client_metadata":{"x-codex-window-id":"window-two"}`},
		{name: "other model", fields: `,"model":"gpt-6.1-sol"`},
		{name: "invalid delta", fields: `,"input":"invalid"`},
	} {
		t.Run(test.name, func(t *testing.T) {
			w := start(t)
			raw := []byte(`{"type":"response.create","previous_response_id":"` + w.responseID + `"` + test.fields + `}`)
			next, err := w.nextFrame(nil, raw, 1<<20)
			if !test.inherit {
				require.ErrorIs(t, err, ErrOpenAIWSUnsupportedWarmup)
				return
			}
			require.NoError(t, err)
			require.Equal(t, "restored context", gjson.GetBytes(next, "input.0.content").String())
			require.Equal(t, "9007199254740993", gjson.GetBytes(next, "input.0.id").Raw)
			require.False(t, gjson.GetBytes(next, "previous_response_id").Exists())
			require.False(t, gjson.GetBytes(next, "generate").Exists())
			_, err = w.nextFrame(nil, raw, 1<<20)
			require.ErrorIs(t, err, ErrOpenAIWSUnsupportedWarmup, "prefill must be single-use")
		})
	}
	t.Run("independent root", func(t *testing.T) {
		w := start(t)
		alias := w.responseID
		root := []byte(`{"type":"response.create","input":[{"role":"user","content":"independent root"}],"client_metadata":{"thread_id":"thread-two"}}`)
		next, err := w.nextFrame(nil, root, 1<<20)
		require.NoError(t, err)
		require.Equal(t, root, next)
		_, err = w.nextFrame(nil, []byte(`{"previous_response_id":"`+alias+`"}`), 1<<20)
		require.ErrorIs(t, err, ErrOpenAIWSUnsupportedWarmup)
	})
}
