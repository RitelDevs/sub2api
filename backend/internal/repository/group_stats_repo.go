package repository

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

var _ service.GroupStatsReader = (*groupRepository)(nil)

// GetGroupStats reads both aggregates in one snapshot. Membership changes must
// never move historical usage, and joining individual keys to logs would fan out costs.
func (r *groupRepository) GetGroupStats(ctx context.Context, groupID int64) (service.GroupStats, error) {
	// api_key_groups has a unique (api_key_id, group_id) pair. Exclude the
	// primary binding in the second branch so UNION ALL needs no sort.
	const query = `
		WITH members AS (
			SELECT status FROM api_keys WHERE group_id = $1 AND deleted_at IS NULL
			UNION ALL
			SELECT k.status FROM api_key_groups b
			JOIN api_keys k ON k.id = b.api_key_id
			WHERE b.group_id = $1 AND k.deleted_at IS NULL AND k.group_id IS DISTINCT FROM $1
		), key_stats AS (
			SELECT COUNT(*) AS total_api_keys, COUNT(*) FILTER (WHERE status = $2) AS active_api_keys
			FROM members
		), usage_stats AS (
			-- Daily rollups contain cost only. Count and sum the same retained
			-- rows, using the rollup fallback floor even during a rebuild.
			SELECT COUNT(*) AS total_requests, COALESCE(SUM(actual_cost), 0) AS total_cost
			FROM usage_logs
			WHERE group_id = $1 AND created_at >= COALESCE(
				(SELECT expired_before FROM usage_group_rollup_state WHERE id = 1 AND expired_before > $3), $3
			)
		)
		SELECT k.total_api_keys, k.active_api_keys, u.total_requests, u.total_cost
		FROM groups g CROSS JOIN key_stats k CROSS JOIN usage_stats u
		WHERE g.id = $1 AND g.deleted_at IS NULL`
	var stats service.GroupStats
	err := scanSingleRow(ctx, txAwareSQLExecutor(ctx, r.sql, r.client), query,
		[]any{groupID, service.StatusActive, time.Unix(0, 0).UTC()},
		&stats.TotalAPIKeys, &stats.ActiveAPIKeys, &stats.TotalRequests, &stats.TotalCost)
	if errors.Is(err, sql.ErrNoRows) {
		return service.GroupStats{}, service.ErrGroupNotFound
	}
	if err != nil {
		return service.GroupStats{}, err
	}
	return stats, nil
}
