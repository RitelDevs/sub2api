//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

// The shared assignment stub supplies Create and Update. Persist the two
// field-level writes made by an extension as well.
type lateSubscriptionRepo struct {
	*subscriptionUserSubRepoStub
}

func (r lateSubscriptionRepo) ExtendExpiry(_ context.Context, id int64, expiry time.Time) error {
	r.byID[id].ExpiresAt = expiry
	return nil
}

func (r lateSubscriptionRepo) UpdateNotes(_ context.Context, id int64, notes string) error {
	r.byID[id].Notes = notes
	return nil
}

func TestLateFirstPurchaseAfterLongerSubscription(t *testing.T) {
	for _, mode := range []string{"restart", "extend", ""} {
		name := mode
		if name == "" {
			name = "legacy"
		}
		t.Run(name, func(t *testing.T) {
			ctx := context.Background()
			client := newPaymentConfigServiceTestClient(t)
			ensurePaymentAuditOrderActionUniqueIndex(t, ctx, client)
			now := time.Now().UTC().Truncate(time.Second)
			first := createPaymentFulfillmentSubscriptionOrder(t, ctx, client, OrderStatusCancelled, now)
			first = client.PaymentOrder.UpdateOneID(first.ID).ClearPaidAt().
				SetSubscriptionDays(7).SetSubscriptionRenewalMode(mode).SetPaymentTradeNo("first").SaveX(ctx)
			second := createPaymentFulfillmentSubscriptionOrder(t, ctx, client, OrderStatusPending, now)
			second = client.PaymentOrder.UpdateOneID(second.ID).ClearPaidAt().
				SetUserID(first.UserID).SetUserEmail(first.UserEmail).SetPlanID(101).
				SetSubscriptionDays(30).SetSubscriptionRenewalMode("extend").SetPaymentTradeNo("second").SaveX(ctx)
			groups := &subscriptionGroupRepoStub{group: &Group{ID: 7, Status: payment.EntityStatusActive, SubscriptionType: SubscriptionTypeSubscription}}
			subs := lateSubscriptionRepo{newSubscriptionUserSubRepoStub()}
			svc := &PaymentService{entClient: client, registry: payment.NewRegistry(), providersLoaded: true,
				groupRepo: groups, subscriptionSvc: NewSubscriptionService(groups, subs, nil, nil, nil)}
			svc.subscriptionSvc.now = func() time.Time { return now }
			notify := func(orderNo, trade string) {
				t.Helper()
				require.NoError(t, svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{
					OrderID: orderNo, TradeNo: trade, Amount: 80, Status: payment.NotificationStatusSuccess,
				}, payment.TypeAlipay))
			}
			notify(second.OutTradeNo, second.PaymentTradeNo)
			before, err := subs.GetByUserIDAndGroupID(ctx, first.UserID, *first.SubscriptionGroupID)
			require.NoError(t, err)
			require.WithinDuration(t, now.AddDate(0, 0, 30), before.ExpiresAt, 10*time.Second)
			before.DailyUsageUSD = 5
			require.NoError(t, subs.Update(ctx, before))

			notify(first.OutTradeNo, first.PaymentTradeNo)
			notify(first.OutTradeNo, first.PaymentTradeNo)
			after, err := subs.GetByID(ctx, before.ID)
			require.NoError(t, err)
			t.Logf("mode=%s days=%.1f->%.1f usage=%.1f->%.1f", mode, before.ExpiresAt.Sub(now).Hours()/24, after.ExpiresAt.Sub(now).Hours()/24, before.DailyUsageUSD, after.DailyUsageUSD)
			if mode != "extend" {
				// Legacy clients sent restart even when no renewal choice was visible.
				require.Equal(t, before.ExpiresAt, after.ExpiresAt)
				require.Equal(t, before.DailyUsageUSD, after.DailyUsageUSD)
				held := client.PaymentOrder.GetX(ctx, first.ID)
				require.NotNil(t, held.PaidAt)
				require.Equal(t, OrderStatusFailed, held.Status)
				require.Equal(t, true, held.ProviderSnapshot["payment_review_required"])
				require.True(t, PaymentRestartNeedsReview(held))
				require.Error(t, svc.RetryFulfillmentWithApproval(ctx, first.ID, false))
				require.Error(t, svc.RetryFulfillmentWithApproval(ctx, first.ID, true))
				require.Equal(t, held.ProviderSnapshot, client.PaymentOrder.GetX(ctx, first.ID).ProviderSnapshot)
				require.Equal(t, 0, paymentCancellationAuditCount(t, svc, first.ID, "SUBSCRIPTION_ASSIGNED"))
				require.Equal(t, 1, paymentCancellationAuditCount(t, svc, first.ID, "SUBSCRIPTION_RESTART_REVIEW"))
				require.Equal(t, 1, paymentCancellationAuditCount(t, svc, second.ID, "SUBSCRIPTION_ASSIGNED"))
				return
			}
			require.Equal(t, before.ExpiresAt.AddDate(0, 0, 7), after.ExpiresAt)
			require.Equal(t, before.DailyUsageUSD, after.DailyUsageUSD)
			for _, id := range []int64{first.ID, second.ID} {
				require.Equal(t, OrderStatusCompleted, client.PaymentOrder.GetX(ctx, id).Status)
				require.Equal(t, 1, paymentCancellationAuditCount(t, svc, id, "SUBSCRIPTION_ASSIGNED"))
			}
		})
	}
}

func TestHeldRestartOrderAllowsZeroDeductionAdminRefund(t *testing.T) {
	f := newRefundCycle(t, payment.TypeStripe, "CNY", 30, 210, 2, 28)
	ctx := t.Context()
	late := createCompletedRefundableOrderForTest(t, ctx, f.svc.entClient, "late-restart-refund")
	late = late.Update().
		SetUserID(f.order.UserID).
		SetOrderType(payment.OrderTypeSubscription).
		SetSubscriptionGroupID(*f.order.SubscriptionGroupID).
		SetSubscriptionDays(7).
		SetSubscriptionRenewalMode("restart").
		SetPaymentType(payment.TypeStripe).
		SetProviderKey(payment.TypeStripe).
		SetProviderInstanceID(*f.order.ProviderInstanceID).
		SetAmount(10).
		SetPayAmount(70).
		SetStatus(OrderStatusPending).
		ClearPaidAt().
		ClearCompletedAt().
		SetProviderSnapshot(map[string]any{
			"provider_key":         payment.TypeStripe,
			"provider_instance_id": *f.order.ProviderInstanceID,
			"currency":             "CNY",
		}).SaveX(ctx)
	// Active 30-day subscription started after the pending 7-day restart order was created.
	f.svc.entClient.UserSubscription.UpdateOneID(f.subID).SetStartsAt(late.CreatedAt.Add(time.Minute)).ExecX(ctx)

	require.NoError(t, f.svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{
		OrderID: late.OutTradeNo, TradeNo: "pi_late_restart", Amount: 70, Status: payment.NotificationStatusSuccess,
	}, payment.TypeStripe))

	held := f.svc.entClient.PaymentOrder.GetX(ctx, late.ID)
	require.Equal(t, OrderStatusFailed, held.Status)
	require.True(t, IsRefundableRestartHold(held))
	expiryBefore := f.row(t).ExpiresAt

	// Even when deduct=true is passed by the caller, refunding an unfulfilled restart hold must not touch active days.
	res, err := f.svc.ProcessAdminRefund(ctx, held.ID, 10, "duplicate late restart", false, true)
	require.NoError(t, err)
	require.True(t, res.Success)
	require.Zero(t, res.SubDaysDeducted)
	require.Len(t, f.provider.sent, 1)
	require.Equal(t, "70.00", f.provider.sent[0].Amount)
	require.Equal(t, OrderStatusRefunded, f.svc.entClient.PaymentOrder.GetX(ctx, held.ID).Status)
	require.Equal(t, expiryBefore, f.row(t).ExpiresAt)
	require.InDelta(t, 5.0, f.row(t).DailyUsageUsd, 1e-9)
}

func TestLateRestartAfterSubscriptionRedeemCodeIsHeld(t *testing.T) {
	f := newRefundCycle(t, payment.TypeAlipay, "CNY", 30, 210, 5, 25)
	ctx := t.Context()
	late := createPaymentFulfillmentSubscriptionOrder(t, ctx, f.svc.entClient, OrderStatusPending, f.base)
	late = late.Update().
		SetUserID(f.order.UserID).
		SetUserEmail(f.order.UserEmail).
		SetSubscriptionGroupID(*f.order.SubscriptionGroupID).
		SetSubscriptionDays(7).
		SetSubscriptionRenewalMode("restart").
		ClearPaidAt().
		SaveX(ctx)
	f.svc.entClient.UserSubscription.UpdateOneID(f.subID).SetStartsAt(late.CreatedAt.Add(-24 * time.Hour)).ExecX(ctx)
	redeemTime := late.CreatedAt.Add(10 * time.Minute)

	// User extends the same active subscription term via a redeem code after creating the pending restart order.
	f.svc.entClient.RedeemCode.Create().
		SetCode("SUB-EXT-30D").
		SetType(RedeemTypeSubscription).
		SetStatus(StatusUsed).
		SetGroupID(*f.order.SubscriptionGroupID).
		SetValidityDays(30).
		SetUsedBy(f.order.UserID).
		SetUsedAt(redeemTime).
		SaveX(ctx)
	extendedExpiry := f.row(t).ExpiresAt.AddDate(0, 0, 30)
	f.svc.entClient.UserSubscription.UpdateOneID(f.subID).SetExpiresAt(extendedExpiry).ExecX(ctx)

	require.NoError(t, f.svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{
		OrderID: late.OutTradeNo, TradeNo: "ali_late_after_redeem", Amount: 80, Status: payment.NotificationStatusSuccess,
	}, payment.TypeAlipay))

	held := f.svc.entClient.PaymentOrder.GetX(ctx, late.ID)
	require.Equal(t, OrderStatusFailed, held.Status)
	require.True(t, PaymentRestartNeedsReview(held))
	require.Equal(t, extendedExpiry, f.row(t).ExpiresAt)
	require.InDelta(t, 5.0, f.row(t).DailyUsageUsd, 1e-9)
}
