package service

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
	"github.com/Wei-Shaw/sub2api/internal/pkg/googleapi"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

type GeminiChatResponseWriter struct {
	gin.ResponseWriter
	model      string
	status     int
	buf        bytes.Buffer
	sawWrite   bool
	streaming  bool
	committed  bool
	finished   bool
	translator *apicompat.GeminiSSETranslator
	ctx        context.Context
	expected   int
	wantStream bool
	err        error
}

func NewGeminiChatResponseWriterForRequest(ctx context.Context, base gin.ResponseWriter, model string, chatBody []byte, maxFrameBytes ...int) *GeminiChatResponseWriter {
	translator := apicompat.NewGeminiSSETranslator(model, maxFrameBytes...)
	expected := max(1, int(gjson.GetBytes(chatBody, "n").Int()))
	translator.ExpectCandidates(expected)
	return &GeminiChatResponseWriter{
		ResponseWriter: base,
		model:          model,
		translator:     translator,
		ctx:            ctx,
		expected:       expected,
		wantStream:     gjson.GetBytes(chatBody, "stream").Bool(),
	}
}

func (w *GeminiChatResponseWriter) Status() int {
	if w.status == 0 {
		return http.StatusOK
	}
	return w.status
}

func (w *GeminiChatResponseWriter) Size() int {
	if w.streaming {
		return w.ResponseWriter.Size()
	}
	if w.buf.Len() > 0 {
		return w.buf.Len()
	}
	return w.ResponseWriter.Size()
}

func (w *GeminiChatResponseWriter) Written() bool {
	if w.streaming {
		return w.committed || w.ResponseWriter.Written()
	}
	return w.sawWrite || w.committed || w.ResponseWriter.Written()
}

func (w *GeminiChatResponseWriter) WriteHeader(code int) {
	if code > 0 && !w.committed {
		w.status = code
	}
}

func (w *GeminiChatResponseWriter) WriteHeaderNow() {}

func (w *GeminiChatResponseWriter) WriteString(s string) (int, error) {
	return w.Write([]byte(s))
}

func (w *GeminiChatResponseWriter) Write(p []byte) (int, error) {
	if w.err != nil {
		return 0, w.err
	}
	if w.finished {
		return 0, io.ErrClosedPipe
	}
	if len(p) == 0 {
		return 0, nil
	}
	if !w.streaming && strings.Contains(strings.ToLower(w.Header().Get("Content-Type")), "text/event-stream") {
		w.streaming = true
	}
	if w.streaming {
		w.convert(p, false)
		return len(p), w.err
	}
	_, _ = w.buf.Write(p)
	w.sawWrite = true
	return len(p), nil
}

func (w *GeminiChatResponseWriter) Flush() {
	_ = w.FlushError()
}

func (w *GeminiChatResponseWriter) FlushError() error {
	if w.err == nil && w.streaming && w.committed {
		w.err = FlushGatewayResponse(w.ResponseWriter)
		if w.err != nil {
			requesttiming.Mark(w.ctx, "downstream_flush_failed")
		}
	}
	return w.err
}

func (w *GeminiChatResponseWriter) deliver(data []byte, stream bool) {
	written, err := w.ResponseWriter.Write(data)
	if written != len(data) && err == nil {
		err = io.ErrShortWrite
	}
	if err != nil {
		w.err = err
		requesttiming.Mark(w.ctx, "downstream_write_failed")
		return
	}
	if stream {
		requesttiming.DeliveredSSE(w.ctx, data)
	} else {
		requesttiming.Delivered(w.ctx, data)
	}
}

func (w *GeminiChatResponseWriter) convert(data []byte, eof bool) {
	if err := w.ctx.Err(); err != nil {
		w.err = err
		return
	}
	out, conversionErr := w.translator.Convert(data, eof)
	if len(out) > 0 {
		w.commitStreamHeader()
		w.deliver(out, true)
		if bytes.HasPrefix(out, []byte(":")) || bytes.Contains(out, []byte("\n:")) {
			_ = w.FlushError()
		}
	}
	if w.err != nil || conversionErr == nil {
		return
	}
	body := googleErrorBody(http.StatusBadGateway, "Invalid upstream response stream")
	if w.committed || w.ResponseWriter.Written() {
		frame := append([]byte("data: "), body...)
		frame = append(frame, '\n', '\n')
		w.deliver(frame, true)
		_ = w.FlushError()
	} else {
		w.status = http.StatusBadGateway
		w.committed = true
		w.Header().Del("Content-Length")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.ResponseWriter.WriteHeader(w.status)
		w.deliver(body, false)
	}
	if w.err == nil {
		w.err = conversionErr
	}
}

func (w *GeminiChatResponseWriter) FinalizeGatewayStream() error {
	if !w.finished && w.err == nil {
		w.streaming = true
		w.finished = true
		w.convert(nil, true)
		_ = w.FlushError()
	}
	return w.err
}

func (w *GeminiChatResponseWriter) commitStreamHeader() {
	if w.committed {
		return
	}
	w.committed = true
	w.Header().Del("Content-Length")
	if w.Header().Get("Content-Type") == "" {
		w.Header().Set("Content-Type", "text/event-stream")
	}
	w.ResponseWriter.WriteHeader(w.Status())
}

func (w *GeminiChatResponseWriter) Finish() {
	if w == nil || w.finished {
		return
	}
	if w.streaming || (!w.sawWrite && w.wantStream && w.Status() < 400) {
		_ = w.FinalizeGatewayStream()
		return
	}
	_ = w.FinalizeGatewayBuffered()
}

func (w *GeminiChatResponseWriter) FinalizeGatewayBuffered() error {
	if w.finished {
		return w.err
	}
	w.finished = true
	if w.err = w.ctx.Err(); w.err != nil {
		return w.err
	}
	if !w.sawWrite && w.status >= 400 {
		w.ResponseWriter.WriteHeader(w.status)
		return nil
	}
	status := w.Status()
	body := w.buf.Bytes()
	header := w.Header()
	header.Del("Content-Length")
	out, status, conversionErr := geminiBodyFromChatResponse(status, body, w.model, w.expected)
	w.status = status
	header.Set("Content-Type", "application/json; charset=utf-8")
	w.ResponseWriter.WriteHeader(status)
	w.deliver(out, false)
	if w.err == nil {
		w.err = conversionErr
	}
	return w.err
}

func geminiBodyFromChatResponse(status int, body []byte, model string, expected int) ([]byte, int, error) {
	if status >= 400 {
		return googleErrorBody(status, openAIErrorMessage(body)), status, nil
	}
	if gjson.GetBytes(body, "error").IsObject() {
		return googleErrorBody(http.StatusBadGateway, openAIErrorMessage(body)), http.StatusBadGateway, apicompat.ErrGeminiResponseConversion
	}
	converted, err := apicompat.ChatCompletionsJSONToGemini(body, model, expected)
	if err != nil {
		return googleErrorBody(http.StatusBadGateway, "Failed to convert upstream response"), http.StatusBadGateway, err
	}
	return converted, status, nil
}

func openAIErrorMessage(body []byte) string {
	message := strings.TrimSpace(gjson.GetBytes(body, "error.message").String())
	if message == "" {
		message = strings.TrimSpace(gjson.GetBytes(body, "message").String())
	}
	if message == "" {
		message = strings.TrimSpace(string(body))
	}
	if message == "" {
		return "Upstream request failed"
	}
	return message
}

func googleErrorBody(status int, message string) []byte {
	if status < 400 {
		status = http.StatusBadGateway
	}
	encoded, err := json.Marshal(map[string]any{
		"error": map[string]any{
			"code":    status,
			"message": message,
			"status":  googleapi.HTTPStatusToGoogleStatus(status),
		},
	})
	if err != nil {
		return []byte(`{"error":{"code":502,"message":"Upstream request failed","status":"INTERNAL"}}`)
	}
	return encoded
}

func (w *GeminiChatResponseWriter) Err() error { return w.err }
