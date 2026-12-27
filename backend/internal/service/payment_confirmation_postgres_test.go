//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

func newPostgresRefundCycle(t *testing.T) *refundCycle {
	t.Helper()
	svc, _ := couponTestDB(t)
	f := newRefundCycleWithDB(t, svc.entClient, payment.TypeStripe, "CNY", 100, 70, 1, 40)
	f.provider.observe = func() {} // goroutines never call testing.T assertions
	return f
}

func TestRefundPostgresConcurrentSubmissionAndDenial(t *testing.T) {
	f := newPostgresRefundCycle(t)
	ctx := t.Context()
	f.provider.initial = payment.ProviderStatusPending
	start := make(chan struct{})
	done := make(chan error, 2)
	for range 2 {
		plan, early, err := f.svc.PrepareRefund(ctx, f.order.ID, 100, "synthetic", false, true)
		require.NoError(t, err)
		require.Nil(t, early)
		go func() { <-start; _, err := f.svc.ExecuteRefund(ctx, plan); done <- err }()
	}
	close(start)
	a, b := <-done, <-done
	require.NotEqual(t, a == nil, b == nil, "two approvals for one version: %v / %v", a, b)
	require.Len(t, f.provider.sent, 1)
	require.Equal(t, 10, f.availableDays(t))
	require.Equal(t, OrderStatusRefundPending, f.current(t).Status)
	for range 2 {
		go func() { _, err := f.svc.QueryAndFinalizeRefund(ctx, f.order.ID); done <- err }()
	}
	a, b = <-done, <-done
	require.True(t, a == nil || b == nil, "neither query finalized: %v / %v", a, b)
	require.Len(t, f.provider.sent, 1)
	require.Equal(t, OrderStatusRefundFailed, f.current(t).Status)
	require.Equal(t, 40, f.availableDays(t))
}

func TestRefundPostgresChangedTermAfterPreparation(t *testing.T) {
	f := newPostgresRefundCycle(t)
	ctx := t.Context()
	plan, early, err := f.svc.PrepareRefund(ctx, f.order.ID, 100, "synthetic", false, true)
	require.NoError(t, err)
	require.Nil(t, early)
	f.renew(t, 0, "restart")
	_, err = f.svc.ExecuteRefund(ctx, plan)
	require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
	require.Empty(t, f.provider.sent)
	require.Equal(t, 7, f.availableDays(t))
	require.Equal(t, OrderStatusCompleted, f.current(t).Status)
}

func TestCancelOrderPostgresConcurrentNotification(t *testing.T) {
	f := newPostgresRefundCycle(t)
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	svc := f.svc
	order := createPaymentFulfillmentSubscriptionOrder(t, ctx, svc.entClient, OrderStatusPending, f.base)
	order = order.Update().SetUserID(f.order.UserID).SetSubscriptionGroupID(*f.order.SubscriptionGroupID).SetSubscriptionRenewalMode("extend").SetSubscriptionDays(7).ClearPaidAt().SaveX(ctx)
	started, release := make(chan struct{}), make(chan struct{})
	svc.registry.Register(&gelvLatencyProvider{query: func(ctx context.Context, _ string) (*payment.QueryOrderResponse, error) {
		close(started)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-release:
		}
		return &payment.QueryOrderResponse{Status: payment.ProviderStatusPending}, nil
	}})
	type outcome struct {
		message string
		err     error
	}
	result := make(chan outcome, 1)
	go func() { v, e := svc.CancelOrder(ctx, order.ID, order.UserID); result <- outcome{v, e} }()
	select {
	case <-started:
	case out := <-result:
		t.Fatalf("did not query: %+v", out)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	for range 2 {
		require.NoError(t, svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{OrderID: order.OutTradeNo, TradeNo: order.PaymentTradeNo, Amount: order.PayAmount, Status: payment.NotificationStatusSuccess}, payment.TypeAlipay))
	}
	close(release)
	out := <-result
	require.NoError(t, out.err)
	require.Equal(t, checkPaidResultAlreadyPaid, out.message)
	require.Equal(t, 47, f.availableDays(t))
	require.Equal(t, 1, paymentCancellationAuditCount(t, svc, order.ID, "SUBSCRIPTION_ASSIGNED"))
	require.Zero(t, paymentCancellationAuditCount(t, svc, order.ID, "ORDER_CANCELLED"))
}

func TestPaymentRestartPostgresConcurrentExtension(t *testing.T) {
	f := newPostgresRefundCycle(t)
	ctx := t.Context()
	svc := f.svc
	order := createPaymentFulfillmentSubscriptionOrder(t, ctx, svc.entClient, OrderStatusPaid, f.base)
	order = order.Update().SetUserID(f.order.UserID).SetSubscriptionGroupID(*f.order.SubscriptionGroupID).SetSubscriptionRenewalMode("restart").SetSubscriptionDays(7).SaveX(ctx)
	// The second order extends the same row after checkout. Its assignment
	// persists even if the worker crashes before marking the order completed.
	f.renew(t, 0, "extend")
	latest := svc.entClient.PaymentOrder.Query().Order(dbent.Desc(paymentorder.FieldID)).FirstX(ctx)
	latest.Update().ClearCompletedAt().SetStatus(OrderStatusFailed).ExecX(ctx)
	require.NoError(t, svc.ExecuteSubscriptionFulfillment(ctx, order.ID))
	held := svc.entClient.PaymentOrder.GetX(ctx, order.ID)
	require.True(t, PaymentRestartNeedsReview(held))
	require.Equal(t, OrderStatusFailed, held.Status)
	require.Error(t, svc.RetryFulfillmentWithApproval(ctx, order.ID, true))
	_, err := svc.acquirePaymentFulfillmentLease(ctx, order)
	require.Error(t, err)
	require.Equal(t, 47, f.availableDays(t))
	require.Equal(t, 5.0, f.row(t).DailyUsageUsd)
	require.Equal(t, 1, paymentCancellationAuditCount(t, svc, order.ID, "SUBSCRIPTION_RESTART_REVIEW"))
}
