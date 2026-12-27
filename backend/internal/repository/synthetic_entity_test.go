package repository

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/klauspost/compress/zstd"
	"io"
	"math/rand/v2"
	"net/http"
	"testing"
)

// Runs verbatim against the unpatched repository. All traffic terminates in memory.
type syntheticUploadSink func(*http.Request) (*http.Response, error)

func (f syntheticUploadSink) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestSyntheticEntitySizes(t *testing.T) {
	const n = 8000000
	for _, pct := range []int{0, 25, 50, 75, 100} {
		raw := make([]byte, n)
		copy(raw, `{"input":"`)
		copy(raw[n-2:], `"}`)
		rng := rand.NewChaCha8([32]byte{8})
		noise := make([]byte, (n-12)*pct/100/4*3)
		_, _ = rng.Read(noise)
		base64.StdEncoding.Encode(raw[10:n-2], noise)
		start := 10 + base64.StdEncoding.EncodedLen(len(noise))
		for start < n-2 {
			b := []byte(`Open the configuration for workspace module 12345678 and compare it with the previous version. `)
			for k := 44; k < 52; k++ {
				b[k] = '0' + byte(rng.Uint64()%10)
			}
			start += copy(raw[start:n-2], b)
		}
		if !json.Valid(raw) {
			t.Fatal("invalid synthetic body")
		}
		req, err := http.NewRequestWithContext(service.WithOpenAICodexHTTPRequest(t.Context()), "POST", "https://chatgpt.com/backend-api/codex/responses", bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		var candidate bytes.Buffer
		if !compressUpstreamRequestBody(req, "zstd", &candidate) {
			t.Fatal("encoder failure")
		}
		calls := 0
		f := syntheticUploadSink(func(r *http.Request) (*http.Response, error) {
			calls++
			defer r.Body.Close()
			data, err := io.ReadAll(r.Body)
			if err != nil {
				t.Fatal(err)
			}
			enc := r.Header.Get("Content-Encoding")
			if enc == "" {
				enc = "identity"
			}
			if int64(len(data)) != r.ContentLength {
				t.Fatal("entity size mismatch")
			}
			if enc == "zstd" {
				zr, e := zstd.NewReader(nil, zstd.WithDecoderConcurrency(1))
				if e != nil {
					t.Fatal(e)
				}
				data, err = zr.DecodeAll(data, nil)
				zr.Close()
				if err != nil {
					t.Fatal(err)
				}
			}
			if !bytes.Equal(data, raw) {
				t.Fatal("did not round trip")
			}
			t.Logf("noise_pct=%d input=%d candidate=%d handed_off=%d encoding=%s", pct, n, candidate.Len(), r.ContentLength, enc)
			return &http.Response{StatusCode: 200, Body: http.NoBody}, nil
		})
		s := httpUpstreamService{}
		_, err = s.wrapUpstreamRequestCompression(f).RoundTrip(req)
		if err != nil || calls != 1 {
			t.Fatal("unexpected dispatch")
		}
	}
}
