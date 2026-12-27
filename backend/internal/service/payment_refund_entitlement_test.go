//go:build unit

package service

import (
	"encoding/json"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

func TestRefundSubscriptionEntitlement(t *testing.T) {
	for _, scenario := range []string{"extension-and-suspension", "conflicting-replacement", "hold-transaction-rollback"} {
		t.Run(scenario, func(t *testing.T) {
			ctx := t.Context()
			client := newPaymentOrderLifecycleTestClient(t)
			order := createCompletedRefundableOrderForTest(t, ctx, client, scenario)
			group, err := client.Group.Create().SetName("group-" + scenario).Save(ctx)
			require.NoError(t, err)
			now := time.Now().UTC().Truncate(time.Microsecond)
			order, err = order.Update().SetCompletedAt(now).SetOrderType(payment.OrderTypeSubscription).SetSubscriptionGroupID(group.ID).SetSubscriptionDays(5).Save(ctx)
			require.NoError(t, err)
			expires := now.AddDate(0, 0, 20)
			if scenario == "conflicting-replacement" {
				expires = now.AddDate(0, 0, 3)
			}
			createSub := func(expiry time.Time) *dbent.UserSubscription {
				sub, err := client.UserSubscription.Create().SetUserID(order.UserID).SetGroupID(group.ID).SetStartsAt(now).SetExpiresAt(expiry).Save(ctx)
				require.NoError(t, err)
				return sub
			}
			sub := createSub(expires)
			p := &RefundPlan{OrderID: order.ID, Order: order, DeductionType: payment.DeductionTypeSubscription, SubscriptionID: sub.ID, SubDaysToDeduct: 5}
			svc := &PaymentService{entClient: client}
			tx, err := client.Tx(ctx)
			require.NoError(t, err)
			receipt, err := svc.holdRefundEntitlement(ctx, tx, p)
			require.NoError(t, err)
			require.Equal(t, sub.ID, receipt.Subscription.ID)
			require.Equal(t, 5, receipt.SubDaysDeducted)
			if scenario == "hold-transaction-rollback" {
				require.NoError(t, tx.Rollback())
				unchanged, err := client.UserSubscription.Get(ctx, sub.ID)
				require.NoError(t, err)
				require.True(t, unchanged.ExpiresAt.Equal(expires))
				return
			}
			require.NoError(t, tx.Commit())
			encoded, err := json.Marshal(receipt)
			require.NoError(t, err)
			var recovered refundEntitlementReceipt
			require.NoError(t, json.Unmarshal(encoded, &recovered))

			if scenario == "conflicting-replacement" {
				replacement := createSub(now.AddDate(0, 0, 30))
				tx, err = client.Tx(ctx)
				require.NoError(t, err)
				require.ErrorIs(t, svc.releaseRefundEntitlement(ctx, tx, p, recovered), ErrSubscriptionRestoreConflict)
				require.NoError(t, tx.Rollback())
				tombstone, err := client.UserSubscription.Get(mixins.SkipSoftDelete(ctx), sub.ID)
				require.NoError(t, err)
				require.NotNil(t, tombstone.DeletedAt)
				live, err := client.UserSubscription.Query().Only(ctx)
				require.NoError(t, err)
				require.Equal(t, replacement.ID, live.ID)
				require.True(t, live.ExpiresAt.Equal(replacement.ExpiresAt))
				return
			}

			held, err := client.UserSubscription.Get(ctx, sub.ID)
			require.NoError(t, err)
			require.True(t, held.ExpiresAt.Equal(expires.AddDate(0, 0, -5)))
			// Simulate a renewal, an admin suspension and metered usage while the refund was pending.
			err = held.Update().SetExpiresAt(held.ExpiresAt.AddDate(0, 0, 9)).SetStatus(SubscriptionStatusSuspended).SetDailyUsageUsd(3).Exec(ctx)
			require.NoError(t, err)
			tx, err = client.Tx(ctx)
			require.NoError(t, err)
			require.NoError(t, svc.releaseRefundEntitlement(ctx, tx, p, recovered))
			require.NoError(t, tx.Commit())
			restored, err := client.UserSubscription.Get(ctx, sub.ID)
			require.NoError(t, err)
			require.True(t, restored.ExpiresAt.Equal(expires.AddDate(0, 0, 9)))
			require.Equal(t, SubscriptionStatusSuspended, restored.Status)
			require.Equal(t, 3.0, restored.DailyUsageUsd)
		})
	}
}
