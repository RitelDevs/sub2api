package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

const (
	OpenAIRejectedTokenMarkerKey      = "openai_oauth_rejected_token"
	OpenAIRejectedTokenAttemptKey     = "openai_oauth_refresh_attempt"
	OpenAIRefreshOutcomeUnknownReason = "OpenAI OAuth rotation outcome unknown; verify stored credentials before retrying"
	OpenAIRejectedTokenRetryAfterKey  = "openai_oauth_rejected_token_retry_after"
	openAIRejectedTokenPrefix         = "OpenAI OAuth rejected access token: "
)

var errOpenAIRejectedTokenPending = errors.New("OpenAI OAuth credential refresh pending")

type openAIRejectedTokenRepository interface {
	BeginOpenAIRejectedTokenRefresh(context.Context, *Account, string) (bool, error)
	MarkOpenAIRejectedAccessToken(ctx context.Context, id int64, accessToken string, until time.Time, reason string) (bool, error)
	RecordOpenAIRejectedTokenRefreshFailure(ctx context.Context, id int64, accessToken, marker, expectedRefreshToken, expectedVersion string, retryAfter time.Time, holdReason string) (bool, error)
}

// ErrOpenAIRefreshOutcomeUnknown means the upstream may have consumed the
// refresh token but did not return a usable rotation result.
var ErrOpenAIRefreshOutcomeUnknown = errors.New("OpenAI OAuth rotation outcome unknown")

type openAIRefreshOutcomeGuardKey struct{}

func WithOpenAIRefreshOutcomeGuard(ctx context.Context) context.Context {
	return context.WithValue(ctx, openAIRefreshOutcomeGuardKey{}, true)
}

func OpenAIRefreshOutcomeGuarded(ctx context.Context) bool {
	return ctx.Value(openAIRefreshOutcomeGuardKey{}) == true
}

type openAIRejectedTokenKey struct{}
type openAIRejectedTokenSyncKey struct{}
type openAIRejectedTokenDispositionKey struct{}

func openAIRejectedTokenFingerprint(token string) string {
	if token == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// OpenAIRefreshAttemptFingerprint binds the intent to one version of a grant.
// Only the digest is stored alongside the account's rejection marker.
func OpenAIRefreshAttemptFingerprint(accessToken, refreshToken, version string) string {
	generation, _ := json.Marshal([3]string{accessToken, refreshToken, version})
	return openAIRejectedTokenFingerprint(string(generation))
}

func openAIRefreshGeneration(account *Account) string {
	return OpenAIRefreshAttemptFingerprint(account.GetOpenAIAccessToken(), account.GetOpenAIRefreshToken(), account.GetCredential("_token_version"))
}

func openAIRefreshAttemptPending(account *Account) bool {
	attempt := account.GetExtraString(OpenAIRejectedTokenAttemptKey)
	return attempt != "" && attempt == openAIRefreshGeneration(account)
}

func withOpenAIRejectedAccessToken(ctx context.Context, token string) context.Context {
	return withOpenAIRejectedTokenFingerprint(ctx, openAIRejectedTokenFingerprint(token))
}

func withOpenAIRejectedTokenFingerprint(ctx context.Context, fingerprint string) context.Context {
	return context.WithValue(ctx, openAIRejectedTokenKey{}, fingerprint)
}

func openAIRejectedTokenFingerprintFromContext(ctx context.Context) string {
	fingerprint, _ := ctx.Value(openAIRejectedTokenKey{}).(string)
	return fingerprint
}

func isOpenAIRecoverableToken401(status int, headers http.Header, body []byte) bool {
	if !isOpenAIExplicitAccountCredential401(status, headers, body) {
		return false
	}
	switch strings.ToLower(extractUpstreamErrorCode(body)) {
	case "invalid_token", "access_token_invalid", "token_expired", "access_token_expired":
		return true
	}
	return false
}

func hasOpenAIRejectedAccessToken(account *Account) bool {
	if account == nil || account.Extra == nil {
		return false
	}
	marker, _ := account.Extra[OpenAIRejectedTokenMarkerKey].(string)
	return marker != "" && account.GetOpenAIAccessToken() != "" && marker == openAIRejectedTokenPrefix+openAIRejectedTokenFingerprint(account.GetOpenAIAccessToken())
}

func openAIRejectedTokenInBackoff(account *Account) bool {
	retryAfter, _ := toInt64(account.Extra[OpenAIRejectedTokenRetryAfterKey])
	return retryAfter > time.Now().Unix()
}

func (s *RateLimitService) markOpenAIRejectedAccessToken(ctx context.Context, repo openAIRejectedTokenRepository, account *Account, digest string) bool {
	if versioned, _ := ctx.Value(openAIRejectedTokenDispositionKey{}).(*bool); versioned != nil {
		*versioned = true
	}
	token := account.GetOpenAIAccessToken()
	if openAIRejectedTokenFingerprint(token) != digest {
		fresh, err := s.accountRepo.GetByID(ctx, account.ID)
		if err != nil || fresh == nil || openAIRejectedTokenFingerprint(fresh.GetOpenAIAccessToken()) != digest {
			return false
		}
		account, token = fresh, fresh.GetOpenAIAccessToken()
	}
	minutes := s.cfg.RateLimit.OAuth401CooldownMinutes
	if minutes <= 0 {
		minutes = 10
	}
	until := time.Now().Add(time.Duration(minutes) * time.Minute)
	applied, err := repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, token, until, openAIRejectedTokenPrefix+digest)
	if err != nil {
		slog.Error("openai_rejected_token_mark_failed", "account_id", account.ID, "error", err)
		return true
	}
	if !applied {
		return false
	}
	// The conditional row update and its scheduler invalidation own this block.
	// Adding an independent in-memory block here could outlive a faster rotation.
	if s.tokenCacheInvalidator != nil {
		if err := s.tokenCacheInvalidator.InvalidateToken(ctx, account); err != nil {
			slog.Warn("oauth_401_invalidate_cache_failed", "account_id", account.ID, "error", err)
		}
	}
	select {
	case s.rejectedTokenWake <- account.ID:
	default: /* periodic scan covers a full queue */
	}
	return true
}

// RefreshRejectedAccessToken joins the same per-account lock as the background
// scanner. A remote lock holder may publish a result during the bounded wait.
func (p *OpenAITokenProvider) RefreshRejectedAccessToken(ctx context.Context, original *Account, fingerprint string) (*Account, error) {
	if p == nil || p.refreshAPI == nil || p.executor == nil || p.accountRepo == nil || original == nil || fingerprint == "" {
		return nil, errOpenAIRejectedTokenPending
	}
	ctx, cancel := context.WithTimeout(context.WithValue(ctx, openAIRejectedTokenSyncKey{}, fingerprint), 5*time.Second)
	defer cancel()
	result, err := p.refreshAPI.RefreshIfNeeded(ctx, original, p.executor, openAITokenRefreshSkew)
	if err != nil {
		return nil, err
	}
	if result.LockHeld {
		ticker := time.NewTicker(50 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-ticker.C:
			}
			fresh, err := p.accountRepo.GetByID(ctx, original.ID)
			if err != nil {
				return nil, err
			}
			if fresh == nil || !fresh.IsActive() || !hasOpenAIRejectedAccessToken(fresh) || openAIRejectedTokenInBackoff(fresh) {
				result.Account = fresh
				break
			}
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	account := result.Account
	if account == nil || account.ID != original.ID || !account.IsOpenAIOAuth() || !account.IsSchedulable() || account.GetOpenAIAccessToken() == "" || openAIRejectedTokenFingerprint(account.GetOpenAIAccessToken()) == fingerprint {
		return nil, errOpenAIRejectedTokenPending
	}
	return account, nil
}

// The periodic scan also runs this account if a wake is coalesced or another
// process holds the lock. Re-read it before spending provider capacity.
func (s *TokenRefreshService) refreshRejectedToken(ctx context.Context, id int64) {
	ctx, cancel := context.WithTimeout(ctx, s.attemptTimeout())
	defer cancel()
	account, err := s.accountRepo.GetByID(ctx, id)
	if err != nil || !hasOpenAIRejectedAccessToken(account) || !account.IsActive() || openAIRejectedTokenInBackoff(account) {
		return
	}
	for _, registration := range s.registrations {
		if registration.platform != PlatformOpenAI {
			continue
		}
		state := &tokenRefreshProviderState{service: s, registration: registration, rateGate: s.providerRateGate(PlatformOpenAI), poolGate: s.providerConcurrencyGate(PlatformOpenAI)}
		if err := s.refreshWithRetryWithRateGate(ctx, account, registration.refresher, registration.executor, 0, state); err != nil && !errors.Is(err, errRefreshSkipped) {
			slog.Warn("openai_rejected_token_background_refresh_failed", "account_id", id, "error", err)
		}
		return
	}
}

// Keep a failed rotation fenced even if its original HTTP deadline elapsed.
// Only the same rejected generation may enter retry backoff or reauthorization.
func (api *OAuthRefreshAPI) recordRejectedTokenFailure(parent context.Context, account *Account, cause error) (*OAuthRefreshResult, error) {
	repo, ok := api.accountRepo.(openAIRejectedTokenRepository)
	if !ok {
		return nil, &providerConfigurationRefreshError{err: errors.New("OpenAI rejected token repository unavailable")}
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(parent), defaultRefreshPostPersistCleanupTimeout)
	defer cancel()
	holdReason := ""
	switch {
	case errors.Is(cause, ErrOpenAIRefreshOutcomeUnknown):
		holdReason = OpenAIRefreshOutcomeUnknownReason
	case isNonRetryableRefreshError(cause) && !isSharedProviderRefreshError(cause):
		holdReason = "OpenAI OAuth credential refresh requires reauthorization"
	}
	applied, err := repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, account.GetOpenAIAccessToken(), account.GetExtraString(OpenAIRejectedTokenMarkerKey),
		account.GetOpenAIRefreshToken(), account.GetCredential("_token_version"), time.Now().Add(tokenRefreshTempUnschedDuration), holdReason)
	if err != nil {
		return nil, &providerCycleContainmentRefreshError{err: fmt.Errorf("record rejected token refresh failure: %w", err)}
	}
	if !applied {
		latest, err := api.accountRepo.GetByID(ctx, account.ID)
		if err != nil || latest == nil {
			return nil, &providerCycleContainmentRefreshError{err: errOAuthRefreshAccountRereadFailed}
		}
		return &OAuthRefreshResult{Account: latest}, nil
	}
	if holdReason != "" {
		slog.Error("openai_rejected_token_requires_review", "account_id", account.ID, "reason", holdReason)
	}
	// A transient failure belongs to this account. The durable backoff supersedes
	// generic retry exhaustion, which could overwrite an unrelated hold.
	return &OAuthRefreshResult{Account: account}, fmt.Errorf("%w: %w", errOpenAIRejectedTokenPending, cause)
}
