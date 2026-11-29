//go:build unit

package handler

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	ws "github.com/coder/websocket"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAISharedWSAccountPool(t *testing.T) {
	for _, test := range []struct {
		name            string
		mode            string
		webSocketStatus int
		wantDials       int32
		wantPosts       int32
		truncate        bool
	}{
		{name: "HTTP-only account", mode: service.OpenAIWSIngressModeOff, wantPosts: 1},
		{name: "accepted HTTP bridge without terminal", mode: service.OpenAIWSIngressModeOff, wantPosts: 1, truncate: true},
		{name: "native handshake rejected", mode: service.OpenAIWSIngressModeCtxPool, webSocketStatus: http.StatusUpgradeRequired, wantDials: 1, wantPosts: 1},
		{name: "native handshake authentication failure", mode: service.OpenAIWSIngressModeCtxPool, webSocketStatus: http.StatusUnauthorized, wantDials: 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			var dials, posts atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodGet {
					dials.Add(1)
					w.WriteHeader(test.webSocketStatus)
					return
				}
				posts.Add(1)
				w.Header().Set("Content-Type", "text/event-stream")
				if test.truncate {
					_, _ = io.WriteString(w, "data: [DONE]\n\n")
					return
				}
				_, _ = io.WriteString(w, "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_shared_pool\",\"status\":\"completed\",\"output\":[],\"usage\":{\"input_tokens\":2,\"output_tokens\":1}}}\n\n")
			}))
			defer upstream.Close()
			h := newOpenAIWSPassthroughHandlerHarnessWithKey(t, upstream.URL, nil, nil, nil,
				func(k *service.APIKey) { k.AllowLongContext = true },
				func(a *service.Account, cfg *config.Config, _ *service.HTTPUpstream, _ *service.AccountRepository) {
					a.Extra["openai_apikey_responses_websockets_v2_mode"] = test.mode
					cfg.Gateway.OpenAIWS.SharedResponsesAccountPool = true
					cfg.Gateway.OpenAIWS.HTTPBridgeEnabled = true
				})
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			require.NoError(t, h.clientConn.Write(ctx, ws.MessageText, []byte(`{"type":"response.create","model":"gpt-5.1","input":[{"role":"user","content":"fixture"}]}`)))
			if test.wantPosts > 0 {
				_, raw, err := h.clientConn.Read(ctx)
				require.NoError(t, err)
				if test.truncate {
					require.Equal(t, "response.incomplete", gjson.GetBytes(raw, "type").String())
					require.Equal(t, "upstream_delivery_unknown", gjson.GetBytes(raw, "response.incomplete_details.reason").String())
					_, _, err = h.clientConn.Read(ctx)
					require.NotEqual(t, ws.StatusCode(-1), ws.CloseStatus(err))
				} else {
					require.Equal(t, "response.completed", gjson.GetBytes(raw, "type").String())
					require.Equal(t, "resp_shared_pool", gjson.GetBytes(raw, "response.id").String())
					require.NoError(t, h.clientConn.Close(ws.StatusNormalClosure, ""))
				}
			} else {
				_, _, err := h.clientConn.Read(ctx)
				require.NotEqual(t, ws.StatusCode(-1), ws.CloseStatus(err))
			}
			select {
			case <-h.handlerDone:
			case <-ctx.Done():
				t.Fatal("handler did not finish")
			}
			require.Equal(t, test.wantDials, dials.Load())
			require.Equal(t, test.wantPosts, posts.Load())
			if test.truncate {
				require.Empty(t, h.usageLogs)
			} else {
				require.Len(t, h.usageLogs, int(test.wantPosts))
			}
		})
	}
}
