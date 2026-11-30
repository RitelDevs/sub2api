package repository

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

// GetAccountListStatsBatch uses the same charges and disjoint bucket boundaries
// as the financial account dialog. API-equivalent prices are supplemental.
func (r *usageLogRepository) GetAccountListStatsBatch(ctx context.Context, ids []int64, from, until time.Time) (map[int64]*usagestats.AccountStats, error) {
	result := make(map[int64]*usagestats.AccountStats, len(ids))
	if len(ids) == 0 {
		return result, nil
	}
	if r.db == nil {
		return nil, fmt.Errorf("account statistics database unavailable")
	}
	tx, err := r.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = tx.ExecContext(ctx, `SET LOCAL statement_timeout='4000ms'`); err != nil {
		return nil, err
	}
	if _, err = tx.ExecContext(ctx, `SET LOCAL work_mem='8MB'`); err != nil {
		return nil, err
	}
	if err = accountUsageReady(ctx, tx, from, until); err != nil {
		return nil, err
	}
	// Legacy conversion must also be complete: the dialog's legacy fallback may
	// scan old events, which is unsuitable for a frequently refreshed list.
	var pending bool
	if err = tx.QueryRowContext(ctx, financialWindowBounds+` SELECT EXISTS(SELECT 1 FROM account_profit_legacy_buckets,bounds WHERE bucket>=lo AND bucket<hi)`, from, until).Scan(&pending); err != nil {
		return nil, err
	}
	if pending {
		return nil, service.ErrAccountUsageBuilding
	}
	query := strings.ReplaceAll(accountUsageWindow, "($3::bigint=0 OR account_id=$3)", "account_id=ANY($3::bigint[])") + `
 SELECT account_id,sum(requests),sum(tokens),sum(account_charge),sum(standard_charge),sum(user_charge)
 FROM facts GROUP BY account_id`
	rows, err := tx.QueryContext(ctx, query, from, until, pq.Array(ids))
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id int64
		v := &usagestats.AccountStats{}
		if err = rows.Scan(&id, &v.Requests, &v.Tokens, &v.Cost, &v.StandardCost, &v.UserCost); err != nil {
			_ = rows.Close()
			return nil, err
		}
		result[id] = v
	}
	err = rows.Err()
	closeErr := rows.Close()
	if err != nil {
		return nil, err
	}
	if closeErr != nil {
		return nil, closeErr
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	// Only a completed query can establish a real zero.
	for _, id := range ids {
		if result[id] == nil {
			result[id] = &usagestats.AccountStats{}
		}
	}
	r.attachAccountListAPIEquivalent(ctx, result, ids, from, until)
	return result, nil
}

// API-equivalent prices are computed from tokens and service tier, and cannot
// be recovered from the financial rollups. Keep this lookup bounded so an
// expensive estimate cannot outlive the request budget or discard account charges.
func (r *usageLogRepository) attachAccountListAPIEquivalent(ctx context.Context, result map[int64]*usagestats.AccountStats, ids []int64, from, until time.Time) {
	estimateCtx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	query := accountAPIEquivalentRowsCTE("account_id = ANY($1) AND created_at >= $2 AND created_at < $3") + `
 SELECT account_id, COUNT(*)` + accountAPIEquivalentAggregate + `
 FROM api_equivalent_rows GROUP BY account_id`
	rows, err := r.db.QueryContext(estimateCtx, query, pq.Array(ids), from, until)
	if err != nil {
		return
	}
	defer func() { _ = rows.Close() }()
	values := make(map[int64]usagestats.AccountStats, len(ids))
	for rows.Next() {
		var id, requests int64
		var v usagestats.AccountStats
		if err := rows.Scan(&id, &requests, &v.APIEquivalentCost, &v.APIEquivalentUnpricedRequests, &v.APIEquivalentInternalPricedRequests); err != nil {
			return
		}
		v.Requests = requests
		values[id] = v
	}
	if rows.Err() != nil {
		return
	}
	for id, stats := range result {
		v, ok := values[id]
		if !ok && stats.Requests == 0 {
			zero := 0.0
			v.APIEquivalentCost = &zero
		} else if !ok || v.Requests != stats.Requests {
			continue
		}
		stats.APIEquivalentCost = v.APIEquivalentCost
		stats.APIEquivalentUnpricedRequests = v.APIEquivalentUnpricedRequests
		stats.APIEquivalentInternalPricedRequests = v.APIEquivalentInternalPricedRequests
	}
}
