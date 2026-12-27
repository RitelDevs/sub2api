package requesttiming

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptrace"
	"strings"
	"testing"
	"time"
)

func TestUploadControlSeparation(t *testing.T) {
	c := New(time.Now(), 5)
	req, err := http.NewRequestWithContext(With(t.Context(), c), "POST", "https://synthetic.invalid/v1/responses", strings.NewReader("dummy"))
	if err != nil {
		t.Fatal(err)
	}
	req, par := StartAttempt(req, 12, -1)
	par.PrepareUpload(5, false, 0, -1, false)
	first, _ := StartTransport(req)
	ObserveUpload(first, "off", time.Microsecond, "", 0)
	second, _ := StartTransport(req)
	ObserveUpload(second, "off", time.Microsecond, "", 0)
	ObserveUpload(second, "no_rule", 0, "", 0)
	c.Finish(200, false)
	c.WhenFinished(func(s Snapshot) {
		if len(s.Attempts) != 3 || s.Attempts[1].Upload == nil || s.Attempts[2].Upload == nil || s.Attempts[1].Upload.Ambiguous || !s.Attempts[2].Upload.Ambiguous {
			t.Fatal("retries merged or redirect left unflagged")
		}
		if s.Attempts[1].Upload.EgressID != 0 || s.Attempts[1].Upload.EgressSource != "unknown" {
			t.Fatal("unknown route attributed")
		}
		s.Attempts[1].Upload.EgressID = 1
	})
	ObserveUpload(first, "off", time.Second, "", 0)
	c.WhenFinished(func(s Snapshot) {
		if s.Attempts[1].Upload.EgressID != 0 || s.Attempts[1].Upload.Ambiguous {
			t.Fatal("snapshot mutation")
		}
	})
	var old Attempt
	if err := json.Unmarshal([]byte(`{"kind":"http","request_bytes":5}`), &old); err != nil || old.Upload != nil {
		t.Fatal("legacy timing")
	}
	h := http.Header{"Content-Encoding": {"gzip"}, "content-encoding": {"zstd"}}
	if uploadEncoding(h) != "other" {
		t.Fatal("ambiguous encoding")
	}
}

func TestUploadControlWriteCallbacks(t *testing.T) {
	for _, seq := range []string{"f", "s", "ff", "fs", "sf", "ss"} {
		t.Run(seq, func(t *testing.T) {
			now := time.Now()
			c := newCollector(now, 5, func() time.Time { return now })
			req, err := http.NewRequestWithContext(With(t.Context(), c), "POST", "https://synthetic.invalid/v1/responses", strings.NewReader("dummy"))
			if err != nil {
				t.Fatal(err)
			}
			req, par := StartAttempt(req, 12, -1)
			par.PrepareUpload(5, false, 0, -1, false)
			wire, _ := StartTransport(req)
			ObserveUpload(wire, "off", 0, "", 0)
			tr := httptrace.ContextClientTrace(wire.Context())
			tr.WroteHeaders()
			for _, char := range seq {
				now = now.Add(time.Millisecond)
				info := httptrace.WroteRequestInfo{}
				if char == 'f' {
					info.Err = io.ErrUnexpectedEOF
				}
				tr.WroteRequest(info)
			}
			c.Finish(502, false)
			c.WhenFinished(func(s Snapshot) {
				if s.Attempts[1].Upload.Ambiguous != (len(seq) > 1) {
					t.Errorf("incorrect ambiguity flag for %s", seq)
				}
				if first := strings.IndexByte(seq, 'f'); first >= 0 && s.Attempts[1].Events["request_write_failed"] != float64(first+1) {
					t.Errorf("lost first failure: %v", s.Attempts[1].Events)
				}
			})
		})
	}
}
