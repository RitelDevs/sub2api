//go:build integration

package repository

import (
	"testing"
	"testing/fstest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/migrations"
	"github.com/stretchr/testify/require"
)

func TestOpsAlertSilenceScopes(test *testing.T) {
	ctx := test.Context()
	repo, rule := createCapacityEventRule(test, "oauth_available_accounts", 2)
	now := time.Now().UTC().Truncate(time.Second)
	until := now.Add(time.Minute)
	group, other := int64(12), int64(25)
	region := "test-region"
	check := func(groupID *int64, area *string, at time.Time, expected bool) {
		test.Helper()
		muted, err := repo.IsAlertSilenced(ctx, rule.ID, service.PlatformOpenAI, groupID, area, at)
		require.NoError(test, err)
		require.Equal(test, expected, muted)
	}
	check(nil, nil, now, false)
	test.Cleanup(func() {
		_, err := integrationDB.Exec("DELETE FROM ops_alert_silences WHERE rule_id=$1", rule.ID)
		require.NoError(test, err)
	})
	_, err := repo.CreateAlertSilence(ctx, &service.OpsAlertSilence{RuleID: rule.ID, Platform: service.PlatformOpenAI, GroupID: &group, Until: until})
	require.NoError(test, err)
	check(&group, nil, now, true)
	check(&group, nil, until, false)
	check(&other, nil, now, false)
	check(&group, &region, now, false)
	check(nil, nil, now, false)
	_, err = repo.CreateAlertSilence(ctx, &service.OpsAlertSilence{RuleID: rule.ID, Platform: service.PlatformOpenAI, Until: until})
	require.NoError(test, err)
	check(nil, nil, now, true)
	check(nil, nil, until, false)
}

func TestOpsAlertSilenceUpgrade(test *testing.T) {
	ctx := test.Context()
	database := newMigrationCheckDatabase(test)
	history := fstest.MapFS{}
	apply := func(name string) []byte {
		test.Helper()
		data, err := migrations.FS.ReadFile(name)
		require.NoError(test, err)
		history[name] = &fstest.MapFile{Data: data}
		require.NoError(test, applyMigrationsFS(ctx, database, history))
		require.NoError(test, checkMigrationsFS(ctx, database, history))
		return data
	}
	const previous = "037_ops_alert_silences.sql"
	apply(previous)
	oldHistory := fstest.MapFS{previous: history[previous]}
	repo := NewOpsRepository(database)
	now := time.Now().UTC()
	_, err := repo.IsAlertSilenced(ctx, 9, service.PlatformOpenAI, nil, nil, now)
	require.ErrorContains(test, err, "ops_alert_silences")
	repair := apply("436_restore_ops_alert_silences.sql")
	require.ErrorContains(test, checkMigrationsFS(ctx, database, oldHistory), "unknown applied migration")
	_, err = repo.CreateAlertSilence(ctx, &service.OpsAlertSilence{RuleID: 9, Platform: service.PlatformOpenAI, Until: now.Add(time.Minute)})
	require.NoError(test, err)
	_, err = database.ExecContext(ctx, string(repair))
	require.NoError(test, err)
	muted, err := repo.IsAlertSilenced(ctx, 9, service.PlatformOpenAI, nil, nil, now)
	require.NoError(test, err)
	require.True(test, muted)
	var lookup bool
	require.NoError(test, database.QueryRowContext(ctx, "SELECT to_regclass('idx_ops_alert_silences_lookup') IS NOT NULL").Scan(&lookup))
	require.True(test, lookup)
}
