package service

import (
	"errors"
	"net/http"
	"time"
)

var errOpenAIAgentRecoveryUnavailable = errors.New("encrypted agent continuation has no unchanged compatible route")

// OpenAIAgentRecoveryError is a local compatibility refusal, not a failure of
// the entire account pool. Reasons contain no route IDs, credentials or input.
type OpenAIAgentRecoveryError struct {
	diagnostic     *openAIRecoveryDiagnostics
	noRebuildRoute bool
	missingPayload bool
	Reason         string
	RetryAt        time.Time
}

func unreadableAgentPayloadError(r *openAIAgentRecoveryRequest, missing bool) error {
	d := r.diagnostics
	d.subreason = "agent_payload_unreadable"
	return &OpenAIAgentRecoveryError{Reason: "readable_history_unsupported", diagnostic: &d, missingPayload: missing}
}

func emptyTaskAgentRecoveryError(r *openAIAgentRecoveryRequest) error {
	d := openAIRecoveryDiagnostics{}
	if r != nil {
		d = r.diagnostics
	}
	d.subreason = "empty_task"
	return &OpenAIAgentRecoveryError{Reason: "readable_intent_missing", diagnostic: &d, missingPayload: true}
}

// Only the initial lookup can prove an unresolvable current payload. A
// rejected account or an unavailable store is a separate recovery condition.
func (e *OpenAIAgentRecoveryError) MissingAgentPayload() bool {
	if !e.missingPayload || !e.RetryAt.IsZero() {
		return false
	}
	return e.InternalSubreason() == "agent_payload_unreadable" || e.InternalSubreason() == "empty_task"
}

func (e *OpenAIAgentRecoveryError) Error() string { return e.ClientMessage() }
func (e *OpenAIAgentRecoveryError) Unwrap() error { return errOpenAIAgentRecoveryUnavailable }
func (e *OpenAIAgentRecoveryError) ClientCode() string {
	if e.Reason == "continuation_history_missing" {
		return "previous_response_not_found"
	}
	return "encrypted_agent_recovery_" + e.Reason
}
func (e *OpenAIAgentRecoveryError) HTTPStatus() int {
	switch e.Reason {
	case "continuation_history_missing":
		return http.StatusBadRequest
	case "readable_intent_missing", "readable_history_unsupported":
		return http.StatusUnprocessableEntity
	case "owner_rate_limited":
		return http.StatusTooManyRequests
	case "owner_overloaded":
		return http.StatusServiceUnavailable
	default:
		return http.StatusConflict
	}
}
func (e *OpenAIAgentRecoveryError) ClientType() string {
	switch e.HTTPStatus() {
	case http.StatusTooManyRequests:
		return "rate_limit_error"
	case http.StatusServiceUnavailable:
		return "server_error"
	default:
		return "invalid_request_error"
	}
}
func (e *OpenAIAgentRecoveryError) ClientMessage() string {
	var reason, action string
	switch e.Reason {
	case "continuation_history_missing":
		return "The previous response cannot be continued on this connection. Retry with the complete original input and no previous_response_id. The current request was not sent upstream; preserve existing tool results and do not execute tools again."
	case "readable_intent_missing":
		if e.InternalSubreason() == "empty_task" {
			return "The new task has no readable task text or completed context from which a provider conversation can be built. Send the task or a short summary as readable text. No generation or tool was replayed."
		}
		return "The current request has no readable task or summary from which a new provider conversation can be built. Continue in this conversation with a brief description of the current task and completed work. Do not repeat completed tools. The opaque contents are unavailable; no generation or tool was replayed."
	case "readable_history_unsupported":
		if e.InternalSubreason() == "agent_payload_unreadable" {
			return "The current agent message has a header but no readable payload. Keep the original conversation and use its compatible route or supply the actual task or reply as readable text. Do not repeat completed tools."
		}
		return "The supplied history has an unsupported readable representation. Preserve this conversation and provide a readable task summary with completed tool results. No provider state was transferred and no generation or tool was replayed."
	case "http_previous_response_unsupported":
		reason = "HTTP previous_response_id continuation is unsupported for this encrypted agent owner."
		action = "For HTTP continuation, send the complete original history without previous_response_id; current permissions and route compatibility still apply. Waiting alone will not make this request supported. Do not replay tool results while an earlier delivery is uncertain."
	case "owner_rate_limited", "owner_overloaded":
		reason = "The proven encrypted agent owner is temporarily rate limited."
		if e.Reason == "owner_overloaded" {
			reason = "The proven encrypted agent owner is temporarily overloaded."
		}
		action = "Wait until " + e.RetryAt.UTC().Format(time.RFC3339) + " (estimated), then resume this same conversation with its complete history. Compatibility records are retained through that window; current permissions and route compatibility will be checked again. Do not resubmit tool results while an earlier delivery is uncertain."
	case "owner_conflict":
		switch e.InternalSubreason() {
		case "tool_provenance_unknown", "tool_provenance_changed", "tool_provenance_task_changed":
			return "The gateway could not verify the tool history for this task. Preserve the original conversation and completed results. If the problem persists, start a new conversation with a summary of the work. Do not replay tools."
		}
		reason = "The encrypted agent items have conflicting compatible owners."
		action = "Ask the administrator to verify the original compatible owner; do not switch accounts or replay tool results."
	case "route_changed":
		reason = "The proven encrypted agent route or credentials changed."
		action = "Ask the administrator to verify the original compatible route and current authorized credentials before continuing."
	case "wire_changed":
		reason = "The proven encrypted agent transport changed."
		action = "Ask the administrator to verify the original endpoint, adapter and model before continuing."
	case "delivery_pending":
		reason = "The encrypted agent producer has not confirmed delivery yet."
		action = "Wait for the producer's current request to finish and check its outcome before continuing; do not resend tool results while delivery is uncertain."
	case "store_unavailable":
		reason = "Encrypted agent compatibility records are temporarily unavailable."
		action = "Ask the administrator to check the shared compatibility store; do not clear its records or switch accounts to bypass this refusal."
	default:
		reason = "The proven encrypted agent owner is currently unavailable."
		action = "Ask the administrator to check the original account's access and availability; ordinary account switching cannot establish compatibility."
	}
	return reason + " Preserve this task and context. " + action
}

func openAIAgentRecoveryError(reason string) error {
	return &OpenAIAgentRecoveryError{Reason: reason}
}

// Preserve completed upstream accounting while propagating downstream failure.
// This is never eligible for retry/failover, even if no bytes were delivered.
type openAINonStreamingDeliveryError struct{ err error }

func (e *openAINonStreamingDeliveryError) Error() string { return e.err.Error() }
func (e *openAINonStreamingDeliveryError) Unwrap() error { return e.err }

// InternalSubreason exposes only a fixed diagnostic category for persistence.
func (e *OpenAIAgentRecoveryError) InternalSubreason() string {
	if e == nil || e.diagnostic == nil {
		return "unknown"
	}
	return safeOpenAIRecoverySubreason(e.diagnostic.subreason)
}
