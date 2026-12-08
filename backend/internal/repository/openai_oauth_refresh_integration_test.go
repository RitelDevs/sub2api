//go:build integration

package repository

import (
	"context"
	"maps"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// Read through a second database connection on both sides of COMMIT. No
// scheduler can see the new Free account with its old paid mapping.
func TestOpenAIRefreshPublishesFreeMappingWithCooldownRelease(t *testing.T) {
	ctx := context.Background()
	repo := newAccountRepositoryWithSQL(integrationEntClient, integrationDB, nil)
	account := mustCreateAccount(t, integrationEntClient, &service.Account{
		Name: "refresh-atomic-free", Platform: service.PlatformOpenAI,
		Credentials: map[string]any{"access_token": "old", "refresh_token": "old-rt", "plan_type": "pro", "model_mapping": map[string]string{"sol": "sol", "luna": "luna"}},
		Extra:       map[string]any{"operator_setting": true},
	})
	t.Cleanup(func() {
		_, err := integrationDB.ExecContext(ctx, "DELETE FROM scheduler_outbox WHERE account_id=$1", account.ID)
		require.NoError(t, err)
		require.NoError(t, integrationEntClient.Account.DeleteOneID(account.ID).Exec(ctx))
	})
	const marker = "synthetic-rejection-1"
	until := time.Now().Add(10 * time.Minute)
	applied, err := repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, "old", until, marker)
	require.NoError(t, err)
	require.True(t, applied)
	applied, err = repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, "old", until.Add(time.Hour), marker)
	require.NoError(t, err)
	require.False(t, applied, "duplicate 401 must not extend a hold")
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "old", marker, "different-rt", "", until, "held")
	require.NoError(t, err)
	require.False(t, applied)
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "old", marker, "old-rt", "different-version", until, "held")
	require.NoError(t, err)
	require.False(t, applied)
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "old", marker, "old-rt", "", until, "")
	require.NoError(t, err)
	require.True(t, applied)
	expected, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.Equal(t, marker, expected.TempUnschedulableReason)
	require.Contains(t, expected.Extra, service.OpenAIRejectedTokenRetryAfterKey)
	tx, err := integrationEntClient.Tx(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback() }()
	writerCtx, cancel := context.WithTimeout(dbent.NewTxContext(ctx, tx), 5*time.Second)
	defer cancel()
	// A scoped administrator's outer transaction already owns this row lock.
	_, err = tx.Client().ExecContext(writerCtx, "SELECT id FROM accounts WHERE id=$1 FOR UPDATE", account.ID)
	require.NoError(t, err)
	next := map[string]any{"access_token": "new", "refresh_token": "new-rt", "plan_type": "free", "model_mapping": map[string]string{"luna": "luna"}}
	applied, err = repo.CommitOpenAIOAuthRefresh(writerCtx, expected, next, "", nil)
	require.NoError(t, err)
	require.True(t, applied)
	before, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.False(t, before.IsSchedulable())
	require.Equal(t, "pro", before.GetCredential("plan_type"))
	require.Contains(t, before.GetModelMapping(), "sol")
	require.NoError(t, tx.Commit())
	after, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.True(t, after.IsSchedulable())
	require.Nil(t, after.TempUnschedulableUntil)
	require.Equal(t, "free", after.GetCredential("plan_type"))
	require.Equal(t, map[string]string{"luna": "luna"}, after.GetModelMapping())
	wantExtra := maps.Clone(expected.Extra)
	delete(wantExtra, service.OpenAIRejectedTokenMarkerKey)
	delete(wantExtra, service.OpenAIRejectedTokenRetryAfterKey)
	require.Equal(t, wantExtra, after.Extra)
	applied, err = repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, "old", until, marker)
	require.NoError(t, err)
	require.False(t, applied, "a delayed 401 must not quarantine the new token")
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "old", marker, "old-rt", "", until, "OpenAI OAuth credential refresh requires reauthorization")
	require.NoError(t, err)
	require.False(t, applied)
	var events int
	require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT count(*) FROM scheduler_outbox WHERE account_id=$1", account.ID).Scan(&events))
	require.Equal(t, 3, events)
}

// Only the rejected credential generation can start a refresh. A known
// transient rejection may release that attempt while preserving the 401 hold.
func TestOpenAIRejectedRefreshAttemptCAS(t *testing.T) {
	ctx := t.Context()
	tx := testEntTx(t)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	account := mustCreateAccount(t, tx.Client(), &service.Account{Name: "refresh-attempt-cas", Platform: service.PlatformOpenAI, Credentials: map[string]any{"access_token": "access", "refresh_token": "refresh", "_token_version": "1"}})
	const marker = "fixture-rejected-access"
	until := time.Now().Add(10 * time.Minute)
	ok, err := repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, "access", until, marker)
	require.NoError(t, err)
	require.True(t, ok)
	snapshot, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	for _, key := range []string{"access_token", "refresh_token", "_token_version"} {
		stale := *snapshot
		stale.Credentials = maps.Clone(snapshot.Credentials)
		stale.Credentials[key] = "obsolete"
		applied, err := repo.BeginOpenAIRejectedTokenRefresh(ctx, &stale, "stale-attempt")
		require.NoError(t, err)
		require.False(t, applied, key)
	}
	const attempt = "fixture-generation-1"
	applied, err := repo.BeginOpenAIRejectedTokenRefresh(ctx, snapshot, attempt)
	require.NoError(t, err)
	require.True(t, applied)
	applied, err = repo.BeginOpenAIRejectedTokenRefresh(ctx, snapshot, attempt)
	require.NoError(t, err)
	require.False(t, applied)
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "access", marker, "refresh", "0", until, "")
	require.NoError(t, err)
	require.False(t, applied)
	current, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.Equal(t, attempt, current.GetExtraString(service.OpenAIRejectedTokenAttemptKey))
	applied, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, account.ID, "access", marker, "refresh", "1", until, "")
	require.NoError(t, err)
	require.True(t, applied)
	current, err = repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.NotContains(t, current.Extra, service.OpenAIRejectedTokenAttemptKey)
	require.Contains(t, current.Extra, service.OpenAIRejectedTokenRetryAfterKey)
	require.Equal(t, marker, current.TempUnschedulableReason)
	require.False(t, current.IsSchedulable())
}

func TestOpenAIRefreshLateVerifiedResultAfterUnknown(t *testing.T) {
	for _, operatorHold := range []string{"", "manual account investigation"} {
		t.Run("operator_hold="+operatorHold, func(t *testing.T) {
			ctx := t.Context()
			tx := testEntTx(t)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			a := mustCreateAccount(t, tx.Client(), &service.Account{Name: "late-rotation", Platform: service.PlatformOpenAI, Credentials: map[string]any{"access_token": "old", "refresh_token": "old-rt"}})
			until := time.Now().Add(time.Hour)
			ok, err := repo.MarkOpenAIRejectedAccessToken(ctx, a.ID, "old", until, "rejected")
			require.NoError(t, err)
			require.True(t, ok)
			snapshot, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			ok, err = repo.BeginOpenAIRejectedTokenRefresh(ctx, snapshot, service.OpenAIRefreshAttemptFingerprint("old", "old-rt", ""))
			require.NoError(t, err)
			require.True(t, ok)
			attempt, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			ok, err = repo.RecordOpenAIRejectedTokenRefreshFailure(ctx, a.ID, "old", "rejected", "old-rt", "", until, service.OpenAIRefreshOutcomeUnknownReason)
			require.NoError(t, err)
			require.True(t, ok)
			if operatorHold != "" {
				require.NoError(t, repo.SetError(ctx, a.ID, operatorHold))
			}
			ok, err = repo.CommitOpenAIOAuthRefresh(ctx, attempt, map[string]any{"access_token": "new", "refresh_token": "new-rt"}, "", nil)
			require.NoError(t, err)
			require.True(t, ok)
			current, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			require.Equal(t, "new", current.GetOpenAIAccessToken())
			require.Equal(t, operatorHold, current.ErrorMessage)
			require.Equal(t, operatorHold == "", current.IsSchedulable())
		})
	}
}

func TestOpenAIRefreshPreservesConcurrentPolicyAndQuarantine(t *testing.T) {
	ctx := t.Context()
	tx := testEntTx(t)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	account := mustCreateAccount(t, tx.Client(), &service.Account{Name: "refresh-cas", Platform: service.PlatformOpenAI, Credentials: map[string]any{"access_token": "old", "refresh_token": "rt"}})
	until := time.Now().Add(time.Hour)
	_, err := repo.MarkOpenAIRejectedAccessToken(ctx, account.ID, "old", until, "marker")
	require.NoError(t, err)
	snapshot, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	next := map[string]any{"access_token": "new", "refresh_token": "new-rt"}
	revision := "newer-template"
	applied, err := repo.CommitOpenAIOAuthRefresh(ctx, snapshot, next, "", &revision)
	require.NoError(t, err)
	require.False(t, applied, "missing or superseded template")
	require.NoError(t, repo.UpdateExtra(ctx, account.ID, map[string]any{"openai_passthrough_model_filter": true}))
	applied, err = repo.CommitOpenAIOAuthRefresh(ctx, snapshot, next, "", nil)
	require.NoError(t, err)
	require.False(t, applied, "a later routing edit must be re-evaluated")
	snapshot, err = repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.NoError(t, repo.UpdateExtra(ctx, account.ID, map[string]any{"observation_counter": 42}))
	require.NoError(t, repo.SetTempUnschedulable(ctx, account.ID, until.Add(time.Hour), "manual-investigation"))
	applied, err = repo.CommitOpenAIOAuthRefresh(ctx, snapshot, next, "", nil)
	require.NoError(t, err)
	require.True(t, applied)
	after, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.Equal(t, "manual-investigation", after.TempUnschedulableReason)
	require.False(t, after.IsSchedulable())
	require.Equal(t, true, after.Extra["openai_passthrough_model_filter"])
	require.EqualValues(t, 42, after.Extra["observation_counter"])
}

func TestOpenAIRefreshWorkerEntitlementGuard(t *testing.T) {
	ctx := t.Context()
	tx := testEntTx(t)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	account := mustCreateAccount(t, tx.Client(), &service.Account{Name: "refresh-worker-guard", Platform: service.PlatformOpenAI, Credentials: map[string]any{"access_token": "old", "refresh_token": "old-rt"}})
	task := mustCreateOpenAIReauthCallbackTask(t, tx, account.ID)
	guard := service.OpenAIReauthEntitlementGuard{ExpectedExtra: account.Extra, ExpectedStatus: account.Status, ExpectedError: account.ErrorMessage, Quarantine: "review workspace"}
	// A lost worker lease cannot change the account or its task outcome.
	applied, err := repo.ApplyOpenAIOAuthReauth(ctx, task, "old-worker", account.ID, account.Credentials, account.Credentials, nil, guard)
	require.NoError(t, err)
	require.False(t, applied)
	require.NoError(t, repo.SetError(ctx, account.ID, "later operator hold"))
	applied, err = repo.ApplyOpenAIOAuthReauth(ctx, task, "worker", account.ID, account.Credentials, account.Credentials, nil, guard)
	require.NoError(t, err)
	require.False(t, applied)
	current, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	guard.ExpectedStatus, guard.ExpectedError = current.Status, current.ErrorMessage
	applied, err = repo.ApplyOpenAIOAuthReauth(ctx, task, "worker", account.ID, current.Credentials, current.Credentials, nil, guard)
	require.NoError(t, err)
	require.True(t, applied)
	current, err = repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.Equal(t, service.StatusError, current.Status)
	require.False(t, current.IsSchedulable())
	require.Equal(t, "old", current.GetCredential("access_token"))
	var status, reason string
	require.NoError(t, scanSingleRow(ctx, tx, "SELECT status,error_message FROM openai_oauth_reauth_tasks WHERE id=$1", []any{task}, &status, &reason))
	require.Equal(t, service.OpenAIOAuthReauthStatusFailed, status)
	require.Equal(t, guard.Quarantine, reason)
}
