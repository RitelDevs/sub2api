//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/accounttimer"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func newBalanceRecoveryIntegrationAccount(t *testing.T) (*accountRepository, int64) {
	t.Helper()
	ctx := context.Background()
	client := testEntClient(t)
	a := mustCreateAccount(t, client, &service.Account{Name: t.Name(), Platform: service.PlatformAnthropic, Type: service.AccountTypeAPIKey, Status: service.StatusError, ErrorMessage: "Payment required (402): insufficient balance", Credentials: map[string]any{"api_key": "isolated-fake-key"}, Extra: map[string]any{"quality_state": "keep", "model_rate_limits": map[string]any{"test-model": "keep"}, "manual_annotation": "keep"}})
	until := time.Now().UTC().Truncate(time.Second).Add(24 * time.Hour)
	_, err := client.Account.UpdateOneID(a.ID).SetSchedulable(false).SetRateLimitedAt(until.Add(-time.Hour)).SetRateLimitResetAt(until).SetOverloadUntil(until).SetTempUnschedulableUntil(until).SetTempUnschedulableReason("independent").Save(ctx)
	require.NoError(t, err)
	_, err = integrationDB.ExecContext(ctx, "DELETE FROM scheduler_outbox WHERE account_id=$1", a.ID)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, err := integrationDB.ExecContext(ctx, "DELETE FROM account_schedulable_timers WHERE account_id=$1", a.ID)
		require.NoError(t, err)
		_, err = integrationDB.ExecContext(ctx, "DELETE FROM scheduler_outbox WHERE account_id=$1", a.ID)
		require.NoError(t, err)
		require.NoError(t, client.Account.DeleteOneID(a.ID).Exec(ctx))
	})
	return newAccountRepositoryWithSQL(client, integrationDB, nil), a.ID
}
func balanceRecoveryIntegrationRequest(t *testing.T, r *accountRepository, id int64, target bool) service.AccountBalanceRecoveryRequest {
	t.Helper()
	snapshot, err := r.GetAccountBalanceRecoverySnapshot(context.Background(), id)
	require.NoError(t, err)
	p, err := service.BuildAccountBalanceRecoveryPreview(snapshot, time.Now().UTC())
	require.NoError(t, err)
	require.True(t, p.Eligible, p.Reason)
	return service.AccountBalanceRecoveryRequest{ExpectedUpdatedAt: p.ExpectedUpdatedAt, ExpectedFingerprint: p.ExpectedFingerprint, TargetSchedulable: &target, FundingConfirmed: true, Confirm: true}
}
func balanceRecoveryIntegrationRow(t *testing.T, id int64, omitRecovery bool) string {
	t.Helper()
	query := "SELECT to_jsonb(a)::text FROM accounts a WHERE id=$1"
	if omitRecovery {
		query = "SELECT (to_jsonb(a)-ARRAY['status','error_message','schedulable','updated_at','ai_ops_revision'])::text FROM accounts a WHERE id=$1"
	}
	var row string
	require.NoError(t, integrationDB.QueryRowContext(context.Background(), query, id).Scan(&row))
	return row
}
func balanceRecoveryIntegrationOutbox(t *testing.T, id int64) int {
	t.Helper()
	var n int
	require.NoError(t, integrationDB.QueryRowContext(context.Background(), "SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1", id).Scan(&n))
	return n
}
func TestBalanceRecoveryPostgresPreservesIndependentColumnsAndTimer(t *testing.T) {
	for _, target := range []bool{false, true} {
		t.Run(map[bool]string{false: "retain false", true: "explicit enable"}[target], func(t *testing.T) {
			r, id := newBalanceRecoveryIntegrationAccount(t)
			ctx := context.Background()
			until := time.Now().Add(time.Hour)
			_, err := integrationDB.ExecContext(ctx, `INSERT INTO account_schedulable_timers(account_id,action,version,execute_at,timezone,requested_by,status,next_attempt_at) VALUES($1,'close',1,$2,'UTC',1,'cancelled',$2)`, id, until)
			require.NoError(t, err)
			var revisionBefore, revisionAfter int64
			require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT ai_ops_revision FROM accounts WHERE id=$1", id).Scan(&revisionBefore))
			before := balanceRecoveryIntegrationRow(t, id, true)
			var timerBefore string
			require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT to_jsonb(t)::text FROM account_schedulable_timers t WHERE account_id=$1", id).Scan(&timerBefore))
			req := balanceRecoveryIntegrationRequest(t, r, id, target)
			got, err := r.RecoverAccountBalanceIfObserved(ctx, id, req)
			require.NoError(t, err)
			require.Equal(t, target, got.Schedulable)
			require.True(t, got.IndependentLimitsPreserved)
			require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT ai_ops_revision FROM accounts WHERE id=$1", id).Scan(&revisionAfter))
			require.Equal(t, revisionBefore+1, revisionAfter)
			require.Equal(t, before, balanceRecoveryIntegrationRow(t, id, true))
			a, err := r.GetByID(ctx, id)
			require.NoError(t, err)
			require.Equal(t, service.StatusActive, a.Status)
			require.Empty(t, a.ErrorMessage)
			require.Equal(t, target, a.Schedulable)
			require.Equal(t, 1, balanceRecoveryIntegrationOutbox(t, id))
			var timerAfter string
			require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT to_jsonb(t)::text FROM account_schedulable_timers t WHERE account_id=$1", id).Scan(&timerAfter))
			require.Equal(t, timerBefore, timerAfter)
		})
	}
}
func TestBalanceRecoveryPostgresOuterRollbackIsAtomic(t *testing.T) {
	r, id := newBalanceRecoveryIntegrationAccount(t)
	ctx := context.Background()
	before := balanceRecoveryIntegrationRow(t, id, false)
	req := balanceRecoveryIntegrationRequest(t, r, id, true)
	tx, err := r.client.Tx(ctx)
	require.NoError(t, err)
	defer tx.Rollback()
	txctx := dbent.NewTxContext(ctx, tx)
	got, err := r.RecoverAccountBalanceIfObserved(txctx, id, req)
	require.NoError(t, err)
	require.Equal(t, service.StatusActive, got.Status)
	var inTxStatus string
	require.NoError(t, scanSingleRow(txctx, tx.Client(), "SELECT status FROM accounts WHERE id=$1", []any{id}, &inTxStatus))
	require.Equal(t, service.StatusActive, inTxStatus)
	require.Equal(t, before, balanceRecoveryIntegrationRow(t, id, false))
	require.Zero(t, balanceRecoveryIntegrationOutbox(t, id))
	require.NoError(t, tx.Rollback())
	require.Equal(t, before, balanceRecoveryIntegrationRow(t, id, false))
	require.Zero(t, balanceRecoveryIntegrationOutbox(t, id))
}

func waitBalanceRecoveryBlockedBy(t *testing.T, ctx context.Context, pid int) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		var blocked bool
		require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid)))`, pid).Scan(&blocked))
		if blocked {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("recovery did not reach the account row lock")
}
func TestBalanceRecoveryPostgresRejectsConcurrentTimerAndCredentialChange(t *testing.T) {
	for _, change := range []string{"pending timer", "credentials"} {
		t.Run(change, func(t *testing.T) {
			r, id := newBalanceRecoveryIntegrationAccount(t)
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			req := balanceRecoveryIntegrationRequest(t, r, id, true)
			manual, err := integrationDB.BeginTx(ctx, nil)
			require.NoError(t, err)
			defer manual.Rollback()
			var lockedID int64
			require.NoError(t, manual.QueryRowContext(ctx, "SELECT id FROM accounts WHERE id=$1 FOR UPDATE", id).Scan(&lockedID))
			var pid int
			require.NoError(t, manual.QueryRowContext(ctx, "SELECT pg_backend_pid()").Scan(&pid))
			if change == "pending timer" {
				_, err = manual.ExecContext(ctx, `INSERT INTO account_schedulable_timers(account_id,action,version,execute_at,timezone,requested_by,status,next_attempt_at) VALUES($1,'open',1,$2,'UTC',1,'pending',$2)`, id, time.Now().Add(time.Hour))
			} else {
				_, err = manual.ExecContext(ctx, `UPDATE accounts SET credentials=credentials || '{"api_key":"rotated-isolated-key"}'::jsonb,updated_at=NOW() WHERE id=$1`, id)
			}
			require.NoError(t, err)
			type outcome struct {
				result *service.AccountBalanceRecoveryResult
				err    error
			}
			done := make(chan outcome, 1)
			go func() { got, e := r.RecoverAccountBalanceIfObserved(ctx, id, req); done <- outcome{got, e} }()
			waitBalanceRecoveryBlockedBy(t, ctx, pid)
			require.NoError(t, manual.Commit())
			out := <-done
			require.Nil(t, out.result)
			require.Equal(t, 409, infraerrors.Code(out.err))
			require.Equal(t, "BALANCE_RECOVERY_CHANGED", infraerrors.Reason(out.err))
			a, err := r.GetByID(ctx, id)
			require.NoError(t, err)
			require.Equal(t, service.StatusError, a.Status)
			require.False(t, a.Schedulable)
			require.Zero(t, balanceRecoveryIntegrationOutbox(t, id))
			if change == "pending timer" {
				var status string
				require.NoError(t, integrationDB.QueryRowContext(ctx, "SELECT status FROM account_schedulable_timers WHERE account_id=$1", id).Scan(&status))
				require.Equal(t, "pending", status)
			}
		})
	}
}

func recoveryBalanceSnapshot() *service.UpstreamBillingProbeSnapshot {
	now := time.Now().UTC()
	fresh := now.Add(time.Hour)
	return &service.UpstreamBillingProbeSnapshot{Status: "ok", LastAttemptAt: now, Balance: &service.UpstreamBalanceSnapshot{
		Status: "ok", LastAttemptAt: now, ReceivedAt: &now, FreshUntil: &fresh,
		Data: map[string]any{"is_valid": true, "remaining": 10.0, "wallet_balance": 10.0},
	}}
}

func emptyWalletProbeSnapshot() *service.UpstreamBillingProbeSnapshot {
	snapshot := recoveryBalanceSnapshot()
	snapshot.Balance.HTTPStatus = 200
	snapshot.Balance.Data = map[string]any{
		"is_valid": true, "mode": "unrestricted", "unit": "USD", "remaining": 0.0, "wallet_balance": 0.0,
	}
	return snapshot
}

func TestUpstreamBalanceProbeProtectsAndRecoversWithoutClearingIndependentLimits(t *testing.T) {
	tx := testEntTx(t)
	ctx := dbent.NewTxContext(context.Background(), tx)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	until := time.Now().UTC().Add(time.Hour).Truncate(time.Microsecond)
	account := mustCreateAccount(t, tx.Client(), &service.Account{
		Name: "wallet-synthetic", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
		Credentials:      map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
		Extra:            map[string]any{service.UpstreamBillingProbeEnabledExtraKey: true, "quality_state": "isolated"},
		RateLimitResetAt: &until, OverloadUntil: &until,
	})
	require.NoError(t, repo.SetTempUnschedulable(ctx, account.ID, until, string(service.OpenAIWalletExhaustedReason)))
	before, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	write := func(observed *service.Account, snapshot *service.UpstreamBillingProbeSnapshot) *service.Account {
		t.Helper()
		require.NoError(t, repo.UpdateUpstreamBillingProbeSnapshot(ctx, observed, snapshot, nil, service.BillingGroupInfo{}))
		current, err := repo.GetByID(ctx, observed.ID)
		require.NoError(t, err)
		require.True(t, current.Schedulable)
		require.Equal(t, before.Credentials, current.Credentials)
		require.Equal(t, before.RateMultiplier, current.RateMultiplier)
		require.Equal(t, "isolated", current.Extra["quality_state"])
		require.Equal(t, before.RateLimitResetAt, current.RateLimitResetAt)
		require.Equal(t, before.OverloadUntil, current.OverloadUntil)
		require.Equal(t, before.TempUnschedulableUntil, current.TempUnschedulableUntil)
		require.Equal(t, before.TempUnschedulableReason, current.TempUnschedulableReason)
		return current
	}
	blocked := write(before, emptyWalletProbeSnapshot())
	require.True(t, service.IsUpstreamBalanceRecoveryPending(blocked))
	failed := recoveryBalanceSnapshot()
	failed.Balance.Status = service.UpstreamBillingProbeStatusFailed
	blocked = write(blocked, failed)
	require.True(t, service.IsUpstreamBalanceRecoveryPending(blocked))
	prior := blocked
	blocked = write(blocked, emptyWalletProbeSnapshot())
	require.ErrorIs(t, repo.UpdateUpstreamBillingProbeSnapshot(ctx, prior, recoveryBalanceSnapshot(), nil, service.BillingGroupInfo{}), service.ErrUpstreamBillingProbeIdentityChanged)
	refilled := write(blocked, recoveryBalanceSnapshot())
	require.Equal(t, service.StatusActive, refilled.Status)
	require.Empty(t, refilled.ErrorMessage)
	require.False(t, refilled.IsSchedulable())
}

func TestUpstreamBalanceProbeExhaustionGuard(t *testing.T) {
	for _, scenario := range []string{"active", "manual probe only", "official provider", "non-OpenAI", "manual pause", "other error", "old observation", "unknown", "stale revision", "probe disabled during query"} {
		t.Run(scenario, func(t *testing.T) {
			tx := testEntTx(t)
			ctx := dbent.NewTxContext(context.Background(), tx)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			fixture := &service.Account{
				Name: "wallet-" + scenario, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
				Extra:       map[string]any{service.UpstreamBillingProbeEnabledExtraKey: scenario != "manual probe only"},
			}
			if scenario == "official provider" {
				fixture.Credentials["base_url"] = "https://api.openai.com/v1"
			}
			if scenario == "non-OpenAI" {
				fixture.Platform = service.PlatformAnthropic
			}
			created := mustCreateAccount(t, tx.Client(), fixture)
			observed, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			snapshot := emptyWalletProbeSnapshot()
			switch scenario {
			case "manual pause":
				require.NoError(t, repo.SetSchedulable(ctx, created.ID, false))
			case "other error":
				require.NoError(t, repo.SetError(ctx, created.ID, "authentication failed"))
			case "stale revision":
				require.NoError(t, tx.Client().Account.UpdateOneID(created.ID).SetUpdatedAt(observed.UpdatedAt.Add(time.Second)).Exec(ctx))
			case "old observation":
				old := observed.UpdatedAt.Add(-time.Minute)
				snapshot.LastAttemptAt, snapshot.Balance.LastAttemptAt, snapshot.Balance.ReceivedAt = old, old, &old
			case "unknown":
				snapshot.Balance.Status = service.UpstreamBillingProbeStatusUnsupported
			case "probe disabled during query":
				require.NoError(t, repo.UpdateExtra(ctx, created.ID, map[string]any{service.UpstreamBillingProbeEnabledExtraKey: false}))
			}
			before, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			err = repo.UpdateUpstreamBillingProbeSnapshot(ctx, observed, snapshot, nil, service.BillingGroupInfo{})
			if scenario == "probe disabled during query" {
				require.ErrorIs(t, err, service.ErrUpstreamBillingProbeIdentityChanged)
			} else {
				require.NoError(t, err)
			}
			got, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			if scenario == "active" {
				require.True(t, service.IsUpstreamBalanceRecoveryPending(got))
				require.False(t, got.IsSchedulable())
				var changed int
				require.NoError(t, scanSingleRow(ctx, tx, `SELECT count(*) FROM scheduler_outbox WHERE account_id=$1 AND event_type=$2`, []any{got.ID, service.SchedulerOutboxEventAccountChanged}, &changed))
				require.Equal(t, 1, changed)
				return
			}
			require.Equal(t, before.Status, got.Status)
			require.Equal(t, before.ErrorMessage, got.ErrorMessage)
			require.Equal(t, before.Schedulable, got.Schedulable)
		})
	}
}

func TestNewAPIUpstreamBalanceProbeExhaustionAndRecovery(t *testing.T) {
	ctx := context.Background()
	account, _, site := newAPIIntegrationAccounts(t)
	auth := NewNewAPIAuthorizationRepository(integrationDB)
	require.NoError(t, auth.Save(ctx, &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "fixture-encrypted"}, []service.NewAPIBindingSave{{Account: account, TokenID: 3, Group: "default"}}))
	repo := newAccountRepositoryWithSQL(testEntClient(t), integrationDB, nil)
	binding, err := auth.GetBinding(ctx, account.ID)
	require.NoError(t, err)
	observed, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	for _, step := range []string{"empty", "top-up with ineligible key", "eligible"} {
		snapshot := recoveryBalanceSnapshot()
		if step == "empty" {
			snapshot = emptyWalletProbeSnapshot()
		}
		snapshot.Balance.Data["source"] = "new_api"
		snapshot.Balance.Data["recovery_ready"] = step != "top-up with ineligible key"
		require.NoError(t, auth.WriteSnapshot(ctx, observed, binding, snapshot))
		observed, err = repo.GetByID(ctx, account.ID)
		require.NoError(t, err)
		require.Equal(t, step == "eligible", observed.IsSchedulable(), step)
		require.Equal(t, step != "eligible", service.IsUpstreamBalanceRecoveryPending(observed), step)
	}
}

func TestOpenAIWalletCooldownIfMatchPreservesOtherBlocksAndNewerState(t *testing.T) {
	for _, scenario := range []string{
		"active", "expired other hold", "extend own hold", "official provider", "probe enabled",
		"shorter active other hold", "longer own hold", "new other hold", "new wallet hold",
		"manual pause", "credentials changed", "probe switched on", "new auth error",
	} {
		t.Run(scenario, func(t *testing.T) {
			tx := testEntTx(t)
			ctx := dbent.NewTxContext(context.Background(), tx)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			now := time.Now().UTC().Truncate(time.Microsecond)
			until := now.Add(10 * time.Minute)
			baseURL := "https://relay.example"
			if scenario == "official provider" {
				baseURL = "https://api.openai.com/v1"
			}
			created := mustCreateAccount(t, tx.Client(), &service.Account{
				Name: "wallet-cooldown", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Credentials: map[string]any{"api_key": "fixture-key", "base_url": baseURL},
				Extra:       map[string]any{service.UpstreamBillingProbeEnabledExtraKey: scenario == "probe enabled" || scenario == "official provider"},
			})
			const reason = string(service.OpenAIWalletExhaustedReason)
			switch scenario {
			case "expired other hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(-time.Minute), "expired"))
			case "shorter active other hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(time.Minute), "independent"))
			case "extend own hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(time.Minute), reason))
			case "longer own hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(time.Hour), reason))
			}
			inFlight, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			switch scenario {
			case "new other hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(time.Minute), "quality hold"))
			case "new wallet hold":
				require.NoError(t, repo.SetTempUnschedulable(ctx, created.ID, now.Add(time.Minute), reason))
			case "manual pause":
				require.NoError(t, repo.SetSchedulable(ctx, created.ID, false))
			case "credentials changed":
				require.NoError(t, tx.Client().Account.UpdateOneID(created.ID).SetCredentials(map[string]any{"api_key": "other"}).Exec(ctx))
			case "probe switched on":
				require.NoError(t, repo.UpdateExtra(ctx, created.ID, map[string]any{service.UpstreamBillingProbeEnabledExtraKey: true}))
			case "new auth error":
				require.NoError(t, repo.SetError(ctx, created.ID, "Authentication failed"))
			}
			before, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			outboxCount := func() int {
				t.Helper()
				var count int
				require.NoError(t, scanSingleRow(ctx, tx, "SELECT count(*) FROM scheduler_outbox WHERE account_id = $1", []any{created.ID}, &count))
				return count
			}
			beforeEvents := outboxCount()
			applied, err := repo.SetOpenAIWalletCooldownIfMatch(ctx, inFlight, until)
			require.NoError(t, err)
			wantApplied := scenario == "active" || scenario == "expired other hold" || scenario == "extend own hold" || scenario == "official provider"
			require.Equal(t, wantApplied, applied)
			got, err := repo.GetByID(ctx, created.ID)
			require.NoError(t, err)
			if !wantApplied {
				require.Equal(t, before, got)
				require.Equal(t, beforeEvents, outboxCount())
				return
			}
			require.Equal(t, beforeEvents+1, outboxCount())
			require.Equal(t, before.Status, got.Status)
			require.Equal(t, before.Schedulable, got.Schedulable)
			require.False(t, got.IsSchedulable())
			require.Equal(t, reason, got.TempUnschedulableReason)
			require.NotNil(t, got.TempUnschedulableUntil)
			require.True(t, got.TempUnschedulableUntil.Equal(until))
		})
	}
}

func TestSetUpstreamBalanceErrorRejectsStaleRequestIdentity(t *testing.T) {
	for _, scenario := range []string{
		"fresh direct 403", "fresh proxied 403", "proxy ID changed",
		"proxy protocol changed", "proxy host changed", "proxy port changed",
		"proxy username changed", "proxy password changed", "proxy status changed",
		"proxy added", "proxy removed", "manual pause", "credentials changed",
		"platform changed", "type changed", "new auth error", "probe switched off", "expired during request",
	} {
		t.Run(scenario, func(t *testing.T) {
			tx := testEntTx(t)
			ctx := dbent.NewTxContext(context.Background(), tx)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			proxy := mustCreateProxy(t, tx.Client(), &service.Proxy{
				Name: "balance-proxy", Protocol: "http", Host: "old.example", Port: 8080,
				Username: "old-user", Password: "old-pass",
			})
			a := &service.Account{
				Name: "balance-request", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
				Extra:       map[string]any{service.UpstreamBillingProbeEnabledExtraKey: scenario == "probe switched off" || scenario == "expired during request"},
			}
			if scenario != "fresh direct 403" && scenario != "proxy added" {
				a.ProxyID = &proxy.ID
			}
			a = mustCreateAccount(t, tx.Client(), a)
			inFlight, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)

			switch scenario {
			case "proxy ID changed":
				next := mustCreateProxy(t, tx.Client(), &service.Proxy{Name: "replacement-proxy"})
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetProxyID(next.ID).Exec(ctx))
			case "proxy protocol changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetProtocol("socks5").Exec(ctx))
			case "proxy host changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetHost("new.example").Exec(ctx))
			case "proxy port changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetPort(9090).Exec(ctx))
			case "proxy username changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetUsername("new-user").Exec(ctx))
			case "proxy password changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetPassword("new-pass").Exec(ctx))
			case "proxy status changed":
				require.NoError(t, tx.Client().Proxy.UpdateOneID(proxy.ID).SetStatus(service.StatusDisabled).Exec(ctx))
			case "proxy added":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetProxyID(proxy.ID).Exec(ctx))
			case "proxy removed":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).ClearProxyID().Exec(ctx))
			case "manual pause":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetSchedulable(false).Exec(ctx))
			case "credentials changed":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetCredentials(map[string]any{
					"api_key": "rotated-key", "base_url": "https://relay.example",
				}).Exec(ctx))
			case "platform changed":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetPlatform(service.PlatformAnthropic).Exec(ctx))
			case "type changed":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetType(service.AccountTypeOAuth).Exec(ctx))
			case "new auth error":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetStatus(service.StatusError).
					SetErrorMessage("Authentication failed (401)").Exec(ctx))
			case "probe switched off":
				require.NoError(t, repo.UpdateExtra(ctx, a.ID, map[string]any{service.UpstreamBillingProbeEnabledExtraKey: false}))
			case "expired during request":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetAutoPauseOnExpired(true).SetExpiresAt(time.Now().Add(-time.Hour)).Exec(ctx))
			}
			before, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			var beforeEvents int
			require.NoError(t, scanSingleRow(ctx, tx, "SELECT COUNT(*) FROM scheduler_outbox WHERE account_id = $1", []any{a.ID}, &beforeEvents))

			applied, err := repo.SetUpstreamBalanceError(ctx, inFlight)

			require.NoError(t, err)
			wantApplied := scenario == "fresh direct 403" || scenario == "fresh proxied 403"
			require.Equal(t, wantApplied, applied)
			got, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			var afterEvents int
			require.NoError(t, scanSingleRow(ctx, tx, "SELECT COUNT(*) FROM scheduler_outbox WHERE account_id = $1", []any{a.ID}, &afterEvents))
			if wantApplied {
				require.Equal(t, service.StatusError, got.Status)
				require.Equal(t, service.UpstreamBalanceExhaustedError, got.ErrorMessage)
				require.True(t, got.Schedulable)
				require.False(t, got.IsSchedulable())
				require.Equal(t, before.Credentials, got.Credentials)
				require.Equal(t, before.ProxyID, got.ProxyID)
				require.Equal(t, beforeEvents+1, afterEvents)
			} else {
				require.Equal(t, before, got, "stale 403 must preserve the current account and proxy")
				require.Equal(t, beforeEvents, afterEvents, "a skipped observation must not publish an outbox event")
			}
		})
	}
}

func TestOpsClientStatusPostgresListAndDetail(t *testing.T) {
	ctx := context.Background()
	r := NewOpsRepository(integrationDB)
	model := t.Name()
	for i, status := range []any{200, 502, nil} {
		var id int64
		require.NoError(t, integrationDB.QueryRowContext(ctx, `INSERT INTO ops_error_logs(error_phase,error_type,error_owner,error_source,severity,status_code,upstream_status_code,platform,model,created_at) VALUES('upstream','upstream_error','provider','upstream_http','error',$1,402,'anthropic',$2,NOW()) RETURNING id`, status, model).Scan(&id))
		t.Cleanup(func() {
			_, err := integrationDB.ExecContext(ctx, "DELETE FROM ops_error_logs WHERE id=$1", id)
			require.NoError(t, err)
		})
		d, err := r.GetErrorLogByID(ctx, id)
		require.NoError(t, err)
		require.Equal(t, 402, d.StatusCode)
		if i == 2 {
			require.Nil(t, d.ClientStatusCode)
		} else {
			require.Equal(t, status, *d.ClientStatusCode)
		}
	}
	logs, err := r.ListErrorLogs(ctx, &service.OpsErrorLogFilter{Model: model, View: "all", IncludeRecoveredUpstream: true, ErrorPhasesAny: []string{"upstream"}})
	require.NoError(t, err)
	require.Len(t, logs.Errors, 3)
	seen := map[int]int{}
	nulls := 0
	for _, item := range logs.Errors {
		require.Equal(t, 402, item.StatusCode)
		if item.ClientStatusCode == nil {
			nulls++
		} else {
			seen[*item.ClientStatusCode]++
		}
	}
	require.Equal(t, 1, nulls)
	require.Equal(t, map[int]int{200: 1, 502: 1}, seen)
}

func TestUpstreamBalanceRecoveryPreservesAdministrativeAndNewerState(t *testing.T) {
	for _, scenario := range []string{"recover", "manual pause before error", "manual pause during probe", "new auth error", "new balance error", "disabled", "expired", "credentials changed", "stale positive", "other cooldown"} {
		t.Run(scenario, func(t *testing.T) {
			tx := testEntTx(t)
			ctx := dbent.NewTxContext(context.Background(), tx)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			a := mustCreateAccount(t, tx.Client(), &service.Account{Name: "balance-recovery", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
				Extra:       map[string]any{service.UpstreamBillingProbeEnabledExtraKey: true}})
			require.NoError(t, repo.SetSchedulable(ctx, a.ID, true))
			if scenario == "manual pause before error" {
				require.NoError(t, repo.SetSchedulable(ctx, a.ID, false))
			}
			applied, err := repo.SetUpstreamBalanceError(ctx, a)
			require.NoError(t, err)
			require.Equal(t, scenario != "manual pause before error", applied)
			observed, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			if scenario == "manual pause before error" {
				require.False(t, observed.Schedulable)
				require.False(t, service.IsUpstreamBalanceRecoveryPending(observed))
				return
			}
			require.True(t, observed.Schedulable)
			require.False(t, observed.IsSchedulable())
			snapshot := recoveryBalanceSnapshot()
			switch scenario {
			case "manual pause during probe":
				require.NoError(t, repo.SetSchedulable(ctx, a.ID, false))
			case "new auth error":
				require.NoError(t, repo.SetError(ctx, a.ID, "Authentication failed (401)"))
			case "new balance error":
				applied, err = repo.SetUpstreamBalanceError(ctx, observed)
				require.NoError(t, err)
				require.True(t, applied)
			case "disabled":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetStatus(service.StatusDisabled).Exec(ctx))
			case "expired":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetAutoPauseOnExpired(true).SetExpiresAt(time.Now().Add(-time.Hour)).Exec(ctx))
			case "credentials changed":
				require.NoError(t, tx.Client().Account.UpdateOneID(a.ID).SetCredentials(map[string]any{"api_key": "rotated"}).Exec(ctx))
			case "stale positive":
				snapshot.LastAttemptAt = snapshot.LastAttemptAt.Add(time.Minute)
			case "other cooldown":
				require.NoError(t, repo.SetTempUnschedulable(ctx, a.ID, time.Now().Add(time.Hour), "independent limit"))
				observed, err = repo.GetByID(ctx, a.ID)
				require.NoError(t, err)
			}
			err = repo.UpdateUpstreamBillingProbeSnapshot(ctx, observed, snapshot, nil, service.BillingGroupInfo{})
			if scenario == "credentials changed" {
				require.ErrorIs(t, err, service.ErrUpstreamBillingProbeIdentityChanged)
			} else {
				require.NoError(t, err)
			}
			got, err := repo.GetByID(ctx, a.ID)
			require.NoError(t, err)
			if scenario == "recover" {
				require.Equal(t, service.StatusActive, got.Status)
				require.Empty(t, got.ErrorMessage)
				require.True(t, got.IsSchedulable())
			} else if scenario == "other cooldown" {
				require.Equal(t, service.StatusActive, got.Status)
				require.False(t, got.IsSchedulable())
				require.Equal(t, "independent limit", got.TempUnschedulableReason)
			} else {
				require.NotEqual(t, service.StatusActive, got.Status)
				require.False(t, got.IsSchedulable())
			}
			if scenario == "manual pause during probe" {
				require.False(t, got.Schedulable)
			}
			if scenario == "new auth error" {
				require.Equal(t, "Authentication failed (401)", got.ErrorMessage)
			}
		})
	}
}

func TestUpstreamBalanceRecoveryOrdinaryEditPreservesCurrentIntent(t *testing.T) {
	for _, pause := range []bool{true, false} {
		tx := testEntTx(t)
		ctx := dbent.NewTxContext(context.Background(), tx)
		repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
		a := mustCreateAccount(t, tx.Client(), &service.Account{Name: "balance-edit", Platform: service.PlatformAnthropic, Type: service.AccountTypeAPIKey})
		require.NoError(t, repo.SetSchedulable(ctx, a.ID, true))
		stale, err := repo.GetByID(ctx, a.ID)
		require.NoError(t, err)
		applied, err := repo.SetUpstreamBalanceError(ctx, stale)
		require.NoError(t, err)
		require.True(t, applied)
		if pause {
			require.NoError(t, repo.SetSchedulable(ctx, a.ID, false))
		}
		stale.Name = "renamed"
		editCtx := service.WithPreservedAccountStatus(accounttimer.WithPreservedSchedulable(ctx))
		require.NoError(t, repo.Update(editCtx, stale))
		got, err := repo.GetByID(ctx, a.ID)
		require.NoError(t, err)
		require.Equal(t, service.StatusError, got.Status)
		require.Equal(t, service.UpstreamBalanceExhaustedError, got.ErrorMessage)
		require.Equal(t, !pause, got.Schedulable)
		got.Name = "rename errored row"
		require.NoError(t, repo.Update(editCtx, got))
		current, err := repo.GetByID(ctx, a.ID)
		require.NoError(t, err)
		require.Equal(t, !pause, current.Schedulable)
	}
}

func TestUpstreamBalanceRecoveryDueSelection(t *testing.T) {
	tx := testEntTx(t)
	ctx := context.Background()
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	_, err := tx.ExecContext(ctx, `UPDATE accounts SET extra=extra-'upstream_billing_probe_enabled'`)
	require.NoError(t, err)
	for i, scenario := range []string{"recoverable", "manual", "legacy", "disabled", "probe disabled"} {
		a := mustCreateAccount(t, tx.Client(), &service.Account{Name: scenario, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
			Extra: map[string]any{service.UpstreamBillingProbeEnabledExtraKey: true}})
		update := tx.Client().Account.UpdateOneID(a.ID).SetStatus(service.StatusError).SetErrorMessage(service.UpstreamBalanceExhaustedError).SetSchedulable(true)
		switch scenario {
		case "manual":
			update.SetSchedulable(false)
		case "legacy":
			update.SetErrorMessage("Access forbidden (403): insufficient balance")
		case "disabled":
			update.SetStatus(service.StatusDisabled)
		case "probe disabled":
			update.SetExtra(map[string]any{})
		}
		require.NoError(t, update.Exec(ctx))
		if i == 0 {
			defer func() {
				due, err := repo.ListDueUpstreamBillingProbeAccounts(ctx, time.Now(), 20)
				require.NoError(t, err)
				require.Len(t, due, 1)
				require.Equal(t, a.ID, due[0].ID)
			}()
		}
	}
}

func TestNewAPIUpstreamBalanceRecoveryAndManualPause(t *testing.T) {
	for _, paused := range []bool{false, true} {
		ctx := context.Background()
		a, _, site := newAPIIntegrationAccounts(t)
		auth := NewNewAPIAuthorizationRepository(integrationDB)
		require.NoError(t, auth.Save(ctx, &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "fixture-encrypted"}, []service.NewAPIBindingSave{{Account: a, TokenID: 3, Group: "default"}}))
		repo := newAccountRepositoryWithSQL(testEntClient(t), integrationDB, nil)
		applied, err := repo.SetUpstreamBalanceError(ctx, a)
		require.NoError(t, err)
		require.True(t, applied)
		observed, err := repo.GetByID(ctx, a.ID)
		require.NoError(t, err)
		binding, err := auth.GetBinding(ctx, a.ID)
		require.NoError(t, err)
		if paused {
			require.NoError(t, repo.SetSchedulable(ctx, a.ID, false))
		}
		snapshot := recoveryBalanceSnapshot()
		snapshot.Balance.Data["source"] = "new_api"
		snapshot.Balance.Data["recovery_ready"] = true
		require.NoError(t, auth.WriteSnapshot(ctx, observed, binding, snapshot))
		got, err := repo.GetByID(ctx, a.ID)
		require.NoError(t, err)
		if paused {
			require.False(t, got.Schedulable)
			require.Equal(t, service.StatusError, got.Status)
		} else {
			require.True(t, got.IsSchedulable())
			require.Empty(t, got.ErrorMessage)
		}
	}
}
