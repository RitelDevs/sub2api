//go:build unit

package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

func TestRefundSubscriptionMissingCompletion(t *testing.T) {
	f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 1, 40)
	f.order.Update().ClearCompletedAt().ExecX(t.Context())
	_, err := f.refund(t, 100, true)
	require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
	require.Empty(t, f.provider.sent)
	require.Equal(t, 40, f.availableDays(t))
	require.Equal(t, OrderStatusCompleted, f.current(t).Status)
}

func TestRefundBalanceAmountAndSecondSubmission(t *testing.T) {
	f := newRefundCycle(t, payment.TypeStripe, "CNY", 10, 70, 1, 40)
	f.order.Update().SetOrderType(payment.OrderTypeBalance).ClearSubscriptionGroupID().ClearSubscriptionDays().ExecX(t.Context())
	for _, amount := range []float64{-1, 0, 9.999, 10.01} {
		_, err := f.svc.ProcessAdminRefund(t.Context(), f.order.ID, amount, "synthetic", false, false)
		require.Error(t, err)
		require.Empty(t, f.provider.sent)
	}
	result, err := f.refund(t, 9.99, false)
	require.NoError(t, err)
	require.True(t, result.Success)
	require.Len(t, f.provider.sent, 1)
	require.Equal(t, "69.93", f.provider.sent[0].Amount)
	require.Equal(t, OrderStatusPartiallyRefunded, f.current(t).Status)
	_, err = f.refund(t, 0.01, false)
	require.Error(t, err)
	require.Len(t, f.provider.sent, 1)
}

func TestAdminRefundPartialSubscriptionDeductionNeedsReview(t *testing.T) {
	f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 1, 40)
	for _, force := range []bool{true, false} {
		_, err := f.svc.ProcessAdminRefund(t.Context(), f.order.ID, 10, "synthetic", force, true)
		require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
		require.Empty(t, f.provider.sent)
		require.Equal(t, 40, f.availableDays(t))
		require.Equal(t, OrderStatusCompleted, f.current(t).Status)
	}
	result, err := f.svc.ProcessAdminRefund(t.Context(), f.order.ID, 10, "synthetic", false, false)
	require.NoError(t, err)
	require.True(t, result.Success)
	require.Len(t, f.provider.sent, 1)
	require.Equal(t, "7.00", f.provider.sent[0].Amount)
	require.Equal(t, 40, f.availableDays(t))
}
