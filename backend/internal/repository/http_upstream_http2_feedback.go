package repository

import (
	"errors"
	"io"
	"sync"

	"github.com/Wei-Shaw/sub2api/internal/util/transportdiag"
)

type bpsFeedbackBody struct {
	io.ReadCloser
	trace     *transportdiag.Trace
	once      sync.Once
	failed    func(error)
	succeeded func()
}

func (b *bpsFeedbackBody) Read(p []byte) (int, error) {
	if b.trace != nil {
		b.trace.MarkResponseBodyRead()
	}
	n, err := b.ReadCloser.Read(p)
	if err != nil {
		b.once.Do(func() {
			// Normal EOF proves the transport body was consumed. SSE terminal
			// events remain the bridge's responsibility; headers or early Close
			// alone never reset the H2 error window.
			if errors.Is(err, io.EOF) {
				if b.succeeded != nil {
					b.succeeded()
				}
			} else if b.failed != nil {
				b.failed(err)
			}
		})
	}
	return n, err
}
