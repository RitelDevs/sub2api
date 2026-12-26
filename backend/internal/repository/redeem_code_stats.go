package repository

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

var _ service.RedeemCodeStatsReader = (*redeemCodeRepository)(nil)

// Match the four types accepted by GenerateRedeemCodesRequest. Preserve the old
// by_type.trial key for literal trial rows only, separate from subscriptions.
// Admin adjustments and QQ rewards share this table. As in lockPaymentRedemptionGuard,
// an order reserves its code for internal fulfillment even before it is used.
// Zero days grants the default term. Reductions need an existing recipient and
// subscription, but reduceOrCancelSubscription doesn't require an unexpired term.
const redeemCodeStatsSQL = `
WITH inventory AS (
    SELECT r.type, r.value, r.status, r.expires_at, r.group_id, r.validity_days,
           r.status = 'unused' AND (r.expires_at IS NULL OR r.expires_at > $1) AS is_unused
    FROM redeem_codes r
    WHERE r.type IN ('balance', 'concurrency', 'subscription', 'invitation', 'trial')
      AND NOT EXISTS (SELECT 1 FROM payment_orders p WHERE p.recharge_code = r.code)
)
SELECT COUNT(*),
       COUNT(*) FILTER (WHERE is_unused),
       COUNT(*) FILTER (WHERE is_unused AND (
           type IN ('balance', 'concurrency', 'invitation') OR (
               type = 'subscription'
               AND group_id IN (SELECT id FROM groups WHERE deleted_at IS NULL AND subscription_type = 'subscription')
               AND (validity_days >= 0 OR EXISTS (
                   SELECT 1 FROM user_subscriptions s
                   JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
                   WHERE s.group_id = r.group_id AND s.deleted_at IS NULL
               ))
           )
       )),
       COUNT(*) FILTER (WHERE status = 'used'),
       COUNT(*) FILTER (WHERE status = 'expired' OR (status = 'unused' AND expires_at <= $1)),
       COUNT(*) FILTER (WHERE status = 'disabled'),
       COUNT(*) FILTER (WHERE type = 'balance'),
       COUNT(*) FILTER (WHERE type = 'concurrency'),
       COUNT(*) FILTER (WHERE type = 'subscription'),
       COUNT(*) FILTER (WHERE type = 'invitation'),
       COUNT(*) FILTER (WHERE type = 'trial'),
       COALESCE(SUM(value) FILTER (WHERE type = 'balance' AND value > 0), 0),
       COALESCE(SUM(value) FILTER (WHERE type = 'balance' AND value > 0 AND status = 'used'), 0)
FROM inventory r`

func (r *redeemCodeRepository) GetRedeemCodeStats(ctx context.Context, now time.Time) (service.RedeemCodeStats, error) {
	var stats service.RedeemCodeStats
	err := scanSingleRow(ctx, clientFromContext(ctx, r.client), redeemCodeStatsSQL, []any{now},
		&stats.TotalCodes, &stats.UnusedCodes, &stats.ActiveCodes, &stats.UsedCodes, &stats.ExpiredCodes, &stats.DisabledCodes,
		&stats.BalanceCodes, &stats.ConcurrencyCodes, &stats.SubscriptionCodes, &stats.InvitationCodes, &stats.TrialCodes,
		&stats.TotalValue, &stats.TotalValueDistributed)
	return stats, err
}
