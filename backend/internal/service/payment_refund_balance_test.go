//go:build unit

package service

import (
	"context"
	"testing"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func (m *mockUserRepo) ReturnHeldRefundBalance(ctx context.Context, userID int64, amount float64) error {
	return m.UpdateBalance(ctx, userID, amount)
}

func TestRefundBalanceUsesEntitlementTransaction(t *testing.T) {
	ctx := t.Context()
	client := newPaymentConfigServiceTestClient(t)
	tx, err := client.Tx(ctx)
	require.NoError(t, err)
	defer tx.Rollback()
	plan := &RefundPlan{Order: &dbent.PaymentOrder{UserID: 3}, BalanceToDeduct: 80}
	s := &PaymentService{userRepo: &mockUserRepo{
		deductAvailableBalanceFn: func(ctx context.Context, id int64, requested float64) (float64, error) {
			require.Same(t, tx, dbent.TxFromContext(ctx))
			require.Equal(t, int64(3), id)
			require.Equal(t, 80.0, requested)
			return 20, nil
		},
		updateBalanceFn: func(ctx context.Context, id int64, amount float64) error {
			require.Same(t, tx, dbent.TxFromContext(ctx))
			require.Equal(t, int64(3), id)
			require.Equal(t, 20.0, amount)
			return nil
		},
	}}
	held, err := s.holdRefundBalance(ctx, tx, plan)
	require.NoError(t, err)
	require.Equal(t, 20.0, held)
	require.NoError(t, s.releaseRefundBalance(ctx, tx, plan, held))
	plan.BalanceToDeduct = 0
	held, err = s.holdRefundBalance(ctx, tx, plan)
	require.NoError(t, err)
	require.Zero(t, held)
	plan.BalanceToDeduct = -1
	_, err = s.holdRefundBalance(ctx, tx, plan)
	require.Error(t, err)
}
