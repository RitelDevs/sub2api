package requesttiming

import (
	"net/http"
	"strings"
	"time"
)

// Upload is present only for an observed native send. Byte counts are known
// entity lengths, not TCP bytes or a delivery receipt. Exclude Ambiguous,
// failed or incomplete writes before differencing the httptrace events.
type Upload struct {
	BeforeAccount int64   `json:"before_account_bytes,omitempty"`
	Entity        int64   `json:"entity_bytes,omitempty"`
	Encoding      string  `json:"encoding"`
	EgressID      int64   `json:"egress_id,omitempty"`
	EgressSource  string  `json:"egress_source"`
	AccountZstd   bool    `json:"account_zstd,omitempty"`
	AccountMS     float64 `json:"account_ms,omitempty"`
	Decision      string  `json:"policy"`
	PolicyMS      float64 `json:"policy_ms"`
	Legacy        string  `json:"legacy,omitempty"`
	LegacyMS      float64 `json:"legacy_ms,omitempty"`
	HTTPMajor     int     `json:"http_major,omitempty"`
	Ambiguous     bool    `json:"ambiguous,omitempty"`
}

// Never keep a URL, header value, request object or body. Zero may mean
// unknown length on a nonempty request. There is no proven exit for ID <= 0.
func (t *Trace) PrepareUpload(before int64, encoded bool, elapsed time.Duration, proxyID int64, leased bool) {
	t.update(func(a *Attempt) {
		if a.Kind != "egress" || a.Route.Endpoint != "responses" {
			return
		}
		u := Upload{EgressSource: "unknown", AccountZstd: encoded}
		if before > 0 {
			u.BeforeAccount = before
		}
		if encoded {
			u.AccountMS = float64(elapsed) / float64(time.Millisecond)
		}
		if proxyID > 0 {
			u.EgressID = proxyID
			u.EgressSource = "target"
			if leased {
				u.EgressSource = "lease"
			}
		}
		t.upload = &u
	})
}

func uploadEncoding(h http.Header) string {
	result := "identity"
	seen := false
	for k, vs := range h {
		if !strings.EqualFold(k, "Content-Encoding") {
			continue
		}
		if seen || len(vs) != 1 {
			return "other"
		}
		seen = true
		switch strings.ToLower(strings.TrimSpace(vs[0])) {
		case "gzip":
			result = "gzip"
		case "zstd":
			result = "zstd"
		case "identity":
			result = "identity"
		default:
			return "other"
		}
	}
	return result
}

// ObserveUpload is called immediately before handing the final request to
// the base RoundTripper. One Client.Do can follow redirects or retry internally.
func ObserveUpload(req *http.Request, decision string, policy time.Duration, legacy string, gzip time.Duration) {
	tr, _ := req.Context().Value(attemptKey{}).(*Trace)
	if tr == nil || tr.upload == nil {
		return
	}
	tr.update(func(a *Attempt) {
		if a.Kind != "http" {
			return
		}
		if a.Upload != nil {
			a.Upload.Ambiguous = true
			return
		}
		u := *tr.upload
		switch decision {
		case "off", "no_rule", "ineligible", "cooldown", "error", "no_gain", "compressed", "invalid_url":
			u.Decision = decision
		default:
			u.Decision = "unknown"
		}
		if legacy == "gzip" || legacy == "skipped" {
			u.Legacy = legacy
			u.LegacyMS = float64(gzip) / float64(time.Millisecond)
		}
		u.PolicyMS = float64(policy) / float64(time.Millisecond)
		u.Encoding = uploadEncoding(req.Header)
		if req.ContentLength > 0 && req.Body != nil && req.Body != http.NoBody && len(req.TransferEncoding) == 0 {
			u.Entity = req.ContentLength
		}
		a.Upload = &u
		a.Events["entity_ready"] = tr.c.offset(tr.c.now())
	})
}
