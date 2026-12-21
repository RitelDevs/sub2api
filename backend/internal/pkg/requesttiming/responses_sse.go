package requesttiming

import (
	"bytes"
	"context"
	"net/http"
	"strings"

	"github.com/tidwall/gjson"
)

const maxSSEBucketsPerRequest = 1200

type ResponsesSSE struct {
	BufferingHeader          string  `json:"buffering_header"`
	FasterModelHeaderPresent bool    `json:"faster_model_header_present"`
	BytesPerSecond           []int64 `json:"body_bytes_per_second,omitempty"`
	BucketsTruncated         bool    `json:"buckets_truncated,omitempty"`
}

func newResponsesSSE(header http.Header) *ResponsesSSE {
	stream := &ResponsesSSE{BufferingHeader: "absent"}
	var values []string
	for name, entries := range header {
		switch {
		case strings.EqualFold(name, "X-Codex-Safety-Buffering-Enabled"):
			values = append(values, entries...)
		case strings.EqualFold(name, "X-Codex-Safety-Buffering-Faster-Model"):
			stream.FasterModelHeaderPresent = true
		}
	}
	if len(values) > 0 {
		stream.BufferingHeader = "invalid"
		if len(values) == 1 {
			switch strings.ToLower(strings.TrimSpace(values[0])) {
			case "true", "1":
				stream.BufferingHeader = "true"
			case "false", "0":
				stream.BufferingHeader = "false"
			}
		}
	}
	return stream
}

func (stream *ResponsesSSE) addRead(collector *Collector, elapsedMS float64, size int) {
	second := int(elapsedMS / 1000)
	if second < 0 || second >= len(stream.BytesPerSecond)+maxSSEBucketsPerRequest-collector.sseBuckets {
		stream.BucketsTruncated = true
		return
	}
	for len(stream.BytesPerSecond) <= second {
		stream.BytesPerSecond = append(stream.BytesPerSecond, 0)
		collector.sseBuckets++
	}
	stream.BytesPerSecond[second] += int64(size)
}

func ObserveResponsesSSE(ctx context.Context, data []byte, eventType string) {
	if ctx == nil || len(data) == 0 {
		return
	}
	trace, _ := ctx.Value(attemptKey{}).(*Trace)
	if trace == nil {
		return
	}
	text := eventType == "response.output_text.delta"
	if text {
		delta := gjson.GetBytes(data, "delta")
		text = delta.Type == gjson.String && delta.Str != ""
	}
	marker := ""
	if bytes.Contains(data, []byte(`"safety_buffering`)) {
		if eventType == "response.metadata" {
			switch gjson.GetBytes(data, "metadata.type").String() {
			case "safety_buffering":
				marker = "safety_buffering"
			case "safety_buffering_released":
				marker = "safety_buffering_released"
			}
		}
		if gjson.GetBytes(data, "safety_buffering").IsObject() {
			marker = "safety_buffering"
		}
	}
	if !text && marker == "" {
		return
	}
	trace.update(func(attempt *Attempt) {
		if attempt.ResponsesSSE == nil {
			return
		}
		now := trace.c.offset(trace.c.now())
		if text {
			attempt.Events["last_text_delta"] = now
		}
		if marker != "" {
			if _, seen := attempt.Events[marker]; !seen {
				attempt.Events[marker] = now
			}
		}
	})
}
