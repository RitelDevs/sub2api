//go:build unit

package repository

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func TestGroupRepositoryGetGroupStats(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	db.SetMaxOpenConns(1)
	ctx := t.Context()
	_, err = db.ExecContext(ctx, `
		CREATE TABLE groups (id INTEGER PRIMARY KEY, deleted_at TEXT);
		CREATE TABLE api_keys (id INTEGER PRIMARY KEY, group_id INTEGER, status TEXT, deleted_at TEXT);
		CREATE TABLE api_key_groups (api_key_id INTEGER, group_id INTEGER, PRIMARY KEY (api_key_id, group_id));
		CREATE TABLE usage_logs (group_id INTEGER, api_key_id INTEGER, created_at TEXT, total_cost NUMERIC, actual_cost NUMERIC);
		CREATE TABLE usage_group_rollup_state (id INTEGER PRIMARY KEY, expired_before TEXT);
		INSERT INTO usage_group_rollup_state VALUES (1, '2026-02-01');
		INSERT INTO groups VALUES (1,NULL), (2,NULL), (3,NULL), (4,'2026-02-02');
		INSERT INTO api_keys VALUES (10,1,'active',NULL), (11,1,'inactive',NULL), (12,2,'active',NULL),
			(13,1,'active','2026-02-02'), (14,2,'active',NULL);
		INSERT INTO api_key_groups VALUES (10,1), (10,2), (12,1), (13,1);
		INSERT INTO usage_logs VALUES
			(1,10,'1969-12-31',20,20), (1,10,'2026-01-31',90,90), (1,10,'2026-02-01',7,1.25),
			(1,13,'2026-02-02',3,0.5), (1,14,'2026-02-03',3,0.5),
			(2,10,'2026-02-03',1,0), (NULL,10,'2026-02-03',40,40);`)
	require.NoError(t, err)
	repo := newGroupRepositoryWithSQL(nil, db)

	// A duplicate binding counts once. A deleted or moved key still has historical usage.
	stats, err := repo.GetGroupStats(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, service.GroupStats{TotalAPIKeys: 3, ActiveAPIKeys: 2, TotalRequests: 3, TotalCost: 2.25}, stats)

	// A free request and no requests must remain distinguishable.
	stats, err = repo.GetGroupStats(ctx, 2)
	require.NoError(t, err)
	require.Equal(t, service.GroupStats{TotalAPIKeys: 3, ActiveAPIKeys: 3, TotalRequests: 1}, stats)
	stats, err = repo.GetGroupStats(ctx, 3)
	require.NoError(t, err)
	require.Equal(t, service.GroupStats{}, stats)
	for _, id := range []int64{4, 5} {
		_, err = repo.GetGroupStats(ctx, id)
		require.ErrorIs(t, err, service.ErrGroupNotFound)
	}

	// Missing rollup state falls back to raw usage from the Unix epoch.
	_, err = db.ExecContext(ctx, `DELETE FROM usage_group_rollup_state`)
	require.NoError(t, err)
	stats, err = repo.GetGroupStats(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, int64(4), stats.TotalRequests)
	require.Equal(t, 92.25, stats.TotalCost)

	canceled, cancel := context.WithCancel(ctx)
	cancel()
	_, err = repo.GetGroupStats(canceled, 1)
	require.ErrorIs(t, err, context.Canceled)
}
