package requesttiming

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestResponsesSSEPrivateBoundedTimeline(t *testing.T) {
	now := time.Unix(500, 0)
	collector := newCollector(now, 0, func() time.Time { return now })
	request := httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(With(context.Background(), collector))
	request, _ = StartAttempt(request, 1, 2)
	now = now.Add(3 * time.Second)
	request, trace := StartTransport(request)
	header := http.Header{"x-codex-safety-buffering-enabled": {"false"}, "x-codex-safety-buffering-faster-model": {"private-model"}}
	response := &http.Response{Header: header, Body: io.NopCloser(strings.NewReader("abcdef"))}
	trace.Response(response, nil)
	defer response.Body.Close()
	_, err := io.ReadFull(response.Body, make([]byte, 2))
	require.NoError(t, err)
	ctx := request.Context()
	require.Nil(t, collector.snapshot().Attempts[1].ResponsesSSE)
	Stage(ctx, "sse_parsed_first")
	ObserveResponsesSSE(ctx, []byte(`{"delta":"safety_buffering","metadata":{"type":"safety_buffering"}}`), "response.output_text.delta")
	ObserveResponsesSSE(ctx, []byte(`{"response":{"safety_buffering":{}}}`), "response.created")
	ObserveResponsesSSE(ctx, []byte(`{"safety_buffering":false}`), "response.created")
	first := collector.snapshot().Attempts[1]
	require.NotContains(t, first.Events, "safety_buffering")
	now = now.Add(2500 * time.Millisecond)
	ObserveResponsesSSE(ctx, []byte(`{"safety_buffering":{"reasons":["private-reason"]}}`), "response.created")
	ObserveResponsesSSE(ctx, []byte(`{"delta":"private-text"}`), "response.output_text.delta")
	_, err = io.ReadFull(response.Body, make([]byte, 3))
	require.NoError(t, err)
	now = now.Add(1300 * time.Second)
	ObserveResponsesSSE(ctx, []byte(`{"delta":""}`), "response.output_text.delta")
	ObserveResponsesSSE(ctx, []byte(`{"metadata":{"type":"safety_buffering"}}`), "response.metadata")
	_, err = io.ReadAll(response.Body)
	require.NoError(t, err)
	collector.Finish(200, false)
	collector.WhenFinished(func(snapshot Snapshot) {
		attempt := snapshot.Attempts[1]
		require.Equal(t, "false", attempt.ResponsesSSE.BufferingHeader)
		require.True(t, attempt.ResponsesSSE.FasterModelHeaderPresent)
		require.Equal(t, []int64{2, 0, 3}, attempt.ResponsesSSE.BytesPerSecond)
		require.True(t, attempt.ResponsesSSE.BucketsTruncated)
		require.Equal(t, int64(6), attempt.ResponseBytes)
		require.Equal(t, 5500.0, attempt.Events["safety_buffering"])
		require.Equal(t, 5500.0, attempt.Events["last_text_delta"])
		require.NotContains(t, attempt.Events, "first_semantic")
		require.Equal(t, []int64{2}, first.ResponsesSSE.BytesPerSecond)
		encoded, err := json.Marshal(snapshot)
		require.NoError(t, err)
		require.NotContains(t, string(encoded), "private-")
	})
}

func TestResponsesSSEHeaderStates(t *testing.T) {
	header := make(http.Header)
	require.Equal(t, "absent", newResponsesSSE(header).BufferingHeader)
	header.Set("X-Codex-Safety-Buffering-Enabled", "true")
	require.Equal(t, "true", newResponsesSSE(header).BufferingHeader)
	header.Add("X-Codex-Safety-Buffering-Enabled", "false")
	require.Equal(t, "invalid", newResponsesSSE(header).BufferingHeader)
	header.Set("X-Codex-Safety-Buffering-Enabled", "unknown-private-value")
	require.Equal(t, "invalid", newResponsesSSE(header).BufferingHeader)
}
