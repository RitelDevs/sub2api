package repository

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/Wei-Shaw/sub2api/migrations"
	"github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

const (
	testSchedulerIndex150    = "150_account_group_scheduler_indexes_notx.sql"
	testSchedulerIndexRepair = "403z_repair_account_group_scheduler_indexes_notx.sql"
	testGroupPriorityIndex   = "idx_account_groups_group_priority_account"
	testAccountPriorityIndex = "idx_account_groups_account_priority_group"
)

// Like the other upgrade-path tests, this uses one newly created database per
// scenario on an explicitly supplied disposable server. Concurrent DDL cannot
// run inside the usual rollback-only integration test transaction.
func TestAccountGroupSchedulerIndexMigrations(t *testing.T) {
	dsn := os.Getenv("SUB2API_UPGRADE_TEST_POSTGRES_URL")
	if dsn == "" {
		t.Skip("set SUB2API_UPGRADE_TEST_POSTGRES_URL to a disposable PostgreSQL server")
	}
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, admin.Close()) })
	newDB := func(t *testing.T) (context.Context, *sql.DB) {
		t.Helper()
		ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
		t.Cleanup(cancel)
		u, err := url.Parse(dsn)
		require.NoError(t, err)
		name := fmt.Sprintf("scheduler_index_upgrade_%d", time.Now().UnixNano())
		quoted := pq.QuoteIdentifier(name)
		_, err = admin.ExecContext(ctx, "CREATE DATABASE "+quoted+" TEMPLATE template0")
		require.NoError(t, err)
		t.Cleanup(func() {
			cleanup, stop := context.WithTimeout(context.Background(), 10*time.Second)
			defer stop()
			_, err := admin.ExecContext(cleanup, "DROP DATABASE "+quoted+" WITH (FORCE)")
			require.NoError(t, err)
		})
		u.Path = "/" + name
		db, err := sql.Open("postgres", u.String())
		require.NoError(t, err)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		_, err = db.ExecContext(ctx, "CREATE TABLE account_groups (group_id bigint, priority integer, account_id bigint)")
		require.NoError(t, err)
		return ctx, db
	}
	files := fstest.MapFS{}
	for _, filename := range []string{testSchedulerIndex150, testSchedulerIndexRepair} {
		content, err := migrations.FS.ReadFile(filename)
		require.NoError(t, err)
		files[filename] = &fstest.MapFile{Data: content}
	}
	only150 := fstest.MapFS{testSchedulerIndex150: files[testSchedulerIndex150]}

	t.Run("fresh and healthy replay", func(t *testing.T) {
		ctx, db := newDB(t)
		require.NoError(t, applyMigrationsFS(ctx, db, only150))
		before := requireSchedulerIndexes(t, ctx, db)
		require.NoError(t, applyMigrationsFS(ctx, db, files))
		require.Equal(t, before, requireSchedulerIndexes(t, ctx, db))
		require.NoError(t, applyMigrationsFS(ctx, db, files))
		require.Equal(t, before, requireSchedulerIndexes(t, ctx, db))
		requireSchedulerIndexMigrationRecords(t, ctx, db, 1, 1)
	})
	t.Run("missing second index blocks completion", func(t *testing.T) {
		ctx, db := newDB(t)
		first, _, found := strings.Cut(string(files[testSchedulerIndex150].Data), ";")
		require.True(t, found)
		partial := fstest.MapFS{testSchedulerIndex150: &fstest.MapFile{Data: []byte(first + ";")}}
		require.ErrorContains(t, applyMigrationsFS(ctx, db, partial), testAccountPriorityIndex)
		require.True(t, readSchedulerIndex(t, ctx, db, testGroupPriorityIndex).valid)
		requireSchedulerIndexMigrationRecords(t, ctx, db, 0, 0)
	})
	t.Run("same name in another schema", func(t *testing.T) {
		ctx, db := newDB(t)
		_, err := db.ExecContext(ctx, `CREATE SCHEMA other;
			CREATE TABLE other.account_groups (LIKE public.account_groups);
			CREATE INDEX `+testGroupPriorityIndex+` ON other.account_groups (priority)`)
		require.NoError(t, err)
		foreign := readSchedulerIndex(t, ctx, db, "other."+testGroupPriorityIndex)
		require.NoError(t, applyMigrationsFS(ctx, db, files))
		requireSchedulerIndexes(t, ctx, db)
		require.Equal(t, foreign, readSchedulerIndex(t, ctx, db, "other."+testGroupPriorityIndex))
		requireSchedulerIndexMigrationRecords(t, ctx, db, 1, 1)
	})

	for _, scenario := range []struct {
		name     string
		index    string
		recorded bool
	}{
		{"cancel first and retry 150", testGroupPriorityIndex, false},
		{"cancel second and retry 150", testAccountPriorityIndex, false},
		{"historical recorded invalid index", testGroupPriorityIndex, true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			ctx, db := newDB(t)
			if scenario.index == testAccountPriorityIndex {
				_, err := db.ExecContext(ctx, "CREATE INDEX "+testGroupPriorityIndex+" ON account_groups (group_id, priority, account_id)")
				require.NoError(t, err)
			}
			cancelSchedulerIndexBuild(t, ctx, db, "account_groups", func() error { return applyMigrationsFS(ctx, db, only150) })
			invalid := readSchedulerIndex(t, ctx, db, scenario.index)
			require.False(t, invalid.valid)
			requireSchedulerIndexMigrationRecords(t, ctx, db, 0, 0)
			if scenario.recorded {
				// A historical runner skipped the invalid name, built the second index,
				// and recorded the original immutable checksum as successfully applied.
				_, err := db.ExecContext(ctx, "CREATE INDEX "+testAccountPriorityIndex+" ON account_groups (account_id, priority, group_id)")
				require.NoError(t, err)
				_, err = db.ExecContext(ctx, `INSERT INTO schema_migrations(filename, checksum) VALUES ($1, $2)`, testSchedulerIndex150, "08e0bc5840e17a8f812646b04ca2578ce20884e0458b9dfaa5eb14ce845bc7c3")
				require.NoError(t, err)
				healthy := readSchedulerIndex(t, ctx, db, testAccountPriorityIndex)
				require.NoError(t, applyMigrationsFS(ctx, db, files))
				require.Equal(t, healthy, readSchedulerIndex(t, ctx, db, testAccountPriorityIndex))
				requireSchedulerIndexMigrationRecords(t, ctx, db, 1, 1)
			} else {
				require.NoError(t, applyMigrationsFS(ctx, db, only150))
				requireSchedulerIndexMigrationRecords(t, ctx, db, 1, 0)
			}
			requireSchedulerIndexes(t, ctx, db)
		})
	}

	for _, scenario := range []struct {
		name, table, columns string
		invalid, recorded    bool
	}{
		{"wrong columns in 150", "account_groups", "(priority, account_id, group_id)", false, false},
		{"foreign invalid index in repair", "other_groups", "(group_id, priority, account_id)", true, true},
		{"wrong direction in repair", "account_groups", "(group_id DESC, priority, account_id)", false, true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			ctx, db := newDB(t)
			want150 := 0
			if scenario.recorded {
				require.NoError(t, applyMigrationsFS(ctx, db, only150))
				_, err := db.ExecContext(ctx, "DROP INDEX "+testGroupPriorityIndex)
				require.NoError(t, err)
				want150 = 1
			}
			if scenario.table == "other_groups" {
				_, err := db.ExecContext(ctx, "CREATE TABLE other_groups (LIKE account_groups)")
				require.NoError(t, err)
			}
			create := func() error {
				_, err := db.ExecContext(ctx, "CREATE INDEX CONCURRENTLY "+testGroupPriorityIndex+" ON "+scenario.table+" "+scenario.columns)
				return err
			}
			if scenario.invalid {
				cancelSchedulerIndexBuild(t, ctx, db, scenario.table, create)
			} else {
				require.NoError(t, create())
			}
			before := readSchedulerIndex(t, ctx, db, testGroupPriorityIndex)
			require.Equal(t, !scenario.invalid, before.valid)
			require.Error(t, applyMigrationsFS(ctx, db, files))
			require.Equal(t, before, readSchedulerIndex(t, ctx, db, testGroupPriorityIndex))
			requireSchedulerIndexMigrationRecords(t, ctx, db, want150, 0)
		})
	}
}

func cancelSchedulerIndexBuild(t *testing.T, ctx context.Context, db *sql.DB, table string, build func() error) {
	t.Helper()
	holder, err := db.BeginTx(ctx, nil)
	require.NoError(t, err)
	defer func() { _ = holder.Rollback() }()
	_, err = holder.ExecContext(ctx, "INSERT INTO "+pq.QuoteIdentifier(table)+" VALUES (1, 1, 1)")
	require.NoError(t, err)
	result := make(chan error, 1)
	go func() { result <- build() }()
	var pid int
	require.Eventually(t, func() bool {
		return db.QueryRowContext(ctx, `SELECT pid FROM pg_stat_progress_create_index
			WHERE datid=(SELECT oid FROM pg_database WHERE datname=current_database())
			AND relid=$1::regclass AND phase LIKE 'waiting for writers%'`, table).Scan(&pid) == nil
	}, 10*time.Second, 20*time.Millisecond)
	var canceled bool
	require.NoError(t, db.QueryRowContext(ctx, "SELECT pg_cancel_backend($1)", pid).Scan(&canceled))
	require.True(t, canceled)
	var pgErr *pq.Error
	require.ErrorAs(t, <-result, &pgErr)
	require.Equal(t, pq.ErrorCode("57014"), pgErr.Code)
}

type schedulerIndexCatalogState struct {
	oid        int64
	definition string
	valid      bool
	ready      bool
	live       bool
}

func readSchedulerIndex(t *testing.T, ctx context.Context, db *sql.DB, index string) schedulerIndexCatalogState {
	t.Helper()
	var s schedulerIndexCatalogState
	require.NoError(t, db.QueryRowContext(ctx, `SELECT indexrelid, pg_get_indexdef(indexrelid), indisvalid, indisready, indislive
		FROM pg_index WHERE indexrelid=$1::regclass`, index).Scan(&s.oid, &s.definition, &s.valid, &s.ready, &s.live))
	return s
}

func requireSchedulerIndexes(t *testing.T, ctx context.Context, db *sql.DB) []schedulerIndexCatalogState {
	t.Helper()
	group := readSchedulerIndex(t, ctx, db, testGroupPriorityIndex)
	account := readSchedulerIndex(t, ctx, db, testAccountPriorityIndex)
	require.Equal(t, "CREATE INDEX "+testGroupPriorityIndex+" ON public.account_groups USING btree (group_id, priority, account_id)", group.definition)
	require.Equal(t, "CREATE INDEX "+testAccountPriorityIndex+" ON public.account_groups USING btree (account_id, priority, group_id)", account.definition)
	require.True(t, group.valid && group.ready && group.live)
	require.True(t, account.valid && account.ready && account.live)
	return []schedulerIndexCatalogState{group, account}
}

func requireSchedulerIndexMigrationRecords(t *testing.T, ctx context.Context, db *sql.DB, want150, wantRepair int) {
	t.Helper()
	var original, repair int
	require.NoError(t, db.QueryRowContext(ctx, `SELECT count(*) FILTER (WHERE filename = $1), count(*) FILTER (WHERE filename = $2) FROM schema_migrations`, testSchedulerIndex150, testSchedulerIndexRepair).Scan(&original, &repair))
	require.Equal(t, want150, original)
	require.Equal(t, wantRepair, repair)
}
