//go:build integration

package repository

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type nativeRateLimitSnapshotRecorder struct {
	service.SchedulerCache
	snapshots []*service.Account
}

func (r *nativeRateLimitSnapshotRecorder) SetAccount(_ context.Context, a *service.Account) error {
	r.snapshots = append(r.snapshots, a)
	return nil
}

func nativeRateLimitOutboxCount(t *testing.T, ctx context.Context, repo *accountRepository) int64 {
	t.Helper()
	rows, err := repo.sql.QueryContext(ctx, `SELECT COUNT(*) FROM scheduler_outbox`)
	require.NoError(t, err)
	defer rows.Close()
	require.True(t, rows.Next())
	var count int64
	require.NoError(t, rows.Scan(&count))
	require.NoError(t, rows.Err())
	return count
}

func nativeRateLimitAccountRow(t *testing.T, ctx context.Context, repo *accountRepository, id int64) map[string]any {
	t.Helper()
	rows, err := repo.sql.QueryContext(ctx, `SELECT to_jsonb(a)::text FROM accounts AS a WHERE id=$1`, id)
	require.NoError(t, err)
	defer rows.Close()
	require.True(t, rows.Next())
	var raw string
	require.NoError(t, rows.Scan(&raw))
	require.NoError(t, rows.Err())
	var row map[string]any
	require.NoError(t, json.Unmarshal([]byte(raw), &row))
	return row
}

func nativeRateLimitObservationForTest(account *service.Account) service.NativeRateLimitClearObservation {
	return service.NativeRateLimitClearObservation{
		RateLimitedAt:          *account.RateLimitedAt,
		RateLimitResetAt:       *account.RateLimitResetAt,
		ProxyID:                account.ProxyID,
		AccessTokenSHA256:      fmt.Sprintf("%x", sha256.Sum256([]byte(account.GetOpenAIAccessToken()))),
		ChatGPTAccountIDSHA256: fmt.Sprintf("%x", sha256.Sum256([]byte(account.GetChatGPTAccountID()))),
	}
}

func TestAccountRepositoryClearNativeRateLimitIfObserved(t *testing.T) {
	for _, tc := range []struct {
		name    string
		mutate  func(context.Context, *accountRepository, int64) error
		changed bool
	}{
		{"matching observation", nil, false},
		{"later reset", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET rate_limit_reset_at = rate_limit_reset_at + INTERVAL '1 hour' WHERE id=$1`, id)
			return err
		}, true},
		{"new generation same reset", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET rate_limited_at = rate_limited_at + INTERVAL '1 second' WHERE id=$1`, id)
			return err
		}, true},
		{"human pause", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET schedulable=false WHERE id=$1`, id)
			return err
		}, true},
		{"status changed", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET status='error' WHERE id=$1`, id)
			return err
		}, true},
		{"token changed", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET credentials=jsonb_set(credentials, '{access_token}', '"other-token"') WHERE id=$1`, id)
			return err
		}, true},
		{"workspace changed", func(ctx context.Context, repo *accountRepository, id int64) error {
			_, err := repo.sql.ExecContext(ctx, `UPDATE accounts SET credentials=jsonb_set(credentials, '{chatgpt_account_id}', '"other-workspace"') WHERE id=$1`, id)
			return err
		}, true},
		{"workspace deleted", func(ctx context.Context, repo *accountRepository, id int64) error {
			_, err := repo.sql.ExecContext(ctx, `UPDATE accounts SET credentials=credentials-'chatgpt_account_id' WHERE id=$1`, id)
			return err
		}, true},
		{"agent identity", func(ctx context.Context, repo *accountRepository, id int64) error {
			_, err := repo.sql.ExecContext(ctx, `UPDATE accounts SET credentials=jsonb_set(credentials, '{auth_mode}', '"agentIdentity"') WHERE id=$1`, id)
			return err
		}, true},
		{"proxy changed", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET proxy_id=NULL WHERE id=$1`, id)
			return err
		}, true},
		{"API key", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET type='apikey' WHERE id=$1`, id)
			return err
		}, true},
		{"Grok account", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET platform='grok' WHERE id=$1`, id)
			return err
		}, true},
		{"deleted", func(ctx context.Context, r *accountRepository, id int64) error {
			_, err := r.sql.ExecContext(ctx, `UPDATE accounts SET deleted_at=NOW() WHERE id=$1`, id)
			return err
		}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			tx := testEntTx(t)
			cache := &nativeRateLimitSnapshotRecorder{}
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, cache)
			proxy := mustCreateProxy(t, tx.Client(), &service.Proxy{Name: "native-recovery-proxy", Protocol: "http", Host: "127.0.0.1", Port: 8080})
			a := mustCreateAccount(t, tx.Client(), &service.Account{
				Name: "native-recovery", Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth,
				Credentials: map[string]any{"access_token": "observed-token", "refresh_token": "keep-refresh", "chatgpt_account_id": " 工作区 "},
				Extra:       map[string]any{"model_rate_limits": map[string]any{"gpt-6-astra": "keep"}, "bps_enabled": true, "openai_403_count": 3},
			})
			limited := time.Date(2026, 10, 2, 16, 0, 0, 123456000, time.UTC)
			reset := limited.Add(24 * time.Hour)
			until := reset.Add(time.Hour)
			_, err := tx.Client().Account.UpdateOneID(a.ID).SetProxyID(proxy.ID).
				SetRateLimitedAt(limited).SetRateLimitResetAt(reset).
				SetOverloadUntil(until).SetTempUnschedulableUntil(until).
				SetTempUnschedulableReason("keep-protection").SetErrorMessage("keep-diagnostic").Save(ctx)
			require.NoError(t, err)
			a.RateLimitedAt, a.RateLimitResetAt, a.ProxyID = &limited, &reset, &proxy.ID
			observed := nativeRateLimitObservationForTest(a)
			if tc.mutate != nil {
				require.NoError(t, tc.mutate(ctx, repo, a.ID))
			}
			before := nativeRateLimitAccountRow(t, ctx, repo, a.ID)
			outboxBefore := nativeRateLimitOutboxCount(t, ctx, repo)
			cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, a.ID, observed)
			require.NoError(t, err)
			require.Equal(t, !tc.changed, cleared)
			after := nativeRateLimitAccountRow(t, ctx, repo, a.ID)
			outboxAfter := nativeRateLimitOutboxCount(t, ctx, repo)
			if tc.changed {
				require.Equal(t, before, after, "a stale or paused account must not mutate any field")
				require.Equal(t, outboxBefore, outboxAfter)
				require.Empty(t, cache.snapshots)
			} else {
				require.Nil(t, after["rate_limited_at"])
				require.Nil(t, after["rate_limit_reset_at"])
				before["rate_limited_at"], before["rate_limit_reset_at"] = nil, nil
				require.Equal(t, before, after, "exactly the two native cooldown fields may change")
				require.Equal(t, outboxBefore+1, outboxAfter)
				require.Len(t, cache.snapshots, 1)
				require.Nil(t, cache.snapshots[0].RateLimitResetAt)
				require.NotNil(t, cache.snapshots[0].TempUnschedulableUntil)
				require.NotNil(t, cache.snapshots[0].OverloadUntil)
				again, err := repo.ClearNativeRateLimitIfObserved(ctx, a.ID, observed)
				require.NoError(t, err)
				require.False(t, again, "retry after success is an idempotent no-op")
				require.Len(t, cache.snapshots, 1)
			}
		})
	}
}

// PostgreSQL rechecks the UPDATE predicates after a concurrent writer releases
// its row lock. A probe that began before a newly committed 429 must lose CAS.
func TestAccountRepositoryClearNativeRateLimitConcurrent429(t *testing.T) {
	for _, delta := range []time.Duration{-time.Minute, 0, time.Hour} {
		t.Run(delta.String(), func(t *testing.T) {
			checkNativeRateLimitConcurrent429(t, delta)
		})
	}
}

func checkNativeRateLimitConcurrent429(t *testing.T, delta time.Duration) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	client := testEntClient(t)
	a := mustCreateAccount(t, client, &service.Account{
		Name: "native-concurrent-recovery", Platform: service.PlatformOpenAI,
		Type: service.AccountTypeOAuth, Credentials: map[string]any{"access_token": "concurrent-test"},
	})
	// This fixture must be committed for the overlapping connection to see it.
	// Clean only its ID after the writers stop; the shared harness is reused.
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cleanupCancel()
		_, err := integrationDB.ExecContext(cleanupCtx, "DELETE FROM scheduler_outbox WHERE account_id=$1", a.ID)
		require.NoError(t, err)
		_, err = integrationDB.ExecContext(cleanupCtx, "DELETE FROM accounts WHERE id=$1", a.ID)
		require.NoError(t, err)
		var remaining int
		err = integrationDB.QueryRowContext(cleanupCtx, `SELECT
		 (SELECT COUNT(*) FROM accounts WHERE id=$1) +
		 (SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1)`, a.ID).Scan(&remaining)
		require.NoError(t, err)
		require.Zero(t, remaining, "committed rate-limit fixture must not leak")
	})
	limited := time.Now().UTC().Add(time.Hour).Truncate(time.Microsecond)
	reset := limited.Add(time.Hour)
	_, err := client.Account.UpdateOneID(a.ID).SetRateLimitedAt(limited).SetRateLimitResetAt(reset).Save(ctx)
	require.NoError(t, err)
	a.RateLimitedAt, a.RateLimitResetAt = &limited, &reset
	observed := nativeRateLimitObservationForTest(a)
	tx := testTx(t)
	writer := newAccountRepositoryWithSQL(client, tx, nil)
	require.NoError(t, writer.SetRateLimited(ctx, a.ID, reset.Add(delta)))
	repo := newAccountRepositoryWithSQL(client, integrationDB, nil)
	type result struct {
		cleared bool
		err     error
	}
	done := make(chan result, 1)
	finished := make(chan struct{})
	t.Cleanup(func() {
		cancel()
		select {
		case <-finished:
		case <-time.After(5 * time.Second):
			t.Error("rate-limit writer did not stop before fixture cleanup")
		}
	})
	go func() {
		defer close(finished)
		cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, a.ID, observed)
		done <- result{cleared, err}
	}()
	// Verify that the recovery query is actually waiting on the concurrent row.
	require.Eventually(t, func() bool {
		var blocked int
		err := integrationDB.QueryRowContext(ctx, `SELECT COUNT(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%WITH updated AS%'`).Scan(&blocked)
		return err == nil && blocked > 0
	}, 2*time.Second, 10*time.Millisecond)
	require.NoError(t, tx.Commit())
	got := <-done
	require.NoError(t, got.err)
	require.False(t, got.cleared)
	after, err := client.Account.Get(ctx, a.ID)
	require.NoError(t, err)
	require.True(t, limited.Add(time.Microsecond).Equal(*after.RateLimitedAt))
	require.True(t, reset.Add(max(delta, 0)).Equal(*after.RateLimitResetAt))
}

func TestAccountRepositoryClearNativeRateLimitIdentityRequired(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	limited := time.Now().UTC().Truncate(time.Microsecond)
	reset := limited.Add(time.Hour)
	account := mustCreateAccount(t, tx.Client(), &service.Account{
		Name: "native-no-workspace", Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth,
		Credentials:   map[string]any{"access_token": "native-token", "organization_id": "new-org"},
		RateLimitedAt: &limited, RateLimitResetAt: &reset,
	})
	observed := nativeRateLimitObservationForTest(account)
	for _, change := range []func(*service.NativeRateLimitClearObservation){
		func(snapshot *service.NativeRateLimitClearObservation) { snapshot.AccessTokenSHA256 = "" },
		func(snapshot *service.NativeRateLimitClearObservation) { snapshot.ChatGPTAccountIDSHA256 = "" },
		func(snapshot *service.NativeRateLimitClearObservation) {
			snapshot.RateLimitedAt = limited.Add(time.Nanosecond)
		},
		func(snapshot *service.NativeRateLimitClearObservation) {
			snapshot.FallbackOrganizationSHA256 = fmt.Sprintf("%x", sha256.Sum256([]byte("old-org")))
		},
	} {
		incomplete := observed
		change(&incomplete)
		cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, account.ID, incomplete)
		require.NoError(t, err)
		require.False(t, cleared)
	}
	for _, invalid := range []map[string]any{{}, {"access_token": ""}, {"access_token": " \t"}, {"access_token": 123}, {"access_token": "native-token", "chatgpt_account_id": false}} {
		_, err := tx.Client().Account.UpdateOneID(account.ID).SetCredentials(invalid).Save(ctx)
		require.NoError(t, err)
		current, err := repo.GetByID(ctx, account.ID)
		require.NoError(t, err)
		cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, account.ID, nativeRateLimitObservationForTest(current))
		require.NoError(t, err)
		require.False(t, cleared)
	}
	_, err := tx.Client().Account.UpdateOneID(account.ID).SetCredentials(account.Credentials).Save(ctx)
	require.NoError(t, err)
	observed.FallbackOrganizationSHA256 = fmt.Sprintf("%x", sha256.Sum256([]byte("new-org")))
	cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, account.ID, observed)
	require.NoError(t, err)
	require.True(t, cleared)
}

func TestAccountRepositoryClearNativeRateLimitStaleSave(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
	account := mustCreateAccount(t, tx.Client(), &service.Account{
		Name: "native-stale-save", Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth,
		Credentials: map[string]any{"access_token": "native-token"},
	})
	reset := time.Now().UTC().Add(time.Hour).Truncate(time.Microsecond)
	require.NoError(t, repo.SetRateLimited(ctx, account.ID, reset))
	stale, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	old := nativeRateLimitObservationForTest(stale)
	require.NoError(t, repo.SetRateLimited(ctx, account.ID, reset))
	stale.Name = "ordinary edit"
	require.NoError(t, repo.Update(ctx, stale))
	require.True(t, stale.RateLimitedAt.After(old.RateLimitedAt))
	require.True(t, stale.RateLimitResetAt.Equal(reset))
	cleared, err := repo.ClearNativeRateLimitIfObserved(ctx, account.ID, old)
	require.NoError(t, err)
	require.False(t, cleared)
	cleared, err = repo.ClearNativeRateLimitIfObserved(ctx, account.ID, nativeRateLimitObservationForTest(stale))
	require.NoError(t, err)
	require.True(t, cleared)
	stale.Name = "edit after clear"
	require.NoError(t, repo.Update(ctx, stale))
	require.Nil(t, stale.RateLimitedAt)
	require.Nil(t, stale.RateLimitResetAt)
	current, err := repo.GetByID(ctx, account.ID)
	require.NoError(t, err)
	require.Nil(t, current.RateLimitedAt)
	require.Nil(t, current.RateLimitResetAt)
}

func TestAccountRepositoryClearNativeRateLimitWriterScope(t *testing.T) {
	for _, platform := range []string{service.PlatformOpenAI, service.PlatformGrok, service.PlatformAnthropic, "shadow"} {
		t.Run(platform, func(t *testing.T) {
			ctx := context.Background()
			tx := testEntTx(t)
			repo := newAccountRepositoryWithSQL(tx.Client(), tx, nil)
			limited := time.Now().UTC().Add(-time.Hour).Truncate(time.Microsecond)
			reset := limited.Add(3 * time.Hour)
			account := &service.Account{Name: "rate-limit-scope", Platform: platform, Type: service.AccountTypeOAuth, RateLimitedAt: &limited, RateLimitResetAt: &reset}
			switch platform {
			case service.PlatformOpenAI:
				account.Type = service.AccountTypeAPIKey
			case "shadow":
				parent := mustCreateAccount(t, tx.Client(), &service.Account{Name: "parent", Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth})
				account.Platform, account.ParentAccountID, account.QuotaDimension = service.PlatformOpenAI, &parent.ID, service.QuotaDimensionSpark
			}
			mustCreateAccount(t, tx.Client(), account)
			before := nativeRateLimitAccountRow(t, ctx, repo, account.ID)
			require.NoError(t, repo.SetRateLimited(ctx, account.ID, reset))
			require.NoError(t, repo.SetRateLimited(ctx, account.ID, reset.Add(-time.Hour)))
			require.Equal(t, before, nativeRateLimitAccountRow(t, ctx, repo, account.ID))
			require.NoError(t, repo.SetRateLimited(ctx, account.ID, reset.Add(time.Hour)))
			current, err := repo.GetByID(ctx, account.ID)
			require.NoError(t, err)
			require.True(t, current.RateLimitResetAt.Equal(reset.Add(time.Hour)))
		})
	}
}
