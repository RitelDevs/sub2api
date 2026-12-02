//go:build unit

package service

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"sync/atomic"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/hook"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

// Use the same SQLite transaction as the order and receipt. A balance read
// outside the service observes only committed debits and compensation.
type restartRefundWallet struct {
	UserRepository
	client  *dbent.Client
	debits  atomic.Int32
	credits atomic.Int32
}

func (w *restartRefundWallet) GetByID(ctx context.Context, id int64) (*User, error) {
	u, err := w.client.User.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	return &User{ID: u.ID, Balance: u.Balance}, nil
}

func (w *restartRefundWallet) DeductAvailableBalance(ctx context.Context, id int64, amount float64) (float64, error) {
	tx := dbent.TxFromContext(ctx)
	if tx == nil {
		return 0, errors.New("refund debit must share the receipt transaction")
	}
	u, err := tx.User.Get(ctx, id)
	if err != nil {
		return 0, err
	}
	debit := math.Min(amount, math.Max(0, u.Balance))
	if err := tx.User.UpdateOneID(id).AddBalance(-debit).Exec(ctx); err != nil {
		return 0, err
	}
	w.debits.Add(1)
	return debit, nil
}

func (w *restartRefundWallet) ReturnHeldRefundBalance(ctx context.Context, id int64, amount float64) error {
	tx := dbent.TxFromContext(ctx)
	if tx == nil {
		return errors.New("refund credit must share the receipt transaction")
	}
	if err := tx.User.UpdateOneID(id).AddBalance(amount).Exec(ctx); err != nil {
		return err
	}
	w.credits.Add(1)
	return nil
}

func TestRefundHoldReceiptFailureRollsBackDebit(t *testing.T) {
	ctx := context.Background()
	f := newRestartRefundFixture(t)
	t.Cleanup(replacePaymentProviderFactoryForTest(t, refundProviderTestDouble{}))
	svc := f.service()
	attempt, err := svc.beginRefundAttempt(ctx, f.plan(t))
	require.NoError(t, err)
	lostReceipt := errors.New("simulated storage failure saving refund hold")
	f.wallet.client.PaymentAuditLog.Use(func(next dbent.Mutator) dbent.Mutator {
		return hook.PaymentAuditLogFunc(func(ctx context.Context, m *dbent.PaymentAuditLogMutation) (dbent.Value, error) {
			raw, _ := m.Detail()
			var state struct{ Phase string }
			if json.Unmarshal([]byte(raw), &state) == nil && state.Phase == refundHeld {
				return nil, lostReceipt
			}
			return next.Mutate(ctx, m)
		})
	})
	require.ErrorIs(t, svc.holdRefundAttempt(ctx, attempt), lostReceipt)
	// The repository was called once, but its debit rolled back with the failed receipt.
	f.assertState(t, 150, 1, 0, OrderStatusRefunding)
	stored, err := loadRefundAttempt(ctx, f.wallet.client, f.order)
	require.NoError(t, err)
	require.NotNil(t, stored)
	require.Equal(t, refundPrepared, stored.Phase)
	require.Zero(t, stored.Receipt.BalanceDeducted)
}

type restartRefundProvider struct {
	refundProviderTestDouble
	refund func(payment.RefundRequest) (*payment.RefundResponse, error)
	query  func(payment.RefundQueryRequest) (*payment.RefundResponse, error)
}

func (p *restartRefundProvider) Refund(_ context.Context, req payment.RefundRequest) (*payment.RefundResponse, error) {
	return p.refund(req)
}

func (p *restartRefundProvider) QueryRefund(_ context.Context, req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
	return p.query(req)
}

type restartRefundFixture struct {
	order  *dbent.PaymentOrder
	wallet *restartRefundWallet
}

func newRestartRefundFixture(t *testing.T) restartRefundFixture {
	t.Helper()
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	order := createCompletedRefundableOrderForTest(t, ctx, client, "restart")
	order, err := client.PaymentOrder.UpdateOneID(order.ID).SetPayAmount(80).Save(ctx)
	require.NoError(t, err)
	require.NoError(t, client.User.UpdateOneID(order.UserID).SetBalance(150).Exec(ctx))
	return restartRefundFixture{order: order, wallet: &restartRefundWallet{client: client}}
}

func (f restartRefundFixture) service() *PaymentService {
	return &PaymentService{entClient: f.wallet.client, loadBalancer: &captureLoadBalancer{}, userRepo: f.wallet}
}

func (f restartRefundFixture) plan(t *testing.T) *RefundPlan {
	t.Helper()
	plan, early, err := f.service().PrepareRefund(context.Background(), f.order.ID, 37.5, "requested", false, true)
	require.NoError(t, err)
	require.Nil(t, early)
	return plan
}

func (f restartRefundFixture) assertState(t *testing.T, balance float64, debits, credits int32, statuses ...string) {
	t.Helper()
	ctx := context.Background()
	order, err := f.wallet.client.PaymentOrder.Get(ctx, f.order.ID)
	require.NoError(t, err)
	require.Contains(t, statuses, order.Status)
	u, err := f.wallet.client.User.Get(ctx, f.order.UserID)
	require.NoError(t, err)
	require.Equal(t, balance, u.Balance)
	require.Equal(t, debits, f.wallet.debits.Load())
	require.Equal(t, credits, f.wallet.credits.Load())
}

func TestRefundRestartAtCommittedBoundaries(t *testing.T) {
	for _, cut := range []string{"order-claimed", "deduction-held", "provider-accepted"} {
		t.Run(cut, func(t *testing.T) {
			ctx := context.Background()
			f := newRestartRefundFixture(t)
			var refunds []payment.RefundRequest
			var queries []payment.RefundQueryRequest
			prov := &restartRefundProvider{
				refund: func(req payment.RefundRequest) (*payment.RefundResponse, error) {
					refunds = append(refunds, req)
					if cut == "provider-accepted" {
						panic("stopped after acceptance")
					}
					return &payment.RefundResponse{Status: payment.ProviderStatusSuccess}, nil
				},
				query: func(req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
					queries = append(queries, req)
					return &payment.RefundResponse{Status: payment.ProviderStatusSuccess}, nil
				},
			}
			t.Cleanup(replacePaymentProviderFactoryForTest(t, prov))
			svc, plan := f.service(), f.plan(t)
			if cut == "provider-accepted" {
				require.PanicsWithValue(t, "stopped after acceptance", func() { _, _ = svc.ExecuteRefund(ctx, plan) })
				f.assertState(t, 112.5, 1, 0, OrderStatusRefunding)
			} else {
				attempt, err := svc.beginRefundAttempt(ctx, plan)
				require.NoError(t, err)
				if cut == "deduction-held" {
					require.NoError(t, svc.holdRefundAttempt(ctx, attempt))
					f.assertState(t, 112.5, 1, 0, OrderStatusRefunding)
				} else {
					f.assertState(t, 150, 0, 0, OrderStatusRefunding)
				}
				require.Empty(t, refunds)
			}
			// Restart with only the persisted order ID. Never give recovery the old plan.
			result, err := f.service().QueryAndFinalizeRefund(ctx, f.order.ID)
			require.NoError(t, err)
			require.True(t, result.Success)
			_, _ = f.service().QueryAndFinalizeRefund(ctx, f.order.ID)
			f.assertState(t, 112.5, 1, 0, OrderStatusPartiallyRefunded)
			require.Len(t, refunds, 1)
			require.NotEmpty(t, refunds[0].AttemptID)
			require.Equal(t, f.order.OutTradeNo, refunds[0].OrderID)
			require.Equal(t, f.order.PaymentTradeNo, refunds[0].TradeNo)
			require.Equal(t, "30.00", refunds[0].Amount)
			require.Equal(t, 1, countRefundAuditsForTest(t, ctx, f.wallet.client, f.order.ID, "REFUND_SUCCESS"))
			if cut == "provider-accepted" {
				require.Len(t, queries, 1)
				require.Equal(t, refunds[0].AttemptID, queries[0].AttemptID)
				require.Equal(t, refunds[0].OrderID, queries[0].OrderID)
				require.Equal(t, refunds[0].TradeNo, queries[0].TradeNo)
				require.Equal(t, refunds[0].Amount, queries[0].Amount)
			} else {
				require.Empty(t, queries)
			}
		})
	}
}

func TestRefundRecoveryConcurrentWithDelayedReceipt(t *testing.T) {
	ctx := context.Background()
	f := newRestartRefundFixture(t)
	accepted := make(chan payment.RefundRequest, 2)
	resume := make(chan struct{})
	done := make(chan struct{})
	var queried payment.RefundQueryRequest
	var refunds atomic.Int32
	prov := &restartRefundProvider{
		refund: func(req payment.RefundRequest) (*payment.RefundResponse, error) {
			if refunds.Add(1) != 1 {
				return nil, errors.New("duplicate refund submission")
			}
			accepted <- req
			select {
			case <-resume:
				return &payment.RefundResponse{Status: payment.ProviderStatusPending}, nil
			case <-time.After(10 * time.Second):
				return nil, errors.New("recovery did not release the sender")
			}
		},
		query: func(req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
			queried = req
			return &payment.RefundResponse{Status: payment.ProviderStatusFailed}, nil
		},
	}
	t.Cleanup(replacePaymentProviderFactoryForTest(t, prov))
	plan := f.plan(t)
	go func() {
		defer close(done)
		_, _ = f.service().ExecuteRefund(ctx, plan)
	}()
	defer func() { close(resume); <-done }()
	var original payment.RefundRequest
	select {
	case original = <-accepted:
	case <-done:
		t.Fatal("refund returned before provider accepted the request")
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for the initial refund")
	}
	result, err := f.service().QueryAndFinalizeRefund(ctx, f.order.ID)
	require.NoError(t, err)
	require.False(t, result.Success)
	require.NotEmpty(t, original.AttemptID)
	require.Equal(t, original.AttemptID, queried.AttemptID)
	_, _ = f.service().QueryAndFinalizeRefund(ctx, f.order.ID)
	f.assertState(t, 150, 1, 1, OrderStatusRefundFailed)
	require.EqualValues(t, 1, refunds.Load())
	// Check the final state again *after* the sending process receives the stale reply.
	t.Cleanup(func() {
		f.assertState(t, 150, 1, 1, OrderStatusRefundFailed)
		require.Equal(t, 1, countRefundAuditsForTest(t, ctx, f.wallet.client, f.order.ID, "REFUND_FAILED"))
	})
}

func TestRefundRecoveryUncertainOrLegacyDoesNotDispatch(t *testing.T) {
	for _, kind := range []string{"unavailable-query", "unsupported-query", "legacy-refunding"} {
		t.Run(kind, func(t *testing.T) {
			ctx := context.Background()
			f := newRestartRefundFixture(t)
			var refunds, queries int
			prov := &restartRefundProvider{
				refund: func(payment.RefundRequest) (*payment.RefundResponse, error) {
					refunds++
					return nil, context.DeadlineExceeded
				},
				query: func(payment.RefundQueryRequest) (*payment.RefundResponse, error) {
					queries++
					return nil, errors.New("refund outcome unavailable")
				},
			}
			t.Cleanup(replacePaymentProviderFactoryForTest(t, prov))
			if kind == "legacy-refunding" {
				require.NoError(t, f.wallet.client.PaymentOrder.UpdateOneID(f.order.ID).SetStatus(OrderStatusRefunding).Exec(ctx))
			} else {
				_, _ = f.service().ExecuteRefund(ctx, f.plan(t))
				if kind == "unsupported-query" {
					// Expose only the base provider interface to simulate missing query support.
					t.Cleanup(replacePaymentProviderFactoryForTest(t, struct{ payment.Provider }{prov}))
				}
			}
			for i := 0; i < 2; i++ {
				result, err := f.service().QueryAndFinalizeRefund(ctx, f.order.ID)
				require.True(t, err != nil || (result != nil && !result.Success && result.Warning != ""))
			}
			if kind == "legacy-refunding" {
				f.assertState(t, 150, 0, 0, OrderStatusRefunding)
				require.Zero(t, refunds)
			} else {
				f.assertState(t, 112.5, 1, 0, OrderStatusRefunding, OrderStatusRefundPending)
				require.Equal(t, 1, refunds)
			}
			if kind == "unavailable-query" {
				require.Positive(t, queries)
			} else {
				require.Zero(t, queries)
			}
		})
	}
}
