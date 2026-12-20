//go:build integration

package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func setWalletRepoSettings(test *testing.T, settings service.UpstreamBillingProbeSettings) {
	test.Helper()
	raw, err := json.Marshal(settings)
	require.NoError(test, err)
	_, err = integrationDB.ExecContext(test.Context(), `INSERT INTO settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, service.SettingKeyUpstreamBillingProbeSettings, string(raw))
	require.NoError(test, err)
}

func newWalletMonitorRepoFixture(test *testing.T) (*accountRepository, *service.Account, *service.Account, string) {
	test.Helper()
	first, second, site := newAPIIntegrationAccounts(test)
	client := testEntClient(test)
	policy := &service.WalletMonitorPolicy{Enabled: true, ActiveSince: time.Unix(1700000000, 0).UTC(), Accounts: map[int64]service.WalletMonitorEnrollment{}}
	for _, account := range []*service.Account{first, second} {
		policy.Accounts[account.ID] = service.WalletMonitorEnrollment{Role: "active", VerifiedWallet: "synthetic-wallet", AccountRevision: service.NewAPIAccountFingerprint(account)}
		account.Extra[service.UpstreamBillingProbeEnabledExtraKey] = true
		account.Extra[service.UpstreamBillingRateSyncEnabledExtraKey] = true
		account.Extra[service.UpstreamBillingProbeExtraKey] = map[string]any{
			"status": "ok", "data": map[string]any{"rate": 3.2}, "synced_rate_multiplier": 7.0,
			"last_attempt_at": "2020-03-04T02:00:00Z", "next_probe_at": "2020-03-04T04:00:00Z", "unknown_field": "keep",
		}
		require.NoError(test, client.Account.UpdateOneID(account.ID).SetExtra(account.Extra).Exec(test.Context()))
	}
	var prior sql.NullString
	require.NoError(test, integrationDB.QueryRowContext(test.Context(), `SELECT (SELECT value FROM settings WHERE key=$1)`, service.SettingKeyUpstreamBillingProbeSettings).Scan(&prior))
	test.Cleanup(func() {
		var err error
		if prior.Valid {
			_, err = integrationDB.Exec(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, service.SettingKeyUpstreamBillingProbeSettings, prior.String)
		} else {
			_, err = integrationDB.Exec(`DELETE FROM settings WHERE key=$1`, service.SettingKeyUpstreamBillingProbeSettings)
		}
		require.NoError(test, err)
	})
	setWalletRepoSettings(test, service.UpstreamBillingProbeSettings{Enabled: true, IntervalMinutes: 30, WalletMonitor: policy})
	test.Cleanup(func() {
		_, err := integrationDB.Exec(`DELETE FROM settings WHERE key=$1`, walletMonitorStatePrefix+fmt.Sprintf("%064x", first.ID))
		require.NoError(test, err)
	})
	return newAccountRepositoryWithSQL(client, integrationDB, nil), first, second, site
}

func walletMonitorRepoChange(test *testing.T, repo *accountRepository, first, second *service.Account, version int64, snapshot *service.UpstreamBillingProbeSnapshot) service.WalletMonitorChange {
	test.Helper()
	accounts, err := repo.GetByIDs(test.Context(), []int64{second.ID, first.ID})
	require.NoError(test, err)
	require.Len(test, accounts, 2)
	require.Equal(test, first.ID, accounts[1].ID)
	var raw string
	require.NoError(test, integrationDB.QueryRowContext(test.Context(), `SELECT value FROM settings WHERE key=$1`, service.SettingKeyUpstreamBillingProbeSettings).Scan(&raw))
	var settings service.UpstreamBillingProbeSettings
	require.NoError(test, json.Unmarshal([]byte(raw), &settings))
	require.True(test, service.WalletMonitorPolicyMatches(raw, settings.WalletMonitor))
	change := service.WalletMonitorChange{
		Scope: fmt.Sprintf("%064x", first.ID), Policy: settings.WalletMonitor, PreviousVersion: version - 1, Accounts: accounts,
		Representative: accounts[1], Balance: snapshot.Balance,
		State: service.WalletMonitorState{Version: version, ObservedAt: snapshot.LastAttemptAt, NextAt: snapshot.LastAttemptAt.Add(time.Hour)},
	}
	amount := change.Balance.Data["wallet_balance"].(float64)
	change.Balance.HTTPStatus = 200
	change.Balance.MonitorAttemptAt = &change.State.ObservedAt
	change.Balance.Data["mode"], change.Balance.Data["unit"] = "unrestricted", "USD"
	change.State.Depleted = amount <= 0
	states, err := repo.LoadWalletMonitorStates(test.Context(), []string{change.Scope})
	require.NoError(test, err)
	change.State.Risk, change.Event = service.AdvanceWalletRisk(states[change.Scope].Risk, service.WalletRiskSample{Valid: true, Amount: amount, At: change.State.ObservedAt, Unit: "USD"})
	if accounts[1].Extra[service.UpstreamBillingProviderExtraKey] == "new_api" {
		change.Bindings = make(map[int64]*service.NewAPIAccountBinding)
		auth := NewNewAPIAuthorizationRepository(integrationDB)
		for _, account := range accounts {
			binding, err := auth.GetBinding(test.Context(), account.ID)
			require.NoError(test, err)
			require.NotNil(test, binding)
			change.Bindings[account.ID] = binding
		}
		change.Balance.Data["source"] = "new_api"
		change.Balance.Data["raw_wallet_balance"], change.Balance.Data["raw_unit"] = amount, "USD"
		change.Balance.Data["display_exchange_rate"], change.State.Conversion = 1.0, 1
		change.Balance.Data["recovery_ready"] = true
	}
	return change
}

func TestWalletMonitorRepoListIncludesOptedInColdStandby(test *testing.T) {
	tx := testEntTx(test)
	ctx := test.Context()
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	var expected []int64
	for _, mode := range []string{"active", "paused", "blocked", "other platform", "oauth", "disabled", "invalid flag", "deleted"} {
		account := &service.Account{Name: mode, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
			Extra: map[string]any{service.UpstreamBillingProbeEnabledExtraKey: mode != "disabled"}}
		switch mode {
		case "other platform":
			account.Platform = service.PlatformAnthropic
		case "oauth":
			account.Type = service.AccountTypeOAuth
		case "invalid flag":
			account.Extra[service.UpstreamBillingProbeEnabledExtraKey] = "true"
		case "blocked":
			account.Status, account.ErrorMessage = service.StatusError, service.UpstreamBalanceExhaustedError
		}
		created := mustCreateAccount(test, tx.Client(), account)
		if mode == "paused" {
			require.NoError(test, tx.Client().Account.UpdateOneID(created.ID).SetSchedulable(false).Exec(ctx))
		}
		if mode == "deleted" {
			require.NoError(test, tx.Client().Account.UpdateOneID(created.ID).SetDeletedAt(time.Now()).Exec(ctx))
		}
		if mode == "active" || mode == "paused" || mode == "blocked" {
			expected = append(expected, created.ID)
		}
	}
	accounts, err := repo.ListWalletMonitorAccounts(ctx)
	require.NoError(test, err)
	var ids []int64
	for _, account := range accounts {
		if account.ID >= expected[0] {
			ids = append(ids, account.ID)
		}
	}
	require.Equal(test, expected, ids)
}

func TestWalletMonitorRepoRejectsWithdrawnPolicy(test *testing.T) {
	for _, mode := range []string{"nil expected", "missing", "global off", "monitor off", "changed cutoff", "retired", "unshared", "repinned"} {
		test.Run(mode, func(test *testing.T) {
			ctx := test.Context()
			repo, first, second, _ := newWalletMonitorRepoFixture(test)
			change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
			change.VerifiedShared = true
			policy := *change.Policy
			policy.Accounts = maps.Clone(change.Policy.Accounts)
			settings := service.UpstreamBillingProbeSettings{Enabled: true, IntervalMinutes: 30, WalletMonitor: &policy}
			peer := policy.Accounts[second.ID]
			switch mode {
			case "nil expected":
				change.Policy = nil
			case "missing":
				_, err := integrationDB.ExecContext(ctx, `DELETE FROM settings WHERE key=$1`, service.SettingKeyUpstreamBillingProbeSettings)
				require.NoError(test, err)
			case "global off":
				settings.Enabled = false
			case "monitor off":
				policy.Enabled = false
			case "changed cutoff":
				policy.ActiveSince = policy.ActiveSince.Add(time.Hour)
			case "retired":
				peer.Role = "retired"
			case "unshared":
				peer.VerifiedWallet, peer.AccountRevision = "", ""
			case "repinned":
				peer.AccountRevision = policy.Accounts[first.ID].AccountRevision
			}
			policy.Accounts[second.ID] = peer
			if mode != "missing" {
				setWalletRepoSettings(test, settings)
			}
			before := balanceRecoveryIntegrationRow(test, first.ID, false)
			other := balanceRecoveryIntegrationRow(test, second.ID, false)
			applied, err := repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.False(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, first.ID, false))
			require.Equal(test, other, balanceRecoveryIntegrationRow(test, second.ID, false))
			require.Zero(test, balanceRecoveryIntegrationOutbox(test, first.ID))
			require.Zero(test, balanceRecoveryIntegrationOutbox(test, second.ID))
			states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
			require.NoError(test, err)
			require.Empty(test, states)
		})
	}
}

func TestWalletMonitorRepoWaitsForConcurrentPolicyWithdrawal(test *testing.T) {
	ctx, cancel := context.WithTimeout(test.Context(), 15*time.Second)
	defer cancel()
	repo, first, second, _ := newWalletMonitorRepoFixture(test)
	change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
	before := balanceRecoveryIntegrationRow(test, first.ID, false)
	admin, err := integrationDB.BeginTx(ctx, nil)
	require.NoError(test, err)
	defer admin.Rollback()
	var pid int
	require.NoError(test, admin.QueryRowContext(ctx, `UPDATE settings SET value=jsonb_set(value::jsonb,'{enabled}','false')::text
		WHERE key=$1 RETURNING pg_backend_pid()`, service.SettingKeyUpstreamBillingProbeSettings).Scan(&pid))
	type result struct {
		applied bool
		err     error
	}
	done := make(chan result, 1)
	go func() {
		applied, err := repo.SaveWalletMonitor(ctx, change)
		done <- result{applied, err}
	}()
	waitBalanceRecoveryBlockedBy(test, ctx, pid)
	require.NoError(test, admin.Commit())
	got := <-done
	require.NoError(test, got.err)
	require.False(test, got.applied)
	require.Equal(test, before, balanceRecoveryIntegrationRow(test, first.ID, false))
	states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
	require.NoError(test, err)
	require.Empty(test, states)
}

func TestWalletMonitorRepoRejectsForgedOrLostRecordedEvent(test *testing.T) {
	ctx := test.Context()
	repo, first, second, _ := newWalletMonitorRepoFixture(test)
	_, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
	require.NotNil(test, change.Event)
	change.State.Risk.Recorded = change.Event
	applied, err := repo.SaveWalletMonitor(ctx, change)
	require.NoError(test, err)
	require.False(test, applied)
	change.State.Risk.Recorded = nil
	applied, err = repo.SaveWalletMonitor(ctx, change)
	require.NoError(test, err)
	require.True(test, applied)
	next := walletMonitorRepoChange(test, repo, first, second, 2, recoveryBalanceSnapshot())
	require.Equal(test, change.Event, next.State.Risk.Recorded)
	before := balanceRecoveryIntegrationRow(test, first.ID, false)
	for _, record := range []*service.WalletRiskEvent{nil, {IncidentID: "foreign"}} {
		next.State.Risk.Recorded = record
		applied, err = repo.SaveWalletMonitor(ctx, next)
		require.NoError(test, err)
		require.False(test, applied)
	}
	require.Equal(test, before, balanceRecoveryIntegrationRow(test, first.ID, false))
	require.Len(test, readWalletOps(test, rule.ID), 1)
	states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
	require.NoError(test, err)
	require.Equal(test, change.Event, states[change.Scope].Risk.Recorded)
	require.Equal(test, int64(1), states[change.Scope].Version)
}

func TestWalletMonitorRepoConcurrentCASAndRepresentativeOnly(test *testing.T) {
	ctx := test.Context()
	repo, first, second, _ := newWalletMonitorRepoFixture(test)
	_, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
	require.NotNil(test, change.Event)
	peer := balanceRecoveryIntegrationRow(test, second.ID, false)
	untouched := func() string {
		test.Helper()
		var result string
		require.NoError(test, integrationDB.QueryRowContext(ctx, `SELECT ((to_jsonb(account) - ARRAY['status','error_message','updated_at','ai_ops_revision'])
			#- '{extra,upstream_billing_probe,balance}')::text FROM accounts account WHERE id=$1`, first.ID).Scan(&result))
		return result
	}
	before := untouched()
	type outcome struct {
		applied bool
		err     error
	}
	results := make(chan outcome, 2)
	start := make(chan struct{})
	for range 2 {
		go func() {
			<-start
			applied, err := repo.SaveWalletMonitor(ctx, change)
			results <- outcome{applied, err}
		}()
	}
	close(start)
	left, right := <-results, <-results
	require.NoError(test, left.err)
	require.NoError(test, right.err)
	require.NotEqual(test, left.applied, right.applied)
	require.Equal(test, before, untouched())
	require.Equal(test, peer, balanceRecoveryIntegrationRow(test, second.ID, false))
	require.Equal(test, 1, balanceRecoveryIntegrationOutbox(test, first.ID))
	require.Zero(test, balanceRecoveryIntegrationOutbox(test, second.ID))
	require.Len(test, readWalletOps(test, rule.ID), 1)
	states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope, change.Scope})
	require.NoError(test, err)
	require.Len(test, states, 1)
	require.Equal(test, change.State.Version, states[change.Scope].Version)
	require.True(test, change.State.ObservedAt.Equal(states[change.Scope].ObservedAt))
	failed := walletMonitorRepoChange(test, repo, first, second, 2, recoveryBalanceSnapshot())
	require.True(test, service.IsUpstreamBalanceRecoveryPending(failed.Representative))
	failed.Balance.Status, failed.Balance.LastError = service.UpstreamBillingProbeStatusFailed, "http_error"
	failed.State.Risk.Valid = false
	failed.State.Depleted = true
	applied, err := repo.SaveWalletMonitor(ctx, failed)
	require.NoError(test, err)
	require.True(test, applied)
	refill := walletMonitorRepoChange(test, repo, first, second, 3, recoveryBalanceSnapshot())
	require.True(test, service.IsUpstreamBalanceRecoveryPending(refill.Representative))
	require.True(test, failed.Representative.UpdatedAt.Equal(refill.Representative.UpdatedAt))
	stored, err := json.Marshal(refill.Representative.Extra[service.UpstreamBillingProbeExtraKey])
	require.NoError(test, err)
	var previous service.UpstreamBillingProbeSnapshot
	require.NoError(test, json.Unmarshal(stored, &previous))
	require.NotNil(test, previous.Balance)
	require.Equal(test, service.UpstreamBillingProbeStatusFailed, previous.Balance.Status)
	require.Equal(test, change.Balance.Data, previous.Balance.Data)
	require.Equal(test, change.Balance.ReceivedAt, previous.Balance.ReceivedAt)
	require.Equal(test, change.Balance.FreshUntil, previous.Balance.FreshUntil)
	require.True(test, failed.State.ObservedAt.Equal(previous.Balance.LastAttemptAt))
	applied, err = repo.SaveWalletMonitor(ctx, refill)
	require.NoError(test, err)
	require.True(test, applied)
	current, err := repo.GetByID(ctx, first.ID)
	require.NoError(test, err)
	require.True(test, current.IsSchedulable())
	require.Equal(test, before, untouched())
	require.Equal(test, peer, balanceRecoveryIntegrationRow(test, second.ID, false))
}

func TestWalletMonitorRepoRejectsChangedMembersAndEvidence(test *testing.T) {
	for _, mode := range []string{"manual pause", "new denial", "proxy edit", "new snapshot", "credentials", "probe disabled", "stale attempt", "foreign monitor clock", "deleted"} {
		test.Run(mode, func(test *testing.T) {
			ctx := test.Context()
			var proxy *service.Proxy
			if mode == "proxy edit" {
				proxy = mustCreateProxy(test, testEntClient(test), &service.Proxy{Name: "wallet-proxy", Host: "relay.example"})
				test.Cleanup(func() { _, _ = integrationDB.Exec(`DELETE FROM proxies WHERE id=$1`, proxy.ID) })
			}
			repo, first, second, _ := newWalletMonitorRepoFixture(test)
			if proxy != nil {
				require.NoError(test, repo.client.Account.UpdateOneID(second.ID).SetProxyID(proxy.ID).Exec(ctx))
			}
			applied, err := repo.SetUpstreamBalanceError(ctx, first)
			require.NoError(test, err)
			require.True(test, applied)
			change := walletMonitorRepoChange(test, repo, first, second, 1, recoveryBalanceSnapshot())
			switch mode {
			case "manual pause":
				err = repo.SetSchedulable(ctx, second.ID, false)
			case "new denial":
				applied, err = repo.SetUpstreamBalanceError(ctx, change.Representative)
				require.True(test, applied)
			case "proxy edit":
				err = repo.client.Proxy.UpdateOneID(proxy.ID).SetHost("changed.example").Exec(ctx)
			case "new snapshot":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET extra=jsonb_set(extra,'{upstream_billing_probe,status}','"failed"') WHERE id=$1`, second.ID)
			case "credentials":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET credentials='{"api_key":"replacement"}' WHERE id=$1`, first.ID)
			case "probe disabled":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET extra=jsonb_set(extra,'{upstream_billing_probe_enabled}','false') WHERE id=$1`, first.ID)
			case "stale attempt":
				change.Balance.LastAttemptAt = change.Balance.LastAttemptAt.Add(-time.Minute)
			case "foreign monitor clock":
				other := change.State.ObservedAt.Add(-time.Minute)
				change.Balance.MonitorAttemptAt = &other
			case "deleted":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET deleted_at=now() WHERE id=$1`, second.ID)
			}
			require.NoError(test, err)
			before := balanceRecoveryIntegrationRow(test, first.ID, false)
			events := balanceRecoveryIntegrationOutbox(test, first.ID)
			applied, err = repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.False(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, first.ID, false))
			require.Equal(test, events, balanceRecoveryIntegrationOutbox(test, first.ID))
			states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
			require.NoError(test, err)
			require.Empty(test, states)
		})
	}
}

func TestWalletMonitorRepoVerifiedSharedExhaustionPreservesPause(test *testing.T) {
	for _, paused := range []bool{false, true} {
		test.Run(fmt.Sprintf("paused=%t", paused), func(test *testing.T) {
			ctx := test.Context()
			repo, first, second, _ := newWalletMonitorRepoFixture(test)
			if paused {
				require.NoError(test, repo.SetSchedulable(ctx, second.ID, false))
			}
			change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
			change.VerifiedShared = true
			before := balanceRecoveryIntegrationRow(test, second.ID, true)
			events := balanceRecoveryIntegrationOutbox(test, second.ID)
			applied, err := repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.True(test, applied)
			peer, err := repo.GetByID(ctx, second.ID)
			require.NoError(test, err)
			require.Equal(test, !paused, peer.Schedulable)
			require.Equal(test, !paused, service.IsUpstreamBalanceRecoveryPending(peer))
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, second.ID, true))
			if !paused {
				events++
			}
			require.Equal(test, events, balanceRecoveryIntegrationOutbox(test, second.ID))
		})
	}
}

func TestWalletMonitorRepoRejectsUnverifiedSharedMember(test *testing.T) {
	for _, mode := range []string{"provider", "residual user", "tenant"} {
		test.Run(mode, func(test *testing.T) {
			ctx := test.Context()
			repo, first, second, _ := newWalletMonitorRepoFixture(test)
			update := repo.client.Account.UpdateOneID(second.ID)
			switch mode {
			case "provider":
				second.Extra[service.UpstreamBillingProviderExtraKey] = "unrecognized"
			case "residual user":
				second.Extra[service.UpstreamBillingUserIDExtraKey] = 7
			case "tenant":
				second.Credentials["base_url"] = "https://other.example"
				update.SetCredentials(second.Credentials)
			}
			require.NoError(test, update.SetExtra(second.Extra).Exec(ctx))
			change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
			change.VerifiedShared = true
			before := balanceRecoveryIntegrationRow(test, first.ID, false)
			peer := balanceRecoveryIntegrationRow(test, second.ID, false)
			applied, err := repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.False(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, first.ID, false))
			require.Equal(test, peer, balanceRecoveryIntegrationRow(test, second.ID, false))
			states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
			require.NoError(test, err)
			require.Empty(test, states)
		})
	}
}

func TestWalletMonitorRepoSharedReconfirmationFencesOlderKeyRecovery(test *testing.T) {
	for _, provider := range []string{"sub2api", "new_api"} {
		test.Run(provider, func(test *testing.T) {
			ctx := test.Context()
			repo, first, second, site := newWalletMonitorRepoFixture(test)
			auth := NewNewAPIAuthorizationRepository(integrationDB)
			if provider == "new_api" {
				profile := &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "synthetic-authorization"}
				require.NoError(test, auth.Save(ctx, profile, []service.NewAPIBindingSave{{Account: first, TokenID: 3}, {Account: second, TokenID: 4}}))
			}
			applied, err := repo.SetUpstreamBalanceError(ctx, second)
			require.NoError(test, err)
			require.True(test, applied)
			stale, err := repo.GetByID(ctx, second.ID)
			require.NoError(test, err)
			require.True(test, service.IsUpstreamBalanceRecoveryPending(stale))
			earlier := recoveryBalanceSnapshot()
			change := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
			change.VerifiedShared = provider == "sub2api"
			delete(change.Balance.Data, "recovery_ready")
			require.True(test, change.ConfirmedWalletEmpty(time.Now()))
			before := balanceRecoveryIntegrationRow(test, second.ID, true)
			events := balanceRecoveryIntegrationOutbox(test, second.ID)
			applied, err = repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.True(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, second.ID, true))
			require.Equal(test, events, balanceRecoveryIntegrationOutbox(test, second.ID))
			fenced, err := repo.GetByID(ctx, second.ID)
			require.NoError(test, err)
			require.True(test, fenced.UpdatedAt.After(stale.UpdatedAt))
			complete := func(observed *service.Account, snapshot *service.UpstreamBillingProbeSnapshot) *service.Account {
				test.Helper()
				if provider == "new_api" {
					snapshot.Balance.Data["source"], snapshot.Balance.Data["recovery_ready"] = "new_api", true
					require.NoError(test, auth.WriteSnapshot(ctx, observed, change.Bindings[second.ID], snapshot))
				} else {
					require.NoError(test, repo.UpdateUpstreamBillingProbeSnapshot(ctx, observed, snapshot, nil, service.BillingGroupInfo{}))
				}
				current, err := repo.GetByID(ctx, second.ID)
				require.NoError(test, err)
				return current
			}
			blocked := complete(stale, earlier)
			require.True(test, service.IsUpstreamBalanceRecoveryPending(blocked))
			require.True(test, complete(blocked, recoveryBalanceSnapshot()).IsSchedulable())
		})
	}
}

func TestWalletMonitorRepoNewAPIRechecksEveryBinding(test *testing.T) {
	ctx := test.Context()
	repo, first, second, site := newWalletMonitorRepoFixture(test)
	auth := NewNewAPIAuthorizationRepository(integrationDB)
	profile := &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "synthetic-authorization"}
	require.NoError(test, auth.Save(ctx, profile, []service.NewAPIBindingSave{{Account: first, TokenID: 3}, {Account: second, TokenID: 4}}))
	empty := walletMonitorRepoChange(test, repo, first, second, 1, emptyWalletProbeSnapshot())
	delete(empty.Balance.Data, "recovery_ready")
	peer := balanceRecoveryIntegrationRow(test, second.ID, true)
	applied, err := repo.SaveWalletMonitor(ctx, empty)
	require.NoError(test, err)
	require.True(test, applied)
	require.Equal(test, peer, balanceRecoveryIntegrationRow(test, second.ID, true))
	bare := walletMonitorRepoChange(test, repo, first, second, 2, recoveryBalanceSnapshot())
	require.True(test, service.IsUpstreamBalanceRecoveryPending(bare.Representative))
	require.True(test, service.IsUpstreamBalanceRecoveryPending(bare.Accounts[0]))
	peer = balanceRecoveryIntegrationRow(test, second.ID, false)
	delete(bare.Balance.Data, "recovery_ready")
	_, err = integrationDB.ExecContext(ctx, `DELETE FROM scheduler_outbox WHERE account_id IN ($1, $2)`, first.ID, second.ID)
	require.NoError(test, err)
	applied, err = repo.SaveWalletMonitor(ctx, bare)
	require.NoError(test, err)
	require.True(test, applied)
	require.Zero(test, balanceRecoveryIntegrationOutbox(test, first.ID))
	require.Zero(test, balanceRecoveryIntegrationOutbox(test, second.ID))
	refill := walletMonitorRepoChange(test, repo, first, second, 3, recoveryBalanceSnapshot())
	require.True(test, service.IsUpstreamBalanceRecoveryPending(refill.Representative))
	require.True(test, bare.Representative.UpdatedAt.Equal(refill.Representative.UpdatedAt))
	applied, err = repo.SaveWalletMonitor(ctx, refill)
	require.NoError(test, err)
	require.True(test, applied)
	require.Equal(test, 1, balanceRecoveryIntegrationOutbox(test, first.ID))
	require.Zero(test, balanceRecoveryIntegrationOutbox(test, second.ID))
	require.Equal(test, peer, balanceRecoveryIntegrationRow(test, second.ID, false))
	for _, mode := range []string{"peer token", "authorization version"} {
		stale := walletMonitorRepoChange(test, repo, first, second, 4, emptyWalletProbeSnapshot())
		require.True(test, stale.Representative.IsSchedulable())
		if mode == "peer token" {
			_, err = integrationDB.ExecContext(ctx, `UPDATE new_api_account_bindings SET upstream_token_id=upstream_token_id+1 WHERE account_id=$1`, second.ID)
		} else {
			_, err = integrationDB.ExecContext(ctx, `UPDATE new_api_site_authorizations SET revision=revision+1 WHERE id=$1`, stale.Bindings[first.ID].Profile.ID)
		}
		require.NoError(test, err)
		applied, err = repo.SaveWalletMonitor(ctx, stale)
		require.NoError(test, err)
		require.False(test, applied, mode)
		states, err := repo.LoadWalletMonitorStates(ctx, []string{stale.Scope})
		require.NoError(test, err)
		require.Equal(test, int64(3), states[stale.Scope].Version)
	}
}

func walletMonitorPeerFixture(test *testing.T, firstBlocked, secondBlocked bool) (*accountRepository, service.WalletMonitorChange) {
	test.Helper()
	ctx := test.Context()
	repo, first, second, site := newWalletMonitorRepoFixture(test)
	auth := NewNewAPIAuthorizationRepository(integrationDB)
	profile := &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "synthetic-authorization"}
	require.NoError(test, auth.Save(ctx, profile, []service.NewAPIBindingSave{{Account: first, TokenID: 3}, {Account: second, TokenID: 4}}))
	for account, blocked := range map[*service.Account]bool{first: firstBlocked, second: secondBlocked} {
		if blocked {
			applied, err := repo.SetUpstreamBalanceError(ctx, account)
			require.NoError(test, err)
			require.True(test, applied)
		}
	}
	change := walletMonitorRepoChange(test, repo, first, second, 1, recoveryBalanceSnapshot())
	peer := *change.Balance
	peer.Data = maps.Clone(change.Balance.Data)
	change.PeerBalances = map[int64]*service.UpstreamBalanceSnapshot{second.ID: &peer}
	return repo, change
}

func TestWalletMonitorRepoNewAPIIndependentPeerQualification(test *testing.T) {
	for _, mode := range []string{"recover representative", "recover peer", "observe only"} {
		test.Run(mode, func(test *testing.T) {
			ctx := test.Context()
			repo, change := walletMonitorPeerFixture(test, mode == "recover representative", mode == "recover peer")
			peer := change.Accounts[0]
			if mode != "observe only" {
				exhausted := change.Balance
				if mode == "recover representative" {
					exhausted = change.PeerBalances[peer.ID]
				}
				delete(exhausted.Data, "recovery_ready")
				exhausted.Data["token_quota_exhausted"] = true
			}
			events := make(map[int64]int)
			pending := func(accountID int64) int {
				test.Helper()
				var count int
				key := schedulerOutboxDedupKey(service.SchedulerOutboxEventAccountChanged, &accountID, nil, nil)
				require.NoError(test, integrationDB.QueryRowContext(ctx, `SELECT count(*) FROM scheduler_outbox WHERE account_id=$1 AND dedup_key=$2`, accountID, key).Scan(&count))
				return count
			}
			for _, account := range change.Accounts {
				events[account.ID] = balanceRecoveryIntegrationOutbox(test, account.ID)
				if mode != "observe only" {
					events[account.ID] += 1 - pending(account.ID)
				}
			}
			applied, err := repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.True(test, applied)
			applied, err = repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.False(test, applied)
			for _, account := range change.Accounts {
				current, saved := readWalletMonitorPrice(test, repo, account.ID)
				expected := change.Balance
				if account.ID == peer.ID {
					expected = change.PeerBalances[peer.ID]
				}
				require.Equal(test, expected, saved.Balance)
				require.Len(test, current.Extra[service.UpstreamBillingProbeExtraKey], 1)
				require.Equal(test, expected.Data["token_quota_exhausted"] == true, service.IsUpstreamBalanceRecoveryPending(current))
				require.Equal(test, expected.Data["recovery_ready"] == true, current.IsSchedulable())
				require.Equal(test, account.CostMultiplier(), current.CostMultiplier())
				if mode == "observe only" {
					require.True(test, current.UpdatedAt.Equal(account.UpdatedAt))
				} else {
					require.Equal(test, 1, pending(account.ID))
				}
				require.Equal(test, events[account.ID], balanceRecoveryIntegrationOutbox(test, account.ID))
			}
		})
	}
}

func TestWalletMonitorRepoNewAPISkipsUnprovenPeer(test *testing.T) {
	for _, mode := range []string{"missing key", "conflicting key", "foreign clock", "different wallet", "expired", "failed", "copied representative", "missing peer", "unrelated account"} {
		test.Run(mode, func(test *testing.T) {
			repo, change := walletMonitorPeerFixture(test, true, true)
			peer := change.Accounts[0]
			proof := change.PeerBalances[peer.ID]
			switch mode {
			case "missing key":
				delete(proof.Data, "recovery_ready")
			case "conflicting key":
				proof.Data["token_quota_exhausted"] = true
			case "foreign clock":
				other := change.State.ObservedAt.Add(-time.Minute)
				proof.MonitorAttemptAt = &other
			case "different wallet":
				proof.Data["raw_wallet_balance"] = 11.0
			case "expired":
				proof.Data["expires_at"] = change.State.ObservedAt.Add(-time.Hour).Format(time.RFC3339)
			case "failed":
				proof.Status = service.UpstreamBillingProbeStatusFailed
			case "copied representative":
				change.PeerBalances[peer.ID] = change.Balance
			case "missing peer":
				change.PeerBalances = nil
			case "unrelated account":
				change.PeerBalances = map[int64]*service.UpstreamBalanceSnapshot{-1: proof}
			}
			before := balanceRecoveryIntegrationRow(test, peer.ID, false)
			events := balanceRecoveryIntegrationOutbox(test, peer.ID)
			applied, err := repo.SaveWalletMonitor(test.Context(), change)
			require.NoError(test, err)
			require.True(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, peer.ID, false))
			require.Equal(test, events, balanceRecoveryIntegrationOutbox(test, peer.ID))
			representative, _ := readWalletMonitorPrice(test, repo, change.Representative.ID)
			require.True(test, representative.IsSchedulable())
		})
	}
}

func TestWalletMonitorRepoNewAPIPeerConflictRollsBackWholeObservation(test *testing.T) {
	for _, mode := range []string{"new denial", "changed snapshot", "wrong principal", "token reassigned"} {
		test.Run(mode, func(test *testing.T) {
			ctx := test.Context()
			repo, change := walletMonitorPeerFixture(test, true, true)
			peer := change.Accounts[0]
			var err error
			switch mode {
			case "new denial":
				var applied bool
				applied, err = repo.SetUpstreamBalanceError(ctx, peer)
				require.True(test, applied)
			case "changed snapshot":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET extra=jsonb_set(extra,'{upstream_billing_probe}','{"status":"failed"}') WHERE id=$1`, peer.ID)
			case "wrong principal":
				_, err = integrationDB.ExecContext(ctx, `UPDATE accounts SET extra=jsonb_set(extra,'{upstream_billing_user_id}','11') WHERE id=$1`, peer.ID)
				peer.Extra[service.UpstreamBillingUserIDExtraKey] = 11.0
			case "token reassigned":
				_, err = integrationDB.ExecContext(ctx, `UPDATE new_api_account_bindings SET upstream_token_id=upstream_token_id+10 WHERE account_id=$1`, peer.ID)
			}
			require.NoError(test, err)
			before := balanceRecoveryIntegrationRow(test, change.Representative.ID, false)
			other := balanceRecoveryIntegrationRow(test, peer.ID, false)
			applied, err := repo.SaveWalletMonitor(ctx, change)
			require.NoError(test, err)
			require.False(test, applied)
			require.Equal(test, before, balanceRecoveryIntegrationRow(test, change.Representative.ID, false))
			require.Equal(test, other, balanceRecoveryIntegrationRow(test, peer.ID, false))
			states, err := repo.LoadWalletMonitorStates(ctx, []string{change.Scope})
			require.NoError(test, err)
			require.Empty(test, states)
		})
	}
}

func walletMonitorPriceFixture(test *testing.T, provider string, pending bool, snapshot *service.UpstreamBillingProbeSnapshot) (*accountRepository, service.WalletMonitorChange, func(*service.Account, *service.UpstreamBillingProbeSnapshot) error) {
	test.Helper()
	ctx := test.Context()
	repo, first, second, site := newWalletMonitorRepoFixture(test)
	auth := NewNewAPIAuthorizationRepository(integrationDB)
	if provider == "new_api" {
		profile := &service.NewAPISiteAuthorization{SiteURL: site, UserID: 7, Ciphertext: "synthetic-authorization"}
		require.NoError(test, auth.Save(ctx, profile, []service.NewAPIBindingSave{{Account: first, TokenID: 3}, {Account: second, TokenID: 4}}))
	}
	if pending {
		applied, err := repo.SetUpstreamBalanceError(ctx, first)
		require.NoError(test, err)
		require.True(test, applied)
	}
	observed := time.Now().UTC()
	snapshot.LastAttemptAt, snapshot.Balance.LastAttemptAt, snapshot.Balance.ReceivedAt = observed, observed, &observed
	change := walletMonitorRepoChange(test, repo, first, second, 1, snapshot)
	balance := *change.Balance
	change.Balance = &balance
	snapshot.Balance.MonitorAttemptAt = nil
	return repo, change, func(account *service.Account, price *service.UpstreamBillingProbeSnapshot) error {
		if provider == "new_api" {
			return auth.WriteSnapshot(ctx, account, change.Bindings[first.ID], price)
		}
		return repo.UpdateUpstreamBillingProbeSnapshot(ctx, account, price, nil, service.BillingGroupInfo{})
	}
}

func readWalletMonitorPrice(test *testing.T, repo *accountRepository, id int64) (*service.Account, *service.UpstreamBillingProbeSnapshot) {
	test.Helper()
	account, err := repo.GetByID(test.Context(), id)
	require.NoError(test, err)
	raw, err := json.Marshal(account.Extra[service.UpstreamBillingProbeExtraKey])
	require.NoError(test, err)
	var snapshot service.UpstreamBillingProbeSnapshot
	require.NoError(test, json.Unmarshal(raw, &snapshot))
	require.NotNil(test, snapshot.Balance)
	return account, &snapshot
}

func TestWalletMonitorRepoSameClockPriceNeverReplaysRetainedWallet(test *testing.T) {
	for _, provider := range []string{"sub2api", "new_api"} {
		for _, pending := range []bool{false, true} {
			test.Run(fmt.Sprintf("%s/pending=%t", provider, pending), func(test *testing.T) {
				price := emptyWalletProbeSnapshot()
				if pending {
					price = recoveryBalanceSnapshot()
				}
				repo, change, write := walletMonitorPriceFixture(test, provider, pending, price)
				require.True(test, change.State.ObservedAt.After(change.Representative.UpdatedAt))
				require.Equal(test, pending, service.UpstreamBalanceAllowsRecovery(price, time.Now()))
				require.Equal(test, !pending, service.UpstreamBalanceConfirmsExhaustion(price, time.Now()))
				price.Balance.MonitorAttemptAt = &change.State.ObservedAt
				payload, err := json.Marshal(price.Balance)
				require.NoError(test, err)
				id := change.Representative.ID
				_, err = integrationDB.ExecContext(test.Context(), `UPDATE accounts SET extra=jsonb_set(extra,'{upstream_billing_probe}',jsonb_build_object('balance',$2::jsonb)) WHERE id=$1`, id, string(payload))
				require.NoError(test, err)
				before, _ := readWalletMonitorPrice(test, repo, id)
				price.Data = map[string]any{"rate": 2.5}
				require.NoError(test, write(before, price))
				after, saved := readWalletMonitorPrice(test, repo, id)
				require.Equal(test, before.Status, after.Status)
				require.Equal(test, before.ErrorMessage, after.ErrorMessage)
				require.Equal(test, price.Balance, saved.Balance)
				require.Equal(test, price.Data, saved.Data)
			})
		}
	}
}

func TestWalletMonitorRepoPriceHonorsNewerWalletAndSnapshotCAS(test *testing.T) {
	for _, provider := range []string{"sub2api", "new_api"} {
		test.Run(provider, func(test *testing.T) {
			repo, change, write := walletMonitorPriceFixture(test, provider, true, emptyWalletProbeSnapshot())
			before := change.Representative
			older := recoveryBalanceSnapshot()
			older.LastAttemptAt = change.State.ObservedAt.Add(-time.Nanosecond)
			older.Balance.LastAttemptAt, older.Balance.ReceivedAt = older.LastAttemptAt, &older.LastAttemptAt
			if provider == "new_api" {
				older.Balance.Data["source"], older.Balance.Data["recovery_ready"] = "new_api", true
			}
			applied, err := repo.SaveWalletMonitor(test.Context(), change)
			require.NoError(test, err)
			require.True(test, applied)
			current, independent := readWalletMonitorPrice(test, repo, before.ID)
			require.NotNil(test, independent.Balance.MonitorAttemptAt)
			require.True(test, independent.Balance.MonitorAttemptAt.Equal(change.State.ObservedAt))
			events := balanceRecoveryIntegrationOutbox(test, before.ID)
			require.ErrorIs(test, write(before, older), service.ErrUpstreamBillingProbeIdentityChanged)
			require.Equal(test, events, balanceRecoveryIntegrationOutbox(test, before.ID))
			for _, price := range []*service.UpstreamBillingProbeSnapshot{{Status: "ok", LastAttemptAt: time.Now().UTC()}, older} {
				require.NoError(test, write(current, price))
				var saved *service.UpstreamBillingProbeSnapshot
				current, saved = readWalletMonitorPrice(test, repo, before.ID)
				require.True(test, service.IsUpstreamBalanceRecoveryPending(current))
				require.Equal(test, independent.Balance, saved.Balance)
			}
			fresh := recoveryBalanceSnapshot()
			if provider == "new_api" {
				fresh.Balance.Data["source"], fresh.Balance.Data["recovery_ready"] = "new_api", true
			}
			require.NoError(test, write(current, fresh))
			current, saved := readWalletMonitorPrice(test, repo, before.ID)
			require.True(test, current.IsSchedulable())
			require.Nil(test, saved.Balance.MonitorAttemptAt)
		})
	}
}

func TestWalletMonitorRepoNewAPIPriceRequiresMatchingNewKeyEvidence(test *testing.T) {
	for _, mode := range []string{"qualified", "token exhausted", "missing", "raw mismatch", "extended lifetime", "new denial"} {
		test.Run(mode, func(test *testing.T) {
			price := recoveryBalanceSnapshot()
			repo, change, write := walletMonitorPriceFixture(test, "new_api", mode != "token exhausted", price)
			delete(change.Balance.Data, "recovery_ready")
			applied, err := repo.SaveWalletMonitor(test.Context(), change)
			require.NoError(test, err)
			require.True(test, applied)
			before, independent := readWalletMonitorPrice(test, repo, change.Representative.ID)
			require.True(test, before.UpdatedAt.Equal(change.Representative.UpdatedAt))
			require.NotNil(test, independent.Balance.MonitorAttemptAt)
			price.Balance.Data["recovery_ready"] = true
			switch mode {
			case "token exhausted":
				delete(price.Balance.Data, "recovery_ready")
				price.Balance.Data["token_quota_exhausted"] = true
			case "missing":
				delete(price.Balance.Data, "recovery_ready")
			case "raw mismatch":
				price.Balance.Data["raw_wallet_balance"] = 20.0
			case "extended lifetime":
				later := price.Balance.FreshUntil.Add(time.Minute)
				price.Balance.FreshUntil = &later
			case "new denial":
				applied, err = repo.SetUpstreamBalanceError(test.Context(), before)
				require.NoError(test, err)
				require.True(test, applied)
			}
			require.NoError(test, write(before, price))
			after, saved := readWalletMonitorPrice(test, repo, before.ID)
			require.Equal(test, mode != "qualified", service.IsUpstreamBalanceRecoveryPending(after))
			if mode == "qualified" || mode == "token exhausted" {
				require.Nil(test, saved.Balance.MonitorAttemptAt)
				require.Equal(test, price.Balance.Data, saved.Balance.Data)
			} else if mode != "new denial" {
				require.Equal(test, independent.Balance, saved.Balance)
			}
		})
	}
}
