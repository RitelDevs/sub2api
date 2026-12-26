package repository

import (
	"context"
	"time"
)

// Preserve SQL NULL when no duration was observed. GetGlobalStats coalesces
// this case to zero and also sums prices and tokens that realtime never uses.
func (r *usageLogRepository) GetDashboardAverageDuration(ctx context.Context, start, end time.Time) (*float64, error) {
	var avg *float64
	err := scanSingleRow(ctx, r.sql, `SELECT AVG(duration_ms) FROM usage_logs
		WHERE created_at >= $1 AND created_at < $2`, []any{start, end}, &avg)
	return avg, err
}

// ListDashboardAccountIDs reads only the ID column, in primary-key order.
// Even an unschedulable account can still be serving an in-flight request.
func (r *accountRepository) ListDashboardAccountIDs(ctx context.Context, after int64, limit int) ([]int64, error) {
	rows, err := r.sql.QueryContext(ctx, `SELECT id FROM accounts
		WHERE id > $1 AND deleted_at IS NULL ORDER BY id LIMIT $2`, after, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
