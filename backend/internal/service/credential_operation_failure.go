package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

// CredentialOperationFailure is a projection of one persisted operation, never
// of the account's current status. Every string is an allowlisted enum.
type CredentialOperationFailure struct {
	Category   string     `json:"category"`
	Code       string     `json:"code"`
	Stage      string     `json:"stage"`
	Action     string     `json:"action"`
	OccurredAt *time.Time `json:"occurred_at,omitempty"`
}

// CredentialOperationError carries a safe code from the actual token response.
// No response body or exception text is retained in the error chain.
type CredentialOperationError struct {
	Code  string
	cause error
}

func (e *CredentialOperationError) Error() string { return e.cause.Error() }
func (e *CredentialOperationError) Unwrap() error { return e.cause }

func NewCredentialOperationRefreshError(status int, body []byte) error {
	rawCode, code := credentialOperationEnvelopeSignal(body)
	if code == "unknown" {
		switch {
		case status == 429:
			code = "rate_limited"
		case status >= 500:
			code = "service_error"
		}
	}
	// Retain the invalid_grant marker used by the existing refresh race recovery
	// and retry policy. Classification does not change that policy's semantics.
	marker := code
	if safe := credentialOperationRefreshMarker(rawCode); safe != "" {
		marker = safe
	}
	return &CredentialOperationError{Code: code, cause: infraerrors.New(502, "OPENAI_OAUTH_TOKEN_REFRESH_FAILED", fmt.Sprintf("token refresh failed: status %d, code %s", status, marker))}
}

func credentialOperationRefreshMarker(code string) string {
	if credentialOperationCode(code) != "unknown" {
		return code
	}
	switch code {
	case "invalid_client", "unauthorized_client", "invalid_scope":
		return code
	}
	return ""
}

type CredentialOperationRefreshRecorder interface {
	RecordRefreshFailure(context.Context, int64, string, time.Time) error
}

func refreshOperationFailure(err error, at *time.Time) *CredentialOperationFailure {
	var operationError *CredentialOperationError
	var networkError interface{ Timeout() bool }
	code := "unknown"
	if errors.As(err, &operationError) {
		code = operationError.Code
	} else if errors.Is(err, context.DeadlineExceeded) {
		code = "timeout"
	} else if errors.As(err, &networkError) {
		code = "transport_error"
		if networkError.Timeout() {
			code = "timeout"
		}
	} else if infraerrors.Reason(err) == "OPENAI_OAUTH_REQUEST_FAILED" || infraerrors.Reason(err) == "OPENAI_OAUTH_PROXY_REQUIRED" {
		code = "transport_error"
	} else if err != nil {
		code = credentialOperationText(err.Error())
	}
	return credentialOperationFailure(code, "refresh_token", at)
}

// Keep provider aliases at the input boundary; only canonical codes are stored.
func credentialOperationCode(code string) string {
	switch code {
	case "phone_verification_required", "phone_number_required", "phone_required", "phone_binding_required",
		"phone_verification_failed", "phone_number_submit_failed", "phone_code_send_failed", "phone_code_verify_failed",
		"phone_otp_incorrect", "phone_otp_invalid", "phone_code_invalid", "phone_channel_unsupported",
		"phone_request_rejected", "phone_number_unsupported", "phone_country_unsupported",
		"phone_region_not_supported", "phone_country_not_supported", "unsupported_phone_country",
		"unsupported_phone_region", "phone_failed", "invalid_phone_otp", "invalid_phone_otp_code",
		"wrong_phone_otp", "wrong_phone_otp_code":
		return "phone_verification_required"
	case "account_deactivated", "account_banned", "account_disabled", "account_suspended", "user_suspended",
		"user_deactivated", "user_disabled", "account_blocked", "account_locked", "user_blocked", "user_locked":
		return "account_deactivated"
	case "account_deleted", "user_deleted", "deleted_account", "deleted_user", "account_not_found",
		"user_not_found", "email_not_found", "email_does_not_exist", "no_such_account", "unknown_account", "unknown_user":
		return "account_deleted"
	case "account_retired":
		return "account_retired"
	case "auth_failed", "invalid_token", "token_invalid", "requires_relogin", "invalid_grant", "revoked",
		"token_invalidated", "token_revoked", "refresh_token_reused", "refresh_token_invalidated",
		"invalid_refresh_token", "token_expired", "app_session_terminated", "session_unavailable",
		"session_invalid", "oauth_login_required":
		return "requires_relogin"
	case "password_rejected", "invalid_password", "incorrect_password", "password_verification_failed",
		"password_incorrect", "password_invalid", "password_mismatch", "bad_password", "password_failed",
		"credentials_rejected", "credentials_invalid", "invalid_credentials", "incorrect_credentials",
		"bad_credentials", "password_reset_required", "password_change_required":
		return "password_rejected"
	case "totp_rejected", "mfa_required", "otp_required", "email_verification_required", "interaction_required",
		"mfa_verification_failed", "mfa_code_incorrect", "mfa_code_invalid", "mfa_code_expired", "mfa_failed",
		"invalid_mfa_code", "incorrect_mfa_code", "wrong_mfa_code", "expired_mfa_code",
		"invalid_totp", "invalid_totp_code", "incorrect_totp", "wrong_totp", "wrong_totp_code",
		"totp_invalid", "totp_expired", "expired_totp", "oauth_mfa_challenge_invalid",
		"email_otp_incorrect", "email_otp_expired", "email_otp_verification_failed", "email_otp_flow_incomplete",
		"email_code_invalid", "email_code_expired", "email_code_failed", "email_flow_incomplete",
		"oauth_email_verification_required", "wrong_email_otp_code", "expired_email_otp_code":
		return "mfa_required"
	case "security_check", "security_check_required", "challenge_required", "security_challenge_required",
		"security_challenge", "human_verification", "human_verification_required", "captcha_required",
		"session_blocked_by_cyber_policy", "cyber_policy":
		return "security_check"
	case "access_denied", "authorization_denied", "permission_denied":
		return "authorization_denied"
	case "rate_limit_exceeded", "rate_limit_error", "rate_limited", "too_many_requests",
		"local_rate_limited", "local_verification_rate_limited", "local_rate_wait_timeout",
		"too_many_attempts", "service_busy", "server_busy", "pending_limit", "queue_full", "queue_timeout":
		return "rate_limited"
	case "timeout", "request_timeout", "worker_timeout", "idle_timeout", "upstream_timeout", "task_timeout", "timed_out":
		return "timeout"
	case "transport_error", "connection_error", "proxy_unavailable", "upstream_network_error", "network_error":
		return "transport_error"
	case "server_error", "service_unavailable", "service_error", "session_fetch_failed", "session_failed",
		"upstream_unavailable", "upstream_error", "upstream_rejected", "runtime_unavailable",
		"storage_unavailable", "temporary_storage_unavailable", "authorization_failed",
		"workspace_selection_failed", "workspace_failed", "callback_failed",
		"oauth_authorization_incomplete", "oauth_failed", "oauth_token_exchange_failed", "oauth_output_missing",
		"oauth_workspace_selection_failed", "oauth_organization_selection_failed", "oauth_account_selection_failed",
		"oauth_callback_code_missing", "oauth_state_mismatch", "oauth_pkce_missing", "oauth_redirect_limit",
		"oauth_page_unhandled", "oauth_request_rejected", "oauth_response_invalid",
		"oauth_additional_step_required", "oauth_upstream_error", "invalid_response":
		return "service_error"
	}
	return "unknown"
}

// Exact full-message compatibility only. Substrings in prose, negations,
// quoted user input, URLs and arbitrary provider messages are never evidence.
func credentialOperationText(text string) string {
	switch text {
	case "You must provide a phone number to continue.", "Phone verification required.":
		return "phone_verification_required"
	case "Your account has been deactivated.":
		return "account_deactivated"
	case "Your account has been deleted.":
		return "account_deleted"
	case "Your account has been deleted or deactivated.", "This account has been deleted or deactivated.":
		return "account_retired"
	case "invalid token", "unauthorized", "account has no access token", "credential was rejected", "upstream returned 401":
		return "requires_relogin"
	case "worker timeout", "password/TOTP protocol timed out":
		return "timeout"
	case accountTokenGuardV2PolicyBlocked:
		return "authorization_denied"
	}
	return credentialOperationCode(text)
}

// Only the top-level error envelope is authoritative. Do not search arbitrary
// nested input/message/debug fields. A nonempty unknown code blocks text fallback.
func credentialOperationEnvelope(body []byte) string {
	_, code := credentialOperationEnvelopeSignal(body)
	return code
}

// Select the authoritative structured signal once for both display and refresh
// policy. An explicit code, even unknown or malformed, blocks type/message.
func credentialOperationEnvelopeSignal(body []byte) (string, string) {
	fields, ok := credentialOperationObject(body)
	if !ok {
		return "", "unknown"
	}
	var oauthCode string
	if json.Unmarshal(fields["error"], &oauthCode) == nil {
		return oauthCode, credentialOperationCode(oauthCode)
	}
	fields, ok = credentialOperationObject(fields["error"])
	if !ok {
		return "", "unknown"
	}
	value := func(key string) string {
		var text string
		_ = json.Unmarshal(fields[key], &text)
		return text
	}
	if _, exists := fields["code"]; exists {
		code := value("code")
		return code, credentialOperationCode(code)
	}
	if kind := value("type"); credentialOperationRefreshMarker(kind) != "" {
		return kind, credentialOperationCode(kind)
	}
	return "", credentialOperationText(value("message"))
}

func credentialOperationObject(body []byte) (map[string]json.RawMessage, bool) {
	if len(body) > 32768 {
		return nil, false
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return nil, false
	}
	fields := make(map[string]json.RawMessage)
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok {
			return nil, false
		}
		if _, duplicate := fields[key]; duplicate {
			return nil, false
		}
		var value json.RawMessage
		if decoder.Decode(&value) != nil {
			return nil, false
		}
		fields[key] = value
	}
	if _, err := decoder.Token(); err != nil {
		return nil, false
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, false
	}
	return fields, true
}

func credentialOperationFailure(code, stage string, at *time.Time) *CredentialOperationFailure {
	code = credentialOperationCode(code)
	category, action := code, "review_diagnostics"
	switch code {
	case "phone_verification_required":
		action = "complete_phone_verification"
	case "account_deactivated", "account_deleted", "account_retired":
		action = "contact_provider"
	case "requires_relogin":
		action = "reauthorize"
	case "password_rejected":
		action = "update_password"
	case "mfa_required":
		action = "complete_verification"
	case "email_otp_required":
		action = "complete_email_verification"
	case "security_check", "authorization_denied":
		action = "review_authorization"
	case "rate_limited", "timeout", "transport_error", "service_error":
		action = "check_service_later"
	}
	if !validLocalProtocolStage(stage) && stage != "inspection" && stage != "refresh_token" && stage != "http_request" && stage != "event_stream" && stage != "terminal_result" && stage != "credentials_validation" && stage != "credentials_submit" {
		stage = "unknown"
	}
	return &CredentialOperationFailure{Category: category, Code: code, Stage: stage, Action: action, OccurredAt: at}
}

// SafeCredentialOperationFailure also protects repository observation writes.
func SafeCredentialOperationFailure(code, stage string, at *time.Time) *CredentialOperationFailure {
	return credentialOperationFailure(code, stage, at)
}

func storedRefreshFailure(record AccountTokenGuardV2Record) *CredentialOperationFailure {
	if record.LastRefreshFailureAt == nil && record.RefreshFailureCode == "" {
		return nil
	}
	return credentialOperationFailure(record.RefreshFailureCode, "refresh_token", record.LastRefreshFailureAt)
}

func credentialOperationDetail(code string) string {
	return "credential_operation_failed stage=inspection code=" + credentialOperationCode(code)
}

func probeOperationFailure(state, detail string, at *time.Time) *CredentialOperationFailure {
	if state == AccountTokenGuardV2ProbeOK || state == AccountTokenGuardV2ProbePending || state == "" {
		return nil
	}
	var code string
	if value, ok := strings.CutPrefix(detail, "credential_operation_failed stage=inspection code="); ok {
		value, _, _ = strings.Cut(value, ";")
		code = credentialOperationCode(value)
	} else {
		code = credentialOperationText(detail)
	}
	return credentialOperationFailure(code, "inspection", at)
}

func safeProbeOperationDetail(state, detail string) string {
	if state == AccountTokenGuardV2ProbeOK {
		return "credential accepted"
	}
	if failure := probeOperationFailure(state, detail, nil); failure != nil {
		return credentialOperationDetail(failure.Code)
	}
	return ""
}

func reauthOperationFailure(record *OpenAIOAuthReauthTaskRecord, diagnostic *ReauthDiagnostic) *CredentialOperationFailure {
	if record.Status != OpenAIOAuthReauthStatusFailed && record.Error == "" {
		return nil
	}
	stage, code := "unknown", credentialOperationText(record.Error)
	if diagnostic != nil {
		// Only the local worker can observe the interactive email prompt.
		if diagnostic.Stage == "email_verification" && diagnostic.Reason == "email_otp_required" {
			return &CredentialOperationFailure{Code: diagnostic.Reason, Category: diagnostic.Reason, Stage: diagnostic.Stage, Action: "complete_email_verification", OccurredAt: record.FinishedAt}
		}
		stage, code = diagnostic.Stage, credentialOperationCode(diagnostic.Reason)
		if diagnostic.Reason == "http_rejected" {
			switch {
			case diagnostic.HTTPStatus == 429:
				code = "rate_limited"
			case diagnostic.HTTPStatus >= 500:
				code = "service_error"
			case diagnostic.HTTPStatus == 401 || diagnostic.HTTPStatus == 403:
				code = "authorization_denied"
			}
		}
	}
	return credentialOperationFailure(code, stage, record.FinishedAt)
}
