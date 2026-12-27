package transportdiag

import (
	"bytes"
	"io"
	"net/http"
	"sync/atomic"
)

// Reads by an adapter are a veto on pre-send recovery, even when the adapter
// does not emit httptrace events. GetBody may also be used for a real send.
type observedBody struct {
	io.ReadCloser
	consumed *atomic.Bool
}

func (r *observedBody) Read(buf []byte) (int, error) {
	r.consumed.Store(true)
	return r.ReadCloser.Read(buf)
}

// ObserveRequestBody covers the current body and any transport-created copies.
func ObserveRequestBody(req *http.Request, consumed *atomic.Bool) {
	if req.Body != nil && req.Body != http.NoBody {
		req.Body = &observedBody{req.Body, consumed}
	}
	if get := req.GetBody; get != nil {
		req.GetBody = func() (io.ReadCloser, error) {
			body, err := get()
			if err != nil || body == nil || body == http.NoBody {
				return body, err
			}
			return &observedBody{body, consumed}, nil
		}
	}
}

// LocalBodyCopy is for local inspection and encoding only. Never send this
// reader. Transport retries use req.GetBody directly and remain observed.
func LocalBodyCopy(req *http.Request) (io.ReadCloser, error) {
	body, err := req.GetBody()
	if observed, ok := body.(*observedBody); ok {
		return observed.ReadCloser, err
	}
	return body, err
}

// ReplaceBodyBytes carries the same read evidence across a local rewrite.
// The caller retains responsibility for closing the original body. Pass it as
// onClose when ownership should transfer to the new reader instead.
func ReplaceBodyBytes(req *http.Request, data []byte, onClose io.Closer) {
	previous, _ := req.Body.(*observedBody)
	req.GetBody = func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(data)), nil }
	if onClose == nil {
		req.Body, _ = req.GetBody()
	} else {
		req.Body = struct {
			io.Reader
			io.Closer
		}{bytes.NewReader(data), onClose}
	}
	req.ContentLength = int64(len(data))
	if previous != nil {
		ObserveRequestBody(req, previous.consumed)
	}
}
