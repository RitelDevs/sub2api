//go:build unit && issue1077

package handler

import (
	"context"
	"database/sql"
	"os"
	"sync"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// Keep the command and usage counts observable even if the database deduplicates a duplicate write.
type wsHandshakeBilling struct {
	service.UsageBillingRepository
	mu       sync.Mutex
	attempts []service.UsageBillingCommand
	usage    *wsHandshakeUsageRepo
	db       *sql.DB
}

type wsHandshakeUsageRepo struct {
	service.UsageLogRepository
	created chan *service.UsageLog
}

func (u *wsHandshakeUsageRepo) Create(ctx context.Context, row *service.UsageLog) (bool, error) {
	inserted := true
	var err error
	if u.UsageLogRepository != nil {
		inserted, err = u.UsageLogRepository.Create(ctx, row)
		if err != nil {
			return false, err
		}
	}
	u.created <- row
	return inserted, nil
}

// WS_HANDSHAKE_TEST_DSN can point to an isolated PostgreSQL test database with
// this revision's migrations. Each case uses its own connection-local tables.
func newWSHandshakeBilling(t *testing.T) *wsHandshakeBilling {
	t.Helper()
	b := &wsHandshakeBilling{usage: &wsHandshakeUsageRepo{created: make(chan *service.UsageLog, 4)}}
	if dsn := os.Getenv("WS_HANDSHAKE_TEST_DSN"); dsn != "" {
		db, err := sql.Open("postgres", dsn)
		require.NoError(t, err)
		t.Cleanup(func() { _ = db.Close() })
		db.SetMaxOpenConns(1)
		_, err = db.ExecContext(t.Context(), "SET search_path TO pg_temp")
		require.NoError(t, err)
		for _, name := range []string{"users", "api_keys", "accounts", "auto_credit_config", "user_platform_quotas", "usage_billing_dedup", "usage_billing_dedup_archive", "usage_billing_quotes", "usage_logs"} {
			_, err = db.ExecContext(t.Context(), "CREATE TEMP TABLE "+name+" (LIKE public."+name+" INCLUDING ALL)")
			require.NoError(t, err)
		}
		b.db = db
		b.UsageBillingRepository = repository.NewUsageBillingRepository(nil, db)
		b.usage.UsageLogRepository = repository.NewUsageLogRepository(nil, db)
	}
	return b
}

func (b *wsHandshakeBilling) Apply(ctx context.Context, cmd *service.UsageBillingCommand) (*service.UsageBillingApplyResult, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.attempts = append(b.attempts, *cmd)
	if b.db != nil {
		_, err := b.db.ExecContext(ctx, `INSERT INTO users(id,email,password_hash,balance) VALUES ($1,'wallet@example.invalid','fixture',10) ON CONFLICT DO NOTHING`, cmd.UserID)
		if err != nil {
			return nil, err
		}
		return b.UsageBillingRepository.Apply(ctx, cmd)
	}
	return &service.UsageBillingApplyResult{Applied: true}, nil
}

func (b *wsHandshakeBilling) assertOne(t *testing.T, requestID string, apiKeyID, accountID int64) {
	t.Helper()
	b.mu.Lock()
	defer b.mu.Unlock()
	require.Len(t, b.attempts, 1)
	cmd := b.attempts[0]
	require.Equal(t, requestID, cmd.RequestID)
	require.Equal(t, apiKeyID, cmd.APIKeyID)
	require.Equal(t, accountID, cmd.AccountID)
	require.NotEmpty(t, cmd.RequestFingerprint)
	if b.db != nil {
		var matched int
		err := b.db.QueryRowContext(t.Context(), `SELECT count(*) FROM usage_logs u JOIN usage_billing_dedup d USING(request_id,api_key_id) JOIN usage_billing_quotes q USING(request_id,api_key_id,request_fingerprint) WHERE u.request_id=$1 AND u.api_key_id=$2 AND u.account_id=$3`, requestID, apiKeyID, accountID).Scan(&matched)
		require.NoError(t, err)
		require.Equal(t, 1, matched)
		b.assertStoredCounts(t, 1)
	}
}

func (b *wsHandshakeBilling) assertEmpty(t *testing.T) {
	t.Helper()
	b.mu.Lock()
	defer b.mu.Unlock()
	require.Empty(t, b.attempts)
	if b.db != nil {
		b.assertStoredCounts(t, 0)
	}
}

func (b *wsHandshakeBilling) assertStoredCounts(t *testing.T, expected int) {
	t.Helper()
	for _, table := range []string{"usage_logs", "usage_billing_dedup", "usage_billing_quotes"} {
		var rows int
		require.NoError(t, b.db.QueryRowContext(t.Context(), "SELECT count(*) FROM "+table).Scan(&rows))
		require.Equal(t, expected, rows, table)
	}
}
