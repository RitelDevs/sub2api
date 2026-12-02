//go:build unit

package service

import (
	"context"
	"errors"
	"testing"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

func TestLotteryRefundAccountingFailurePreservesPendingState(t *testing.T) {
	ctx := t.Context()
	f := newRestartRefundFixture(t)
	svc := f.service()
	svc.lottery = &LotteryService{client: f.wallet.client}
	// Prepare the plan before the accounting read is faulted.
	plan := f.plan(t)
	f.wallet.client.User.Intercept(dbent.InterceptFunc(func(next dbent.Querier) dbent.Querier {
		return dbent.QuerierFunc(func(ctx context.Context, q dbent.Query) (dbent.Value, error) {
			if f.wallet.debits.Load() > 0 {
				return nil, errors.New("injected lottery accounting failure")
			}
			return next.Query(ctx, q)
		})
	}))
	calls := 0
	prov := &restartRefundProvider{refund: func(payment.RefundRequest) (*payment.RefundResponse, error) {
		calls++
		return &payment.RefundResponse{Status: payment.ProviderStatusSuccess, RefundID: "local-qa-refund"}, nil
	}}
	t.Cleanup(replacePaymentProviderFactoryForTest(t, prov))
	_, err := svc.ExecuteRefund(ctx, plan)
	require.Error(t, err)
	reloaded := f.wallet.client.PaymentOrder.GetX(ctx, f.order.ID)
	require.Equal(t, OrderStatusRefundPending, reloaded.Status)
	attempt, err := loadRefundAttempt(ctx, f.wallet.client, reloaded)
	require.NoError(t, err)
	require.Equal(t, refundAccepted, attempt.Phase)
	require.Equal(t, plan.RefundAmount, attempt.Receipt.BalanceDeducted)
	require.Equal(t, "local-qa-refund", attempt.RefundID)
	// A second local accounting attempt preserves the receipt even when it
	// fails again. Neither a new refund nor a provider lookup is needed.
	_, err = svc.QueryAndFinalizeRefund(ctx, f.order.ID)
	require.Error(t, err)
	require.Equal(t, 1, calls)
}
