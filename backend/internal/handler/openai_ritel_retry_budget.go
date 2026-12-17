package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

const (
	// maxOpenAIRoute429SameAccountRetries bounds request-scoped same-account
	// retries on structured route_rate_limit_exceeded 429s when no eligible
	// API fallback is available (1 initial attempt + up to 3 retries = 4 total).
	maxOpenAIRoute429SameAccountRetries = 3
)

// newOpenAIConcurrencyHelper builds the OpenAI Responses concurrency helper
// with a 15s initial wait-heartbeat delay when running on the default 10s
// interval, preserving standard HTTP 429/503 + Retry-After for short waits
// while keeping long waits alive every 10s thereafter.
func newOpenAIConcurrencyHelper(concurrencyService *service.ConcurrencyService, pingInterval time.Duration) *ConcurrencyHelper {
	helper := NewConcurrencyHelper(concurrencyService, SSEPingFormatComment, pingInterval)
	if pingInterval == defaultPingInterval {
		helper.WithInitialPingDelay(defaultPingInitialDelay)
	}
	return helper
}

// responsesRetryableStreamErrorCode maps transient upstream HTTP statuses to
// Codex-CLI-retryable OpenAI Responses error codes when an SSE response.failed
// terminal event must be emitted after headers were already flushed.
func responsesRetryableStreamErrorCode(statusCode int) string {
	switch statusCode {
	case http.StatusTooManyRequests:
		return "rate_limit_exceeded"
	case 529, http.StatusServiceUnavailable:
		return "server_is_overloaded"
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusGatewayTimeout:
		return "server_error"
	default:
		return ""
	}
}

// openAIRitelRoute429Budget holds request-scoped retry/escape state so fresh
// UpstreamFailoverError objects cannot reset per-request bounds.
type openAIRitelRoute429Budget struct {
	apiEscapeUsed            bool
	route429SameAccountCount int
	lastPinnedAccount        *service.Account
	lastPinnedFailoverErr    *service.UpstreamFailoverError
}

func (b *openAIRitelRoute429Budget) allowSameAccountRetry(failoverErr *service.UpstreamFailoverError) bool {
	if b == nil || failoverErr == nil {
		return true
	}
	if failoverErr.StatusCode == http.StatusTooManyRequests &&
		!failoverErr.SameAccountRetryDeadline.IsZero() &&
		failoverErr.SameAccountRetryMax <= 0 &&
		service.IsOpenAIRouteRateLimitExceededBody(failoverErr.ResponseBody) {
		return b.route429SameAccountCount < maxOpenAIRoute429SameAccountRetries
	}
	return true
}

func (b *openAIRitelRoute429Budget) recordSameAccountRetry(account *service.Account, failoverErr *service.UpstreamFailoverError) {
	if b == nil {
		return
	}
	b.lastPinnedAccount = account
	b.lastPinnedFailoverErr = failoverErr
	if failoverErr != nil &&
		failoverErr.StatusCode == http.StatusTooManyRequests &&
		service.IsOpenAIRouteRateLimitExceededBody(failoverErr.ResponseBody) {
		b.route429SameAccountCount++
	}
}

func (b *openAIRitelRoute429Budget) clearPinned() {
	if b == nil {
		return
	}
	b.lastPinnedAccount = nil
	b.lastPinnedFailoverErr = nil
}

func isSameAccountRetryOwnerUnavailableErr(err error) bool {
	return err != nil &&
		errors.Is(err, service.ErrNoAvailableAccounts) &&
		strings.Contains(err.Error(), "same-account retry owner unavailable")
}
