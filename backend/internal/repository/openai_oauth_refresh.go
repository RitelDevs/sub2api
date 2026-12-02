package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

// These fields participate in 401 recovery, model admission and quality policy.
// Usage observations in extra may change while an upstream rotation is in flight.
var openAIRefreshPolicyExtraKeys = []string{
	service.OpenAIRejectedTokenMarkerKey, service.OpenAIRejectedTokenAttemptKey, "openai_passthrough", "openai_oauth_passthrough", "openai_passthrough_model_filter",
	"openai_account_defaults_revision", "openai_account_defaults_identity_fingerprint", "quality_candy", "quality_model_results",
	"astra_model_disabled", "astra_model_empty_mapping", "astra_model_blocked_keys",
	"openai_excel_bps", "openai_excel_bps_models", service.GatewayBorrowAccountQualityModeKey,
	service.GatewayBorrowAccountQualityPendingKey, service.GatewayBorrowInitialReadyKey,
}

var _ service.OpenAIRefreshEntitlementRepository = (*accountRepository)(nil)

func (r *accountRepository) OpenAIRefreshAccountDefaults(ctx context.Context) (*service.OpenAIAccountDefaultsConfig, string, error) {
	scoped := r.accountTransactionScope(ctx)
	cfg, err := service.GetOAuthAutoConfig(ctx, NewSettingRepository(scoped.client))
	if err != nil || !cfg.Enabled || cfg.Platform != service.PlatformOpenAI || cfg.OpenAIAccountDefaults == nil || !cfg.OpenAIAccountDefaults.Enabled {
		return nil, cfg.Revision, err
	}
	return cfg.OpenAIAccountDefaults, cfg.Revision, nil
}

// The durable marker survives the temporary scheduling hold. A new request
// after the hold expires still cannot get the rejected version from cache/DB.
func (r *accountRepository) MarkOpenAIRejectedAccessToken(ctx context.Context, id int64, accessToken string, until time.Time, reason string) (bool, error) {
	if accessToken == "" || reason == "" {
		return false, nil
	}
	result, err := r.sql.ExecContext(ctx, `
		WITH updated AS (
			UPDATE accounts SET
				extra = (COALESCE(extra, '{}'::jsonb) - $7::text) || jsonb_build_object($5::text, $4::text),
				temp_unschedulable_reason = CASE WHEN COALESCE(temp_unschedulable_until, NOW()) <= NOW() THEN $4 ELSE temp_unschedulable_reason END,
				temp_unschedulable_until = CASE WHEN COALESCE(temp_unschedulable_until, NOW()) <= NOW() THEN $3 ELSE temp_unschedulable_until END,
				updated_at = NOW()
			WHERE id = $1 AND platform = 'openai' AND type = 'oauth' AND status = 'active'
				AND deleted_at IS NULL AND parent_account_id IS NULL
				AND credentials->>'access_token' = $2 AND NULLIF(BTRIM(credentials->>'refresh_token'), '') IS NOT NULL
				AND LOWER(TRIM(COALESCE(credentials->>'auth_mode',''))) NOT IN ('personalaccesstoken','personal_access_token','agentidentity','agent_identity')
				AND LOWER(TRIM(COALESCE(credentials->>'openai_auth_mode',''))) NOT IN ('personalaccesstoken','personal_access_token')
				AND extra->>$5::text IS DISTINCT FROM $4
			RETURNING id
		) INSERT INTO scheduler_outbox(event_type,account_id) SELECT $6,id FROM updated
	`, id, accessToken, until, reason, service.OpenAIRejectedTokenMarkerKey, service.SchedulerOutboxEventAccountChanged, service.OpenAIRejectedTokenRetryAfterKey)
	return r.finishOpenAIRefreshMutation(ctx, id, result, err)
}

// Commit the intent before the first possible POST. The rejection marker already
// blocks scheduling, so claiming the grant doesn't require a scheduler event.
func (r *accountRepository) BeginOpenAIRejectedTokenRefresh(ctx context.Context, a *service.Account, generation string) (bool, error) {
	result, err := r.sql.ExecContext(ctx, `UPDATE accounts
		SET extra = extra || jsonb_build_object($6::text, $7::text), updated_at = NOW()
		WHERE id = $1 AND platform = 'openai' AND type = 'oauth' AND status = 'active'
		  AND deleted_at IS NULL AND parent_account_id IS NULL
		  AND credentials->>'access_token' = $2 AND credentials->>'refresh_token' = $3
		  AND COALESCE(credentials->>'_token_version','') = $4 AND extra->>$8::text = $5
		  AND extra->>$6::text IS DISTINCT FROM $7 AND extra->>$9::text IS NOT DISTINCT FROM $10`,
		a.ID, a.GetOpenAIAccessToken(), a.GetOpenAIRefreshToken(), a.GetCredential("_token_version"), a.GetExtraString(service.OpenAIRejectedTokenMarkerKey),
		service.OpenAIRejectedTokenAttemptKey, generation, service.OpenAIRejectedTokenMarkerKey, service.OpenAIRejectedTokenRetryAfterKey, a.Extra[service.OpenAIRejectedTokenRetryAfterKey])
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	return n == 1, err
}

func (r *accountRepository) RecordOpenAIRejectedTokenRefreshFailure(ctx context.Context, id int64, accessToken, marker, expectedRefreshToken, expectedVersion string, retryAfter time.Time, holdReason string) (bool, error) {
	result, err := r.sql.ExecContext(ctx, `
		WITH updated AS (
			UPDATE accounts SET
				status = CASE WHEN $5 <> '' THEN 'error' ELSE status END,
				error_message = CASE WHEN $5 <> '' THEN $5 ELSE error_message END,
				extra = (CASE WHEN $5 = '' THEN extra - $11::text ELSE extra END) || jsonb_build_object($7::text, $4::bigint), updated_at = NOW()
			WHERE id = $1 AND platform = 'openai' AND type = 'oauth' AND status = 'active'
				AND deleted_at IS NULL AND parent_account_id IS NULL
				AND credentials->>'access_token' = $2 AND extra->>$6::text = $3
				AND credentials->>'refresh_token' = $9 AND COALESCE(credentials->>'_token_version','') = $10
				AND ($5 <> $12 OR extra->>$11::text = $13)
			RETURNING id
		) INSERT INTO scheduler_outbox(event_type,account_id) SELECT $8,id FROM updated
	`, id, accessToken, marker, retryAfter.Unix(), holdReason, service.OpenAIRejectedTokenMarkerKey, service.OpenAIRejectedTokenRetryAfterKey, service.SchedulerOutboxEventAccountChanged, expectedRefreshToken, expectedVersion, service.OpenAIRejectedTokenAttemptKey,
		service.OpenAIRefreshOutcomeUnknownReason, service.OpenAIRefreshAttemptFingerprint(accessToken, expectedRefreshToken, expectedVersion))
	return r.finishOpenAIRefreshMutation(ctx, id, result, err)
}

func (r *accountRepository) CommitOpenAIOAuthRefresh(ctx context.Context, expected *service.Account, credentials map[string]any, quarantine string, policyRevision *string) (bool, error) {
	if scoped := r.accountTransactionScope(ctx); scoped != r {
		// ScopedAdminCommitted publishes the cache update after the outer transaction commits.
		return scoped.CommitOpenAIOAuthRefresh(ctx, expected, credentials, quarantine, policyRevision)
	}
	if expected == nil {
		return false, errors.New("missing OpenAI refresh snapshot")
	}
	old, err := json.Marshal(normalizeJSONMap(expected.Credentials))
	if err != nil {
		return false, err
	}
	oldExtra, err := json.Marshal(normalizeJSONMap(expected.Extra))
	if err != nil {
		return false, err
	}
	next, err := json.Marshal(normalizeJSONMap(credentials))
	if err != nil {
		return false, err
	}
	// If another owner has replaced our cooldown, keep their reason and time.
	// The independent marker can be retired once a different token is durable.
	nextToken, _ := credentials["access_token"].(string)
	rotated := nextToken != "" && nextToken != expected.GetCredential("access_token")
	restoreAuthError := rotated && quarantine == "" && service.OpenAIRefreshCanRestoreAuthError(ctx, expected)
	releaseReason := expected.ErrorMessage
	if rotated && quarantine == "" && !restoreAuthError {
		// A verified result can arrive just after recovery marked its own intent
		// unknown. It may release that exact hold, even if recovery won the race.
		digest := service.OpenAIRefreshAttemptFingerprint(expected.GetOpenAIAccessToken(), expected.GetOpenAIRefreshToken(), expected.GetCredential("_token_version"))
		restoreAuthError = expected.GetExtraString(service.OpenAIRejectedTokenAttemptKey) == digest
		releaseReason = service.OpenAIRefreshOutcomeUnknownReason
	}
	result, err := r.sql.ExecContext(ctx, `
		WITH policy AS (
			SELECT value::jsonb->>'revision' AS revision FROM settings WHERE key=$10 AND $9::text IS NOT NULL FOR SHARE
		), updated AS (
			UPDATE accounts SET credentials = $2::jsonb,
				status = CASE WHEN $6 <> '' AND status = 'active' THEN 'error'
					WHEN $14 AND status = 'error' AND error_message = $15 THEN 'active' ELSE status END,
				error_message = CASE WHEN $6 <> '' AND status = 'active' THEN $6
					WHEN $14 AND status = 'error' AND error_message = $15 THEN '' ELSE error_message END,
				extra = CASE WHEN $7 THEN extra - $8::text - $11::text[] ELSE extra END,
				temp_unschedulable_until = CASE WHEN $6 = '' AND $7 AND temp_unschedulable_reason = extra->>$8::text THEN NULL ELSE temp_unschedulable_until END,
				temp_unschedulable_reason = CASE WHEN $6 = '' AND $7 AND temp_unschedulable_reason = extra->>$8::text THEN NULL ELSE temp_unschedulable_reason END,
				updated_at = NOW()
			WHERE id = $1 AND deleted_at IS NULL AND parent_account_id IS NULL AND platform = 'openai' AND type = 'oauth'
				AND credentials = $3::jsonb AND proxy_id IS NOT DISTINCT FROM $5
				AND NOT EXISTS (SELECT FROM unnest($13::text[]) AS k WHERE extra->k IS DISTINCT FROM $4::jsonb->k)
				AND ($9::text IS NULL OR EXISTS (SELECT FROM policy WHERE COALESCE(revision,'')=$9))
			RETURNING id
		) INSERT INTO scheduler_outbox(event_type,account_id) SELECT $12,id FROM updated
	`, expected.ID, string(next), string(old), string(oldExtra), expected.ProxyID, quarantine, rotated,
		service.OpenAIRejectedTokenMarkerKey, policyRevision, service.SettingKeyOAuthAutoConfig, pq.Array([]string{service.OpenAIRejectedTokenRetryAfterKey, service.OpenAIRejectedTokenAttemptKey}), service.SchedulerOutboxEventAccountChanged, pq.Array(openAIRefreshPolicyExtraKeys), restoreAuthError, releaseReason)
	return r.finishOpenAIRefreshMutation(ctx, expected.ID, result, err)
}

func (r *accountRepository) finishOpenAIRefreshMutation(ctx context.Context, id int64, result sql.Result, err error) (bool, error) {
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	if err != nil || n == 0 {
		return false, err
	}
	r.syncSchedulerAccountSnapshotDetached(ctx, id)
	return true, nil
}
