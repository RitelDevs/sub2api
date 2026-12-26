package repository

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

var _ service.ProxyStatsRepository = (*proxyRepository)(nil)

// Reuse the list's deduplicated static and request-mode bindings. An existing
// proxy with no accounts has a group of its own, a deleted one has no row.
func (r *proxyRepository) GetProxyAccountCounts(ctx context.Context, proxyID int64) (total, active int64, err error) {
	const query = configuredAccountProxyReferencesSQL + `
		SELECT COUNT(a.id), COUNT(*) FILTER (WHERE a.status = $2)
		FROM proxies p
		LEFT JOIN configured_account_proxy_refs refs ON refs.proxy_id = p.id
		LEFT JOIN accounts a ON a.id = refs.account_id
		WHERE p.id = $1 AND p.deleted_at IS NULL
		GROUP BY p.id`
	err = scanSingleRow(ctx, txAwareSQLExecutor(ctx, r.sql, r.client), query,
		[]any{proxyID, service.StatusActive}, &total, &active)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, service.ErrProxyNotFound
	}
	return total, active, err
}

// The application trace UUID is unique, including for unbilled failures. The
// final response owner is a 1-based root egress, never a nested HTTP transport
// or an earlier retry. Skip truncated/ambiguous owners rather than assigning
// history from today's bindings. The time index bounds the JSON work. Avoid
// expanding attempts or joining usage/error logs, which would multiply samples.
// The uncorrelated subqueries build the two JSONB probes once per statement.
const proxyOperationStatsSQL = `
WITH traces AS (
	SELECT detail->'operation' AS op, detail->'final_response_attempt' AS owner_number,
	       detail->'attempts'->(CASE WHEN (detail->'final_response_attempt')::text ~ '^[1-9][0-9]{0,8}$'
	                                THEN (detail->>'final_response_attempt')::int - 1 END) AS owner
	FROM request_connection_traces
	WHERE source = 'application' AND started_at >= $2 AND started_at < $3
	  AND detail @> (SELECT jsonb_build_object('attempts', jsonb_build_array(jsonb_build_object('proxy_id', $1::bigint))))
	  AND COALESCE(detail->'truncated', 'false'::jsonb) = 'false'::jsonb
), samples AS (
	SELECT op->>'final_outcome' AS outcome,
	       CASE WHEN jsonb_typeof(op->'server_elapsed_ms') = 'number'
	            THEN (op->>'server_elapsed_ms')::numeric END AS elapsed_ms
	FROM traces
	WHERE op->'version' = '2'::jsonb AND owner->'number' = owner_number
	  AND owner @> (SELECT jsonb_build_object('kind', 'egress', 'proxy_id', $1::bigint))
	  AND COALESCE(owner->'parent', '0'::jsonb) = '0'::jsonb
)
SELECT COUNT(*), COUNT(*) FILTER (WHERE outcome = 'completed'),
       COUNT(*) FILTER (WHERE outcome IN ('completed','failed','incomplete','limited','client_disconnected','cancelled')),
       COALESCE(AVG(elapsed_ms) FILTER (WHERE elapsed_ms >= 0), 0),
       COUNT(*) FILTER (WHERE elapsed_ms >= 0)
FROM samples`

func (r *proxyRepository) GetProxyOperationStats(ctx context.Context, proxyID int64, start, end time.Time) (service.ProxyOperationStats, error) {
	var stats service.ProxyOperationStats
	err := scanSingleRow(ctx, txAwareSQLExecutor(ctx, r.sql, r.client), proxyOperationStatsSQL,
		[]any{proxyID, start, end}, &stats.TotalRequests, &stats.SuccessfulRequests,
		&stats.SuccessRateSamples, &stats.AverageLatency, &stats.AverageLatencySamples)
	return stats, err
}
