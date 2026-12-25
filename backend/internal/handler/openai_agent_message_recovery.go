package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/Wei-Shaw/sub2api/internal/service"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"go.uber.org/zap"
)

func (h *OpenAIGatewayHandler) handleOpenAIAgentRecoveryError(c *gin.Context, err error, streamStarted bool) bool {
	var recovery *service.OpenAIAgentRecoveryError
	if !errors.As(err, &recovery) {
		return false
	}
	protocol := "http"
	if streamStarted || c.GetBool(opsStreamKey) {
		protocol = "sse"
	}
	// HTTP forwarders can return a compatibility error after a provider read;
	// the HTTP handler alone cannot prove an unsent generation.
	phase := "before_response"
	if streamStarted || c.Writer.Written() {
		phase = "forwarding"
	}
	committed := streamStarted || c.Writer.Written()
	status := recovery.HTTPStatus()
	// Codex treats a 422 as a broken stream. Only a definite initial miss
	// can be terminated before the HTTP response starts.
	if !committed && recovery.MissingAgentPayload() && openai.IsCodexOfficialClientRequestStrict(c.Request.UserAgent()) {
		status = http.StatusBadRequest
	}
	markOpenAIRecoveryFailure(c, recovery, protocol, phase, nil, status)
	if !committed && !recovery.RetryAt.IsZero() {
		seconds := max(int64(1), int64((time.Until(recovery.RetryAt)+time.Second-1)/time.Second))
		c.Header("Retry-After", strconv.FormatInt(seconds, 10))
	}
	h.handleStreamingAwareErrorWithCode(c, status, recovery.ClientType(), recovery.ClientCode(), recovery.ClientMessage(), committed, false)
	return true
}

type openAIWSRecoveryBoundary struct {
	request *gin.Context
	phase   string
}

func (boundary *openAIWSRecoveryBoundary) observeAttempt(unsent bool) {
	if !unsent {
		boundary.phase = "forwarding"
	} else if boundary.phase == "before_dispatch" {
		boundary.phase = "before_upstream_write"
	}
}

func (boundary openAIWSRecoveryBoundary) addWriteState(event map[string]any) *bool {
	if boundary.phase != "before_dispatch" && boundary.phase != "before_upstream_write" {
		return nil
	}
	switch event["status"] {
	case http.StatusConflict, http.StatusBadRequest, http.StatusUnprocessableEntity:
		event["phase"], event["request_written"] = boundary.phase, false
	}
	return boolPointer(false)
}

// The socket has already upgraded when initial scheduling runs. Send the full
// recovery guidance as an error event; close reasons alone are length limited.
func (h *OpenAIGatewayHandler) handleOpenAIWSAgentRecoveryError(ctx context.Context, conn *coderws.Conn, err error, boundaries ...openAIWSRecoveryBoundary) bool {
	var recovery *service.OpenAIAgentRecoveryError
	if !errors.As(err, &recovery) {
		return false
	}
	event := map[string]any{
		"type": "error", "status": recovery.HTTPStatus(),
		"error": map[string]string{"type": recovery.ClientType(), "code": recovery.ClientCode(), "message": recovery.ClientMessage()},
	}
	if len(boundaries) > 0 && boundaries[0].request != nil {
		boundary := boundaries[0]
		written := boundary.addWriteState(event)
		status := recovery.HTTPStatus()
		if written != nil && !*written && recovery.MissingAgentPayload() && openai.IsCodexOfficialClientRequestStrict(boundary.request.Request.UserAgent()) {
			status = http.StatusBadRequest
			event["status"] = status
		}
		markOpenAIRecoveryFailure(boundary.request, recovery, "websocket", boundary.phase, written, status)
	}
	payload, _ := json.Marshal(event)
	writeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_ = service.WriteCapturedWSClient(writeCtx, conn, coderws.MessageText, payload)
	status, reason := coderws.StatusPolicyViolation, recovery.ClientCode()
	if !recovery.RetryAt.IsZero() {
		status = coderws.StatusTryAgainLater
		reason += "; retry after " + recovery.RetryAt.UTC().Format(time.RFC3339)
	}
	closeOpenAIClientWS(conn, status, reason)
	return true
}

func boolPointer(value bool) *bool { return &value }

func markOpenAIRecoveryFailure(c *gin.Context, recovery *service.OpenAIAgentRecoveryError, protocol, phase string, written *bool, status int) {
	turn := 0
	if value, ok := c.Get(service.OpsStreamTurnKey); ok {
		turn, _ = value.(int)
	}
	requestID, _ := c.Request.Context().Value(ctxkey.RequestID).(string)
	writeState := "unknown"
	if written != nil {
		writeState = strconv.FormatBool(*written)
	}
	logctx := logger.IntoContext(c.Request.Context(), logger.FromContext(c.Request.Context()).With(zap.String("request_id", requestID), zap.Int("turn", turn), zap.String("protocol", protocol), zap.String("phase", phase), zap.String("request_written", writeState)))
	service.LogOpenAIAgentRecoveryRefusal(logctx, recovery)
	service.MarkOpsStreamErrorValue(c, service.OpsStreamError{
		ErrType: recovery.ClientType(), Code: recovery.ClientCode(), Message: recovery.ClientMessage(),
		IntendedStatus: status, CountTowardsSLA: true, NonStream: protocol == "http",
		RecoveryFailure: &service.OpsRecoveryFailure{Protocol: protocol, Phase: phase, RequestWritten: written, Subreason: recovery.InternalSubreason(), Controls: recovery.RecoveryControlsDiagnostic()},
	})
}
