package repository

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func balanceRecoveryRepoObservation(t *testing.T) (*service.AccountBalanceRecoverySnapshot, service.AccountBalanceRecoveryRequest, []byte) {
	t.Helper()
	now := time.Now().UTC()
	s := &service.AccountBalanceRecoverySnapshot{ID: 194, Platform: service.PlatformAnthropic, Type: service.AccountTypeAPIKey, Status: service.StatusError, UpdatedAt: now, Schedulable: false, ErrorMessage: "Payment required (402): insufficient balance", Credentials: map[string]any{"api_key": "fake"}, Extra: map[string]any{"quality_state": "preserve"}}
	p, err := service.BuildAccountBalanceRecoveryPreview(s, now)
	require.NoError(t, err)
	target := false
	req := service.AccountBalanceRecoveryRequest{ExpectedUpdatedAt: p.ExpectedUpdatedAt, ExpectedFingerprint: p.ExpectedFingerprint, TargetSchedulable: &target, FundingConfirmed: true, Confirm: true}
	raw, err := json.Marshal(s)
	require.NoError(t, err)
	return s, req, raw
}
func expectBalanceRecoveryLock(m sqlmock.Sqlmock, raw []byte, pending bool) {
	m.ExpectQuery(regexp.QuoteMeta(balanceRecoverySnapshotSQL + " FOR UPDATE")).WithArgs(int64(194)).WillReturnRows(sqlmock.NewRows([]string{"snapshot"}).AddRow(raw))
	m.ExpectQuery("SELECT EXISTS.*account_schedulable_timers.*pending").WithArgs(int64(194)).WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(pending))
}
func TestBalanceRecoveryRepositoryUpdatesOnlyRecoveryColumns(t *testing.T) {
	r, m := newExcelBPSCooldownMock(t)
	_, req, raw := balanceRecoveryRepoObservation(t)
	stored := time.Now().UTC()
	m.ExpectBegin()
	expectBalanceRecoveryLock(m, raw, false)
	m.ExpectQuery(regexp.QuoteMeta("UPDATE accounts SET status = 'active', error_message = NULL, schedulable = $2, updated_at = NOW()\nWHERE id = $1 AND deleted_at IS NULL RETURNING updated_at")).WithArgs(int64(194), false).WillReturnRows(sqlmock.NewRows([]string{"updated_at"}).AddRow(stored))
	m.ExpectExec("INSERT INTO scheduler_outbox").WithArgs(service.SchedulerOutboxEventAccountChanged, int64(194), nil, nil, sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(0, 1))
	m.ExpectCommit()
	got, err := r.RecoverAccountBalanceIfObserved(context.Background(), 194, req)
	require.NoError(t, err)
	require.False(t, got.Schedulable)
	require.True(t, got.IndependentLimitsPreserved)
	require.True(t, stored.Equal(got.UpdatedAt))
	require.Equal(t, "owner_confirmed", got.FundingEvidence)
}
func TestBalanceRecoveryRepositoryRollsBackChangedOrPending(t *testing.T) {
	for _, pending := range []bool{false, true} {
		t.Run(map[bool]string{false: "changed identity", true: "pending timer"}[pending], func(t *testing.T) {
			r, m := newExcelBPSCooldownMock(t)
			s, req, raw := balanceRecoveryRepoObservation(t)
			if !pending {
				s.Credentials["api_key"] = "changed"
				var err error
				raw, err = json.Marshal(s)
				require.NoError(t, err)
			}
			m.ExpectBegin()
			expectBalanceRecoveryLock(m, raw, pending)
			m.ExpectRollback()
			got, err := r.RecoverAccountBalanceIfObserved(context.Background(), 194, req)
			require.Error(t, err)
			require.Nil(t, got)
		})
	}
}
func TestBalanceRecoveryRepositoryOutboxFailureRollsBack(t *testing.T) {
	r, m := newExcelBPSCooldownMock(t)
	_, req, raw := balanceRecoveryRepoObservation(t)
	m.ExpectBegin()
	expectBalanceRecoveryLock(m, raw, false)
	m.ExpectQuery("UPDATE accounts SET status = 'active', error_message = NULL, schedulable").WillReturnRows(sqlmock.NewRows([]string{"updated_at"}).AddRow(time.Now()))
	failure := errors.New("outbox unavailable")
	m.ExpectExec("INSERT INTO scheduler_outbox").WillReturnError(failure)
	m.ExpectRollback()
	got, err := r.RecoverAccountBalanceIfObserved(context.Background(), 194, req)
	require.ErrorIs(t, err, failure)
	require.Nil(t, got)
}

func TestSetUpstreamBalanceErrorCommitsOnlyAppliedObservation(t *testing.T) {
	writeErr := errors.New("atomic account/outbox write failed")
	commitErr := errors.New("commit failed")
	for _, tc := range []struct {
		name         string
		affected     int64
		writeErr     error
		commitErr    error
		wantErr      error
		wantApplied  bool
		proxyChanged bool
	}{
		{name: "fresh observation", affected: 1, wantApplied: true},
		{name: "account identity or state changed"},
		{name: "same proxy ID with changed configuration", proxyChanged: true},
		{name: "atomic write failed", writeErr: writeErr, wantErr: writeErr},
		{name: "commit failed", affected: 1, commitErr: commitErr, wantErr: commitErr},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			t.Cleanup(func() { _ = db.Close() })
			client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
			t.Cleanup(func() { _ = client.Close() })
			repo := newAccountRepositoryWithSQL(client, db, nil)
			proxyID := int64(9)
			a := &service.Account{
				ID: 17, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Credentials: map[string]any{"api_key": "fixture-key"}, ProxyID: &proxyID,
				Proxy: &service.Proxy{ID: proxyID, Protocol: "http", Host: "old.example", Port: 8080,
					Username: "user", Password: "pass", Status: service.StatusActive},
			}
			host := a.Proxy.Host
			if tc.proxyChanged {
				host = "new.example"
			}
			mock.ExpectBegin()
			mock.ExpectQuery(`(?s)` + regexp.QuoteMeta("SELECT protocol, host, port") + `.*` + regexp.QuoteMeta("FOR SHARE")).
				WithArgs(proxyID).
				WillReturnRows(sqlmock.NewRows([]string{"protocol", "host", "port", "username", "password", "status"}).
					AddRow("http", host, 8080, "user", "pass", service.StatusActive))
			if !tc.proxyChanged {
				write := mock.ExpectExec(`(?s)`+regexp.QuoteMeta("WITH changed AS")+`.*`+
					regexp.QuoteMeta("WHERE id = $1 AND deleted_at IS NULL AND type = 'apikey' AND platform = $3")+`.*`+
					regexp.QuoteMeta("AND credentials = $4::jsonb AND proxy_id IS NOT DISTINCT FROM $5 AND schedulable = TRUE")+`.*`+
					regexp.QuoteMeta("AND (status = 'active' OR (status = 'error' AND error_message = $2))")+`.*`+
					regexp.QuoteMeta("INSERT INTO scheduler_outbox (event_type, account_id)")+`.*`+
					regexp.QuoteMeta("SELECT $6, id FROM changed")).
					WithArgs(a.ID, service.UpstreamBalanceExhaustedError, a.Platform, `{"api_key":"fixture-key"}`, proxyID, service.SchedulerOutboxEventAccountChanged, false)
				if tc.writeErr != nil {
					write.WillReturnError(tc.writeErr)
				} else {
					write.WillReturnResult(sqlmock.NewResult(0, tc.affected))
				}
			}
			if tc.affected > 0 && tc.writeErr == nil {
				commit := mock.ExpectCommit()
				if tc.commitErr != nil {
					commit.WillReturnError(tc.commitErr)
				}
			} else {
				mock.ExpectRollback()
			}

			applied, err := repo.SetUpstreamBalanceError(context.Background(), a)

			if tc.wantErr != nil {
				require.ErrorIs(t, err, tc.wantErr)
			} else {
				require.NoError(t, err)
			}
			require.Equal(t, tc.wantApplied, applied)
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}

func TestUpdateUpstreamBillingProbeSnapshotRollsBackBalanceTransition(t *testing.T) {
	for _, scenario := range []string{"block then identity conflict", "recover then outbox failure"} {
		t.Run(scenario, func(t *testing.T) {
			repo, mock := newExcelBPSCooldownMock(t)
			now := time.Now().UTC()
			freshUntil := now.Add(time.Minute)
			account := &service.Account{
				ID: 41, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Status: service.StatusActive, Schedulable: true, UpdatedAt: now.Add(-time.Minute),
				Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
				Extra:       map[string]any{service.UpstreamBillingProbeEnabledExtraKey: true},
			}
			amount := 0.0
			nextStatus := service.StatusError
			if scenario == "recover then outbox failure" {
				account.Status = service.StatusError
				account.ErrorMessage = service.UpstreamBalanceExhaustedError
				amount = 10
				nextStatus = service.StatusActive
			}
			snapshot := &service.UpstreamBillingProbeSnapshot{
				Status: service.UpstreamBillingProbeStatusOK, LastAttemptAt: now,
				Balance: &service.UpstreamBalanceSnapshot{
					Status: service.UpstreamBillingProbeStatusOK, HTTPStatus: 200, LastAttemptAt: now, ReceivedAt: &now, FreshUntil: &freshUntil,
					Data: map[string]any{"is_valid": true, "mode": "unrestricted", "unit": "USD", "remaining": amount, "wallet_balance": amount},
				},
			}
			mock.ExpectBegin()
			mock.ExpectExec(regexp.QuoteMeta("UPDATE accounts SET status = '"+nextStatus+"'")).
				WithArgs(account.ID, account.Platform, service.UpstreamBalanceExhaustedError, account.UpdatedAt).
				WillReturnResult(sqlmock.NewResult(0, 1))
			write := mock.ExpectExec("UPDATE accounts SET extra = COALESCE")
			var failure error = service.ErrUpstreamBillingProbeIdentityChanged
			if scenario == "recover then outbox failure" {
				failure = errors.New("outbox unavailable")
				write.WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectExec("INSERT INTO scheduler_outbox").WillReturnError(failure)
			} else {
				write.WillReturnResult(sqlmock.NewResult(0, 0))
			}
			mock.ExpectRollback()
			err := repo.UpdateUpstreamBillingProbeSnapshot(context.Background(), account, snapshot, nil, service.BillingGroupInfo{})
			require.ErrorIs(t, err, failure)
		})
	}
}
