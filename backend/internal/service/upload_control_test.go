//go:build unit

package service

import (
	"context"
	"io"
	"net/http"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/mihomo"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/stretchr/testify/require"
)

func TestUploadControlBinding(t *testing.T) {
	req := newCodexUpstreamTestRequest(t, chatgptCodexURL, []byte(`{}`))
	target := runtimeProxyEgress{url: "proxy.test", proxyID: 42}
	id, leased := observedOpenAIUploadProxy(req, 41, target)
	require.EqualValues(t, 42, id)
	require.False(t, leased)
	route := &openAIRequestProxyRoute{accountID: 41, proxy: target.url, lease: &mihomo.BPSLease{ProxyID: 777, ProxyURL: target.url}}
	req = req.WithContext(context.WithValue(req.Context(), openAIRequestProxyContextKey{}, route))
	id, leased = observedOpenAIUploadProxy(req, 41, target)
	require.EqualValues(t, 777, id)
	require.True(t, leased)
	for _, f := range []func(){func() { route.proxy = "other" }, func() { route.proxy = target.url; route.lease.ProxyURL = "other" }, func() { route.lease.ProxyURL = target.url; route.accountID = 42 }, func() { route.accountID = 41; route.finished = true }, func() { route.finished = false; route.lease = nil }} {
		f()
		id, leased = observedOpenAIUploadProxy(req, 41, target)
		require.Zero(t, id)
		require.False(t, leased)
	}
}

type uploadControlTestSink struct {
	codexCompressionCaptureUpstream
}

func (u *uploadControlTestSink) Do(req *http.Request, p string, id int64, n int) (*http.Response, error) {
	req, tr := requesttiming.StartTransport(req)
	requesttiming.ObserveUpload(req, "ineligible", 0, "", 0)
	resp, err := u.codexCompressionCaptureUpstream.Do(req, p, id, n)
	tr.Response(resp, err)
	return resp, err
}
func TestUploadControlAccount(t *testing.T) {
	body := codexCompressionTestBody()
	account := codexCompressionEnabledAccount()
	sink := &uploadControlTestSink{}
	svc := &OpenAIGatewayService{httpUpstream: sink}
	c := requesttiming.New(time.Now(), int64(len(body)))
	req := newCodexUpstreamTestRequest(t, chatgptCodexURL, body)
	req = req.WithContext(requesttiming.With(req.Context(), c))
	resp, err := svc.doOpenAIProxyAttempt(req, account, runtimeProxyEgress{url: "proxy.test", proxyID: 42})
	require.NoError(t, err)
	_, _ = io.Copy(io.Discard, resp.Body)
	_ = resp.Body.Close()
	c.Finish(200, false)
	var s requesttiming.Snapshot
	c.WhenFinished(func(snap requesttiming.Snapshot) { s = snap })
	require.Len(t, s.Attempts, 2)
	u := s.Attempts[1].Upload
	require.NotNil(t, u)
	require.EqualValues(t, 42, u.EgressID)
	require.Equal(t, "target", u.EgressSource)
	require.True(t, u.AccountZstd)
	require.Positive(t, u.AccountMS)
	require.Equal(t, "zstd", u.Encoding)
	require.EqualValues(t, len(body), u.BeforeAccount)
	require.EqualValues(t, len(sink.body), u.Entity)
	require.Equal(t, body, decodeZstd(t, sink.body))
}
