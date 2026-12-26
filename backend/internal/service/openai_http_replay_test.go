//go:build unit

package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/http/httptrace"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"testing/synctest"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestSingleInboundReplay(t *testing.T) {
	for _, mode := range []string{"nested", "expired", "canceled", "compete", "copy", "quota", "unproved", "ambiguous", "usage", "truncated", "stale", "nested_usage", "nested_tool"} {
		t.Run(mode, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				client, cancel := context.WithCancel(context.Background())
				defer cancel()
				c.Request = httptest.NewRequestWithContext(client, "POST", "/v1/responses", nil)
				BeginResponsesReplayBudget(c, time.Now(), time.Minute)
				b := replayFor(c)
				require.True(t, b.take(false))
				ctx := context.WithValue(client, replayKey{}, b)
				switch mode {
				case "nested":
					require.True(t, TakeNestedResponsesRetry(ctx))
					require.False(t, TakeNestedResponsesRetry(ctx))
					require.False(t, b.grant())
				case "expired":
					time.Sleep(time.Minute)
					require.False(t, TakeNestedResponsesRetry(ctx))
				case "canceled":
					cancel()
					require.False(t, TakeNestedResponsesRetry(ctx))
				case "copy":
					cp := c.Copy()
					BeginResponsesReplayBudget(cp, time.Now(), time.Hour)
					require.Same(t, b, replayFor(cp))
					require.True(t, b.grant())
					require.True(t, replayFor(cp).take(false))
				case "compete":
					var wins atomic.Int32
					var wg sync.WaitGroup
					for range 32 {
						wg.Go(func() {
							if TakeNestedResponsesRetry(ctx) {
								wins.Add(1)
							}
						})
					}
					wg.Wait()
					require.Equal(t, int32(1), wins.Load())
				default:
					a := &Account{Type: AccountTypeOAuth, Platform: PlatformOpenAI}
					body := []byte(`{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error"}}`)
					if mode == "usage" {
						body = []byte(`{"error":{"code":"route_rate_limit_exceeded"},"usage":{"output_tokens":1}}`)
					}
					if mode == "nested_usage" {
						body = []byte(`{"error":{"code":"route_rate_limit_exceeded","type":{"usage":{"output_tokens":1}}}}`)
					}
					if mode == "nested_tool" {
						body = []byte(`{"error":{"code":"route_rate_limit_exceeded","message":{"tool_call":true}}}`)
					}
					if mode == "ambiguous" {
						body = []byte(`{"error":{"code":"no"},"error":{"code":"route_rate_limit_exceeded"}}`)
					}
					if mode == "unproved" {
						body = []byte(`{"error":{"type":"rate_limit_error"}}`)
					}
					releaseInitialQuotaRejection(c, a, 429, body, mode != "truncated")
					if mode == "quota" || mode == "stale" {
						if mode == "stale" {
							time.Sleep(time.Minute)
							require.False(t, b.take(false))
							return
						}
						require.True(t, b.take(false))
						require.True(t, b.grant())
						require.True(t, b.take(false))
						releaseInitialQuotaRejection(c, a, 429, body, true)
					}
				}
				require.False(t, b.take(false))
			})
		})
	}
}

// Real runtime chain, with two possible fallback hops. Both pre-connection
// failures have the same positive proof but only the first may recover.
func TestReplayProxyChainShared(t *testing.T) {
	first, second, third := proxyForTest(1, "first.invalid", 8080), proxyForTest(2, "second.invalid", 8080), proxyForTest(3, "third.invalid", 8080)
	first.FallbackMode, first.BackupProxyID = FallbackModeProxy, i64(2)
	second.FallbackMode, second.BackupProxyID = FallbackModeProxy, i64(3)
	a := &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Proxy: first, ProxyID: i64(1)}
	calls := 0
	upstream := &runtimeFallbackUpstream{do: func(r *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
		calls++
		defer r.Body.Close()
		httptrace.ContextClientTrace(r.Context()).GetConn("test.invalid")
		return nil, syscall.ECONNREFUSED
	}}
	s := &OpenAIGatewayService{httpUpstream: upstream, proxyRepo: &fakeProxyLookup{byID: map[int64]*Proxy{2: second, 3: third}}}
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	BeginResponsesReplayBudget(c, time.Now(), time.Minute)
	req, e := http.NewRequest("POST", "https://example.invalid/v1/responses", strings.NewReader("fixture"))
	require.NoError(t, e)
	_, e = s.dispatchResponsesHTTP(c, req, first.URL(), a, true)
	require.ErrorIs(t, e, syscall.ECONNREFUSED)
	require.Equal(t, 2, calls)
	require.False(t, replayFor(c).grant())
	t.Logf("proxy attempts=%d", calls)
}
