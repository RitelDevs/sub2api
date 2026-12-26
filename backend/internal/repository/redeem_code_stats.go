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
const redeemCodeStatsSQL = `
SELECT COUNT(*),
       COUNT(*) FILTER (WHERE status = 'unused' AND (expires_at IS NULL OR expires_at > $1)),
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
FROM redeem_codes r
WHERE r.type IN ('balance', 'concurrency', 'subscription', 'invitation', 'trial')
  AND NOT EXISTS (SELECT 1 FROM payment_orders p WHERE p.recharge_code = r.code)`

func (r *redeemCodeRepository) GetRedeemCodeStats(ctx context.Context, now time.Time) (service.RedeemCodeStats, error) {
	var stats service.RedeemCodeStats
	err := scanSingleRow(ctx, clientFromContext(ctx, r.client), redeemCodeStatsSQL, []any{now},
		&stats.TotalCodes, &stats.ActiveCodes, &stats.UsedCodes, &stats.ExpiredCodes, &stats.DisabledCodes,
		&stats.BalanceCodes, &stats.ConcurrencyCodes, &stats.SubscriptionCodes, &stats.InvitationCodes, &stats.TrialCodes,
		&stats.TotalValue, &stats.TotalValueDistributed)
	return stats, err
}
