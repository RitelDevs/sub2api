package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

const balanceRecoverySnapshotSQL = `SELECT jsonb_build_object(
 'id', id, 'platform', platform, 'type', type, 'status', status,
 'schedulable', schedulable, 'error_message', COALESCE(error_message, ''),
 'updated_at', updated_at, 'credentials', credentials, 'extra', extra,
 'proxy_id', proxy_id, 'parent_account_id', parent_account_id)
FROM accounts WHERE id = $1 AND deleted_at IS NULL`

func (r *accountRepository) GetAccountBalanceRecoverySnapshot(ctx context.Context, id int64) (*service.AccountBalanceRecoverySnapshot, error) {
	return r.balanceRecoverySnapshot(ctx, id, false)
}

func (r *accountRepository) balanceRecoverySnapshot(ctx context.Context, id int64, lock bool) (*service.AccountBalanceRecoverySnapshot, error) {
	if id <= 0 {
		return nil, service.ErrAccountNotFound
	}
	client := clientFromContext(ctx, r.client)
	query := balanceRecoverySnapshotSQL
	if lock {
		query += " FOR UPDATE"
	}
	var raw []byte
	if err := scanSingleRow(ctx, client, query, []any{id}, &raw); err != nil {
		return nil, translatePersistenceError(err, service.ErrAccountNotFound, nil)
	}
	var snapshot service.AccountBalanceRecoverySnapshot
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		return nil, err
	}
	// Manual timer writers lock this same account before inserting/cancelling.
	// A separate statement after acquiring the row lock sees their committed work.
	err := scanSingleRow(ctx, client, `SELECT EXISTS (SELECT 1 FROM account_schedulable_timers WHERE account_id = $1 AND status = 'pending')`, []any{id}, &snapshot.PendingManualTimer)
	if err != nil {
		return nil, err
	}
	return &snapshot, nil
}

func (r *accountRepository) RecoverAccountBalanceIfObserved(ctx context.Context, id int64, req service.AccountBalanceRecoveryRequest) (*service.AccountBalanceRecoveryResult, error) {
	if err := service.ValidateAccountBalanceRecoveryRequest(req); err != nil {
		return nil, err
	}
	if dbent.TxFromContext(ctx) != nil {
		return r.recoverAccountBalanceInTx(ctx, id, req)
	}
	tx, err := r.client.Tx(ctx)
	if errors.Is(err, dbent.ErrTxStarted) {
		return r.recoverAccountBalanceInTx(ctx, id, req)
	}
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	result, err := r.recoverAccountBalanceInTx(dbent.NewTxContext(ctx, tx), id, req)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	r.syncSchedulerAccountSnapshotDetached(ctx, id)
	return result, nil
}

func (r *accountRepository) recoverAccountBalanceInTx(ctx context.Context, id int64, req service.AccountBalanceRecoveryRequest) (*service.AccountBalanceRecoveryResult, error) {
	snapshot, err := r.balanceRecoverySnapshot(ctx, id, true)
	if err != nil {
		return nil, err
	}
	preview, err := service.CheckAccountBalanceRecoveryObservation(snapshot, req, time.Now().UTC())
	if err != nil {
		return nil, err
	}
	client := clientFromContext(ctx, r.client)
	result := &service.AccountBalanceRecoveryResult{AccountID: id, Status: service.StatusActive, Schedulable: *req.TargetSchedulable, IndependentLimitsPreserved: true, FundingEvidence: preview.BalanceEvidence.State}
	if result.FundingEvidence != "fresh_positive" {
		result.FundingEvidence = "owner_confirmed"
	}
	// Intentionally do not call ClearError/RecoverAccountState/SetSchedulable:
	// those broad operations clear independent restrictions or cancel timers.
	err = scanSingleRow(ctx, client, `UPDATE accounts SET status = 'active', error_message = NULL, schedulable = $2, updated_at = NOW()
WHERE id = $1 AND deleted_at IS NULL RETURNING updated_at`, []any{id, *req.TargetSchedulable}, &result.UpdatedAt)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrAccountNotFound, nil)
	}
	if err := enqueueSchedulerOutbox(ctx, client, service.SchedulerOutboxEventAccountChanged, &id, nil, nil); err != nil {
		return nil, err
	}
	return result, nil
}

// Error status excludes the account from dispatch. Keep the independent switch
// as scheduling intent, just as recoverable OpenAI OAuth errors do. In particular,
// an in-flight 403 can never turn a manual pause back on.
// The result is false for stale identities or ineligible account state. A true
// result includes an atomic outbox write and, for an owned transaction, commit.
// Callers supplying a transaction must defer runtime notifications until commit.
func (r *accountRepository) SetUpstreamBalanceError(ctx context.Context, a *service.Account) (bool, error) {
	return r.setUpstreamBalanceBlock(ctx, a, nil)
}

func (r *accountRepository) SetOpenAIWalletCooldownIfMatch(ctx context.Context, account *service.Account, until time.Time) (bool, error) {
	if account == nil {
		return false, service.ErrAccountNilInput
	}
	if !account.IsOpenAIApiKey() || service.UpstreamBalanceProtectionEnabled(account) || !until.After(time.Now()) {
		return false, nil
	}
	return r.setUpstreamBalanceBlock(ctx, account, &until)
}

func (r *accountRepository) setUpstreamBalanceBlock(ctx context.Context, account *service.Account, cooldown *time.Time) (bool, error) {
	if account == nil {
		return false, service.ErrAccountNilInput
	}
	if account.Type != service.AccountTypeAPIKey {
		return false, nil
	}
	if dbent.TxFromContext(ctx) != nil {
		return r.setUpstreamBalanceBlockInTx(ctx, account, cooldown)
	}
	tx, err := r.client.Tx(ctx)
	if errors.Is(err, dbent.ErrTxStarted) {
		return r.setUpstreamBalanceBlockInTx(ctx, account, cooldown)
	}
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback() }()
	applied, err := r.setUpstreamBalanceBlockInTx(dbent.NewTxContext(ctx, tx), account, cooldown)
	if err != nil || !applied {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	r.syncSchedulerAccountSnapshot(ctx, account.ID)
	return true, nil
}

func (r *accountRepository) setUpstreamBalanceBlockInTx(ctx context.Context, account *service.Account, cooldown *time.Time) (bool, error) {
	credentials, err := json.Marshal(account.Credentials)
	if err != nil {
		return false, err
	}
	client := clientFromContext(ctx, r.client)
	// Hold the captured proxy configuration stable through the account CAS and
	// outbox write, including edits that retain the same proxy ID.
	proxyMatches, err := lockAndMatchProbeProxyIdentity(ctx, client, account)
	if err != nil || !proxyMatches {
		return false, err
	}
	var proxyID any
	if account.ProxyID != nil {
		proxyID = *account.ProxyID
	}
	var result sql.Result
	if cooldown != nil {
		enabled, _ := account.Extra[service.UpstreamBillingProbeEnabledExtraKey].(bool)
		result, err = client.ExecContext(ctx, `
  WITH changed AS (
   UPDATE accounts SET temp_unschedulable_until = $1, temp_unschedulable_reason = $2, updated_at = clock_timestamp()
   WHERE id = $3 AND deleted_at IS NULL AND platform = 'openai' AND type = 'apikey'
    AND status = 'active' AND COALESCE(error_message, '') = '' AND schedulable = TRUE
    AND credentials = $4::jsonb AND proxy_id IS NOT DISTINCT FROM $5
    AND COALESCE(extra @> '{"upstream_billing_probe_enabled":true}'::jsonb, FALSE) = $6
    AND temp_unschedulable_until IS NOT DISTINCT FROM $7 AND COALESCE(temp_unschedulable_reason, '') = $8
    AND (temp_unschedulable_until IS NULL OR temp_unschedulable_until <= clock_timestamp() OR temp_unschedulable_reason = $2)
    AND (temp_unschedulable_until IS NULL OR temp_unschedulable_until < $1) AND $1 > clock_timestamp()
    AND (auto_pause_on_expired = FALSE OR expires_at IS NULL OR expires_at > clock_timestamp())
   RETURNING id
  )
  INSERT INTO scheduler_outbox (event_type, account_id)
  SELECT $9, id FROM changed
 `, *cooldown, string(service.OpenAIWalletExhaustedReason), account.ID, string(credentials), proxyID, enabled,
			account.TempUnschedulableUntil, account.TempUnschedulableReason, service.SchedulerOutboxEventAccountChanged)
	} else {
		result, err = client.ExecContext(ctx, `
  WITH changed AS (
   UPDATE accounts SET status = 'error', error_message = $2, updated_at = clock_timestamp()
   WHERE id = $1 AND deleted_at IS NULL AND type = 'apikey' AND platform = $3
    AND credentials = $4::jsonb AND proxy_id IS NOT DISTINCT FROM $5 AND schedulable = TRUE
    AND (status = 'active' OR (status = 'error' AND error_message = $2))
    AND (NOT $7::boolean OR (
     extra @> '{"upstream_billing_probe_enabled":true}'::jsonb
     AND (status <> 'active' OR COALESCE(error_message, '') = '')
     AND (auto_pause_on_expired = FALSE OR expires_at IS NULL OR expires_at > clock_timestamp())
    ))
   RETURNING id
  )
  INSERT INTO scheduler_outbox (event_type, account_id)
  SELECT $6, id FROM changed
 `, account.ID, service.UpstreamBalanceExhaustedError, account.Platform, string(credentials), proxyID, service.SchedulerOutboxEventAccountChanged, service.UpstreamBalanceProtectionEnabled(account))
	}
	if err != nil {
		return false, err
	}
	affected, err := result.RowsAffected()
	return affected > 0, err
}

// Called inside the snapshot writer's transaction, before its own updated_at
// change. The snapshot, recovery and outbox either all commit or all roll back.
// A newer failure, manual edit, disable or key change invalidates the observation.
func applyUpstreamBalanceInTx(ctx context.Context, executor sqlExecutor, account *service.Account, snapshot *service.UpstreamBillingProbeSnapshot) error {
	if account == nil || snapshot == nil || !account.Schedulable || account.UpdatedAt.IsZero() || snapshot.LastAttemptAt.Before(account.UpdatedAt) {
		return nil
	}
	now := time.Now()
	if account.Status == service.StatusActive && account.ErrorMessage == "" && service.UpstreamBalanceProtectionEnabled(account) && service.UpstreamBalanceConfirmsExhaustion(snapshot, now) {
		_, err := executor.ExecContext(ctx, `
  UPDATE accounts SET status = 'error', error_message = $3, updated_at = clock_timestamp()
  WHERE id = $1 AND deleted_at IS NULL AND type = 'apikey' AND platform = $2
   AND status = 'active' AND COALESCE(error_message, '') = '' AND schedulable = TRUE
   AND updated_at = $4 AND extra @> '{"upstream_billing_probe_enabled":true}'::jsonb
   AND (auto_pause_on_expired = FALSE OR expires_at IS NULL OR expires_at > clock_timestamp())
 `, account.ID, account.Platform, service.UpstreamBalanceExhaustedError, account.UpdatedAt)
		return err
	}
	if !service.IsUpstreamBalanceRecoveryPending(account) || !service.UpstreamBalanceAllowsRecovery(snapshot, now) {
		return nil
	}
	_, err := executor.ExecContext(ctx, `
  UPDATE accounts SET status = 'active', error_message = '', updated_at = clock_timestamp()
  WHERE id = $1 AND deleted_at IS NULL AND type = 'apikey' AND platform = $2
   AND status = 'error' AND error_message = $3 AND schedulable = TRUE
   AND updated_at = $4
   AND (auto_pause_on_expired = FALSE OR expires_at IS NULL OR expires_at > clock_timestamp())
 `, account.ID, account.Platform, service.UpstreamBalanceExhaustedError, account.UpdatedAt)
	return err
}
