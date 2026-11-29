package service

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func writeOpenAIWSCancelTestFrame(t *testing.T, conn *coderws.Conn, message string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	require.NoError(t, conn.Write(ctx, coderws.MessageText, []byte(message)))
}

type stagedContextPoolCancelConn struct{ *stagedPassthroughConn }

func (c *stagedContextPoolCancelConn) WriteJSON(ctx context.Context, value any) error {
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return c.WriteFrame(ctx, coderws.MessageText, payload)
}

func TestOpenAIWSContextPoolCancelsOnlyActiveTurn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	cfg := passthroughLifecycleConfig()
	cfg.Gateway.OpenAIWS.MaxConnsPerAccount = 1
	cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 3
	upstream := newStagedPassthroughConn()
	upstream.Send(`{"type":"response.created","response":{"id":"resp_active","model":"gpt-5.1"}}`)
	svc := newPassthroughLifecycleService(cfg, upstream)
	pool := newOpenAIWSConnPool(cfg)
	defer pool.Close()
	pool.setClientDialerForTest(&stagedPassthroughDialer{conn: &stagedContextPoolCancelConn{upstream}})
	svc.openaiWSPool = pool
	account := passthroughLifecycleAccount()
	account.Extra["openai_apikey_responses_websockets_v2_mode"] = OpenAIWSIngressModeCtxPool
	results := make(chan *OpenAIForwardResult, 1)
	server, serverErr := startPassthroughLifecycleServer(t, ctx, svc, account, &OpenAIWSIngressHooks{
		AfterTurn: func(_ int, result *OpenAIForwardResult, _ error) { results <- result },
	})
	defer server.Close()
	client := dialPassthroughLifecycleClient(t, server)
	defer func() { _ = client.CloseNow() }()
	require.Equal(t, "response.create", gjson.GetBytes(requirePassthroughUpstreamWrite(t, upstream, time.Second), "type").String())
	frame, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	require.Equal(t, "response.created", gjson.GetBytes(frame, "type").String())
	writeOpenAIWSCancelTestFrame(t, client, `{"type":"response.cancel","response_id":"resp_stale"}`)
	writeOpenAIWSCancelTestFrame(t, client, `{"type":"response.cancel","response_id":"resp_active"}`)
	cancelFrame := requirePassthroughUpstreamWrite(t, upstream, time.Second)
	require.Equal(t, "response.cancel", gjson.GetBytes(cancelFrame, "type").String())
	require.Equal(t, "resp_active", gjson.GetBytes(cancelFrame, "response_id").String())
	upstream.Send(`{"type":"response.cancelled","response":{"id":"resp_active","model":"gpt-5.1","usage":{"input_tokens":4,"output_tokens":2}}}`)
	terminal, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	require.Equal(t, "response.cancelled", gjson.GetBytes(terminal, "type").String())
	select {
	case result := <-results:
		require.NotNil(t, result)
		require.True(t, result.WSClientCanceled)
		require.Equal(t, 4, result.Usage.InputTokens)
		require.Equal(t, 2, result.Usage.OutputTokens)
	case <-time.After(time.Second):
		t.Fatal("cancelled turn did not settle")
	}
	require.NoError(t, client.Close(coderws.StatusNormalClosure, "done"))
	select {
	case err := <-serverErr:
		require.NoError(t, err)
	case <-time.After(3 * time.Second):
		t.Fatal("native cancel relay did not exit")
	}
}

func TestOpenAIWSHTTPBridgeCancelsRequestAndPreservesReportedUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	cfg := passthroughLifecycleConfig()
	cfg.Gateway.OpenAIWS.HTTPBridgeEnabled = true
	body, writer := io.Pipe()
	defer func() { _ = writer.Close() }()
	upstream := &contextAwareBridgeUpstream{
		httpUpstreamRecorder: httpUpstreamRecorder{resp: &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: body}},
		writer:               writer,
	}
	svc := newPassthroughLifecycleService(cfg, nil)
	svc.httpUpstream = upstream
	account := passthroughLifecycleAccount()
	account.Extra["openai_apikey_responses_websockets_v2_mode"] = OpenAIWSIngressModeHTTPBridge
	results := make(chan *OpenAIForwardResult, 1)
	server, serverErr := startPassthroughLifecycleServer(t, ctx, svc, account, &OpenAIWSIngressHooks{
		AfterTurn: func(_ int, result *OpenAIForwardResult, _ error) { results <- result },
	})
	defer server.Close()
	client := dialPassthroughLifecycleClient(t, server)
	defer func() { _ = client.CloseNow() }()
	writeDone := make(chan error, 1)
	go func() {
		_, err := io.WriteString(writer, "data: {\"type\":\"response.created\",\"response\":{\"id\":\"resp_http_active\",\"model\":\"gpt-5.1\",\"usage\":{\"input_tokens\":7,\"output_tokens\":2}}}\n\ndata: {\"type\":\"response.output_text.delta\",\"response_id\":\"resp_http_active\",\"delta\":\"first\"}\n\n")
		writeDone <- err
	}()
	created, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	require.Equal(t, "response.created", gjson.GetBytes(created, "type").String())
	output, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	require.Equal(t, "response.output_text.delta", gjson.GetBytes(output, "type").String())
	require.NoError(t, <-writeDone)
	writeOpenAIWSCancelTestFrame(t, client, `{"type":"response.cancel","response_id":"resp_stale"}`)
	writeOpenAIWSCancelTestFrame(t, client, `{"type":"response.cancel","response_id":"resp_http_active"}`)
	terminal, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	require.Equal(t, "response.cancelled", gjson.GetBytes(terminal, "type").String())
	require.Equal(t, "resp_http_active", gjson.GetBytes(terminal, "response.id").String())
	select {
	case result := <-results:
		require.NotNil(t, result)
		require.True(t, result.WSClientCanceled)
		require.False(t, result.UsageUnavailable)
		require.Equal(t, 7, result.Usage.InputTokens)
		require.Equal(t, 2, result.Usage.OutputTokens)
	case <-time.After(time.Second):
		t.Fatal("cancelled bridge turn did not settle")
	}
	_, err = io.WriteString(writer, "the HTTP body must have closed")
	require.Error(t, err)
	require.NoError(t, client.Close(coderws.StatusNormalClosure, "done"))
	select {
	case err := <-serverErr:
		require.NoError(t, err)
	case <-time.After(3 * time.Second):
		t.Fatal("bridge cancel relay did not exit")
	}
}
