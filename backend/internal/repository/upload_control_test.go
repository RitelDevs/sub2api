package repository

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"io"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"net/http/httptrace"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/klauspost/compress/zstd"
	"github.com/stretchr/testify/require"
)

func TestUploadControl(t *testing.T) {
	for _, tc := range []struct {
		name, mode, encoding, decision, legacy string
		code                                   int
	}{
		{"zstd", "", "zstd", "compressed", "", 200},
		{"gzip", "gzip", "gzip", "compressed", "", 200},
		{"off", "off", "identity", "off", "", 200},
		{"legacy", "off", "gzip", "off", "gzip", 200},
		{"both", "zstd", "zstd", "compressed", "skipped", 200},
		{"unknown_length", "zstd", "identity", "ineligible", "", 200},
		{"existing", "zstd", "other", "ineligible", "", 200},
		{"write_error", "zstd", "zstd", "compressed", "", 0},
		{"refusal", "zstd", "zstd", "compressed", "", 415},
		{"pre_read_error", "zstd", "identity", "error", "", 200},
		{"retry_marker", "zstd", "zstd", "compressed", "", 200},
		{"untraced", "zstd", "zstd", "compressed", "", 200},
		{"noise", "zstd", "identity", "no_gain", "", 200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const target = "https://chatgpt.com/backend-api/codex/responses"
			const length = 8000000
			raw := []byte(`{"input":"` + strings.Repeat("x", length-12) + `"}`)
			require.Len(t, raw, length)
			if tc.name == "noise" {
				src := make([]byte, 5999991)
				_, _ = rand.NewChaCha8([32]byte{8}).Read(src)
				base64.StdEncoding.Encode(raw[10:len(raw)-2], src)
			}
			require.True(t, json.Valid(raw))
			c := requesttiming.New(time.Now(), int64(len(raw)))
			ctx := service.WithOpenAICodexHTTPRequest(t.Context())
			if tc.name != "untraced" {
				ctx = requesttiming.With(ctx, c)
			}
			req, err := http.NewRequestWithContext(ctx, "POST", target, bytes.NewReader(raw))
			require.NoError(t, err)
			req.Header.Set("Content-Type", "application/json")
			if tc.name == "existing" {
				req.Header["content-encoding"] = []string{"must-never-appear"}
			}
			if tc.name == "unknown_length" {
				req.ContentLength = -1
			}
			calls, reads := 0, 0
			get := req.GetBody
			req.GetBody = func() (io.ReadCloser, error) {
				reads++
				if tc.name == "pre_read_error" {
					return nil, errors.New("test")
				}
				return get()
			}
			req, parent := requesttiming.StartAttempt(req, 41, -1)
			if parent != nil {
				parent.PrepareUpload(req.ContentLength, false, 0, 777, true)
			}
			lengths := []int64{}
			fake := compressionTestTransport(func(r *http.Request) (*http.Response, error) {
				calls++
				defer r.Body.Close()
				b, err := io.ReadAll(r.Body)
				require.NoError(t, err)
				lengths = append(lengths, int64(len(b)))
				if r.ContentLength >= 0 {
					require.Equal(t, r.ContentLength, int64(len(b)))
				}
				switch r.Header.Get("Content-Encoding") {
				case "gzip":
					gz, e := gzip.NewReader(bytes.NewReader(b))
					require.NoError(t, e)
					b, err = io.ReadAll(gz)
					require.NoError(t, err)
					require.NoError(t, gz.Close())
				case "zstd":
					zr, e := zstd.NewReader(nil, zstd.WithDecoderConcurrency(1))
					require.NoError(t, e)
					b, err = zr.DecodeAll(b, nil)
					require.NoError(t, err)
					zr.Close()
				}
				require.True(t, bytes.Equal(raw, b))
				if tr := httptrace.ContextClientTrace(r.Context()); tr != nil {
					tr.GotConn(httptrace.GotConnInfo{Reused: true})
					tr.WroteHeaders()
					if tc.code == 0 {
						tr.WroteRequest(httptrace.WroteRequestInfo{Err: io.ErrUnexpectedEOF})
						return nil, io.ErrUnexpectedEOF
					}
					tr.WroteRequest(httptrace.WroteRequestInfo{})
					if tc.name == "retry_marker" {
						tr.WroteHeaders()
						tr.WroteRequest(httptrace.WroteRequestInfo{})
					}
				}
				return &http.Response{StatusCode: tc.code, ProtoMajor: 2, Body: http.NoBody, Request: r, Header: make(http.Header)}, nil
			})
			s := newGzipTestService()
			s.cfg.Gateway.OpenAICodexRequestCompression = tc.mode
			if tc.legacy != "" {
				s.cfg.Gateway.UpstreamGzipRequestHosts = []string{"chatgpt.com"}
			}
			client := s.httpClientWithGzip(&http.Client{Transport: fake})
			client = httpClientWithUpstreamPolicies(client, s.wrapUpstreamRequestCompression)
			resp, err := doUpstreamRequest(client, req)
			if tc.code == 0 {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
				require.Equal(t, tc.code, resp.StatusCode)
				require.NoError(t, resp.Body.Close())
			}
			require.Equal(t, 1, calls)
			if tc.name == "existing" || tc.name == "off" || tc.name == "unknown_length" {
				require.Zero(t, reads)
			} else {
				require.Equal(t, 1, reads)
			}
			c.Finish(tc.code, false)
			var snap requesttiming.Snapshot
			c.WhenFinished(func(s requesttiming.Snapshot) { snap = s })
			if tc.name == "untraced" {
				require.Empty(t, snap.Attempts)
				return
			}
			require.Len(t, snap.Attempts, 2)
			a := snap.Attempts[1]
			u := a.Upload
			require.NotNil(t, u)
			require.Nil(t, snap.Attempts[0].Upload)
			require.Equal(t, tc.encoding, u.Encoding)
			require.Equal(t, tc.decision, u.Decision)
			require.Equal(t, tc.legacy, u.Legacy)
			require.EqualValues(t, 777, u.EgressID)
			require.Equal(t, "lease", u.EgressSource)
			require.EqualValues(t, -1, a.ProxyID)
			require.Equal(t, tc.name == "retry_marker", u.Ambiguous)
			require.NotNil(t, a.Reused)
			require.True(t, *a.Reused)
			if tc.name == "unknown_length" {
				require.Zero(t, u.Entity)
				require.Zero(t, u.BeforeAccount)
			} else {
				require.EqualValues(t, length, u.BeforeAccount)
				require.Equal(t, lengths[0], u.Entity)
			}
			require.Contains(t, a.Events, "entity_ready")
			require.LessOrEqual(t, a.Events["entity_ready"], a.Events["headers_written"])
			if tc.code == 0 {
				require.Zero(t, u.HTTPMajor)
				require.Contains(t, a.Events, "request_write_failed")
				require.NotContains(t, a.Events, "request_written")
			} else {
				require.Equal(t, 2, u.HTTPMajor)
				require.Contains(t, a.Events, "request_written")
			}
			out, e := json.Marshal(snap)
			require.NoError(t, e)
			require.NotContains(t, string(out), "must-never-appear")
			require.NotContains(t, string(out), "chatgpt.com")
			t.Logf("logical=%d entity=%d observed=%d coding=%s reads=%d base_calls=%d", len(raw), lengths[0], u.Entity, u.Encoding, reads, calls)
		})
	}
}

// The only peer is the in-process test server. Both protocols use synthetic data.
func TestUploadControlLocalHTTP(t *testing.T) {
	for _, major := range []int{1, 2} {
		t.Run(fmt.Sprintf("h%d", major), func(t *testing.T) {
			lengths := make(chan int, 2)
			server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				b, e := io.ReadAll(r.Body)
				if e != nil || r.ProtoMajor != major || r.Header.Get("Content-Encoding") != "zstd" {
					t.Error("unexpected receive metadata")
				}
				lengths <- len(b)
				w.WriteHeader(204)
			}))
			server.EnableHTTP2 = major == 2
			server.StartTLS()
			defer server.Close()
			s := newGzipTestService()
			s.cfg.Gateway.UpstreamRequestCompression = []config.UpstreamRequestCompressionRule{{Origin: server.URL, Encoding: "zstd"}}
			cl := httpClientWithUpstreamPolicies(server.Client(), s.wrapUpstreamRequestCompression)
			for i := 0; i < 2; i++ {
				raw := gzipRepeatableJSON()
				c := requesttiming.New(time.Now(), int64(len(raw)))
				req, err := http.NewRequestWithContext(requesttiming.With(t.Context(), c), "POST", server.URL+"/v1/responses", strings.NewReader(raw))
				require.NoError(t, err)
				req.Header.Set("Content-Type", "application/json")
				req, parent := requesttiming.StartAttempt(req, 41, 0)
				parent.PrepareUpload(req.ContentLength, false, 0, 0, false)
				resp, err := doUpstreamRequest(cl, req)
				require.NoError(t, err)
				require.NoError(t, resp.Body.Close())
				c.Finish(204, false)
				c.WhenFinished(func(snap requesttiming.Snapshot) {
					a := snap.Attempts[1]
					u := a.Upload
					require.NotNil(t, u)
					require.Equal(t, major, u.HTTPMajor)
					require.EqualValues(t, <-lengths, u.Entity)
					require.Equal(t, "unknown", u.EgressSource)
					require.Equal(t, "zstd", u.Encoding)
					require.False(t, u.Ambiguous)
					require.NotNil(t, a.Reused)
					require.Equal(t, i > 0, *a.Reused)
					require.Contains(t, a.Events, "request_written")
					require.Contains(t, a.Events, "headers_written")
					require.LessOrEqual(t, a.Events["entity_ready"], a.Events["headers_written"])
					require.LessOrEqual(t, a.Events["headers_written"], a.Events["request_written"])
					t.Logf("protocol=%d reused=%t entity=%d receipt=matched", major, *a.Reused, u.Entity)
				})
			}
		})
	}
}
