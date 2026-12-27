//go:build unit

package service

import (
	"context"
	"strconv"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

type rejectedCloseProvider struct {
	*paymentOrderLifecycleQueryProvider
}

func (p rejectedCloseProvider) CancelPayment(ctx context.Context, ref string) error {
	_ = p.paymentOrderLifecycleQueryProvider.CancelPayment(ctx, ref)
	return context.DeadlineExceeded
}

func TestCancelOrderRequiresConfirmedStatus(t *testing.T) {
	for _, tc := range []struct {
		name        string
		key         string
		admin       bool
		queryErr    error
		resp        *payment.QueryOrderResponse
		rejectClose bool
	}{
		{name: "query timeout", key: payment.TypeAlipay, queryErr: context.DeadlineExceeded},
		{name: "empty response", key: payment.TypeAlipay},
		{name: "unknown status", key: payment.TypeAlipay, resp: &payment.QueryOrderResponse{}},
		{name: "admin close timeout", key: payment.TypeAlipay, admin: true, resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPending}, rejectClose: true},
		{name: "invalid amount after retry", key: payment.TypeAlipay, resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPaid}},
		{name: "admin rejected amount", key: payment.TypeEasyPay, admin: true, resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPaid, Amount: 79}},
		{name: "rejected amount", key: payment.TypeAlipay, resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPaid, Amount: 79}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
			order, err := svc.entClient.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().SetPaymentType(tc.key).Save(ctx)
			require.NoError(t, err)
			svc.registry = payment.NewRegistry()
			svc.providersLoaded = true
			prov := &paymentOrderLifecycleQueryProvider{key: tc.key, queryErr: tc.queryErr, resp: tc.resp}
			if tc.rejectClose {
				svc.registry.Register(rejectedCloseProvider{prov})
			} else {
				svc.registry.Register(prov)
			}

			var outcome string
			if tc.admin {
				outcome, err = svc.AdminCancelOrder(ctx, order.ID)
			} else {
				outcome, err = svc.CancelOrder(ctx, order.ID, order.UserID)
			}
			current := svc.entClient.PaymentOrder.GetX(ctx, order.ID)
			t.Logf("outcome=%q err=%v status=%s paid=%t queries=%d closes=%d", outcome, err, current.Status, current.PaidAt != nil, prov.queryCalls, prov.cancelCalls)
			require.True(t, infraerrors.IsConflict(err))
			require.Equal(t, "PAYMENT_STATUS_UNKNOWN", infraerrors.Reason(err))
			require.Positive(t, prov.queryCalls)
			require.Equal(t, tc.rejectClose, prov.cancelCalls > 0)
			require.Empty(t, outcome)
			require.Equal(t, OrderStatusPending, current.Status)
			require.Nil(t, current.PaidAt)
			require.Zero(t, paymentCancellationAuditCount(t, svc, order.ID, "ORDER_CANCELLED"))
		})
	}
}

func newQufuCancellationOrder(t *testing.T, status string) (*PaymentService, *dbent.PaymentOrder, *paymentOrderLifecycleQueryProvider) {
	t.Helper()
	ctx := context.Background()
	svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
	instance, err := svc.entClient.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeQufu).SetName("synthetic").SetConfig("{}").
		SetSupportedTypes(payment.TypeAlipay).SetEnabled(true).Save(ctx)
	require.NoError(t, err)
	id := strconv.FormatInt(instance.ID, 10)
	snapshot := buildPaymentOrderProviderSnapshot(&payment.InstanceSelection{
		InstanceID: id, ProviderKey: payment.TypeQufu, Config: qufuServiceTestConfig(),
	}, CreateOrderRequest{PaymentType: payment.TypeAlipay})
	order, err = svc.entClient.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().
		SetProviderKey(payment.TypeQufu).SetProviderInstanceID(id).SetProviderSnapshot(snapshot).Save(ctx)
	require.NoError(t, err)
	metadata := map[string]string{
		"mch_id": "test-merchant", "order_no": order.OutTradeNo, "currency": "CNY",
		"channel_type": "10", "share_tag": "1", "share_fund_list": "",
	}
	prov := &paymentOrderLifecycleQueryProvider{key: payment.TypeQufu, resp: &payment.QueryOrderResponse{
		TradeNo: order.PaymentTradeNo, Amount: order.PayAmount, Status: status, Metadata: metadata,
	}}
	svc.loadBalancer = &captureLoadBalancer{}
	// The Qufu adapter supports queries and has no remote close operation.
	t.Cleanup(replacePaymentProviderFactoryForTest(t, struct{ payment.Provider }{prov}))
	return svc, order, prov
}

func TestCancelOrderQufuPendingIsLocalOnly(t *testing.T) {
	ctx := context.Background()
	svc, order, prov := newQufuCancellationOrder(t, payment.ProviderStatusPending)
	outcome, err := svc.CancelOrder(ctx, order.ID, order.UserID)
	require.NoError(t, err)
	require.Equal(t, checkPaidResultCancelled, outcome)
	require.Equal(t, 1, prov.queryCalls)
	require.Zero(t, prov.cancelCalls)
	require.Equal(t, OrderStatusCancelled, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
}

// A valid Qufu payment can only recover automatically while pending or
// recently expired. A failed PAID write must not turn it into a cancellation.
func TestCancelOrderQufuPaymentWriteFailureAllowsDelayedNotification(t *testing.T) {
	ctx := context.Background()
	svc, order, prov := newQufuCancellationOrder(t, payment.ProviderStatusPaid)
	failed := false
	svc.entClient.PaymentOrder.Use(func(next dbent.Mutator) dbent.Mutator {
		return dbent.MutateFunc(func(ctx context.Context, m dbent.Mutation) (dbent.Value, error) {
			if status, _ := m.(*dbent.PaymentOrderMutation).Status(); status == OrderStatusPaid && !failed {
				failed = true
				return nil, context.DeadlineExceeded
			}
			return next.Mutate(ctx, m)
		})
	})

	outcome, cancelErr := svc.CancelOrder(ctx, order.ID, order.UserID)
	require.True(t, failed)
	current := svc.entClient.PaymentOrder.GetX(ctx, order.ID)
	notification := &payment.PaymentNotification{OrderID: order.OutTradeNo, TradeNo: order.PaymentTradeNo,
		Amount: order.PayAmount, Status: payment.NotificationStatusSuccess, Metadata: prov.resp.Metadata}
	notifyErr := svc.HandlePaymentNotification(ctx, notification, payment.TypeQufu)
	t.Logf("outcome=%q err=%v status=%s callback=%v after=%s", outcome, cancelErr, current.Status, notifyErr, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
	require.Equal(t, "PAYMENT_STATUS_UNKNOWN", infraerrors.Reason(cancelErr))
	require.Empty(t, outcome)
	require.Equal(t, OrderStatusPending, current.Status)
	require.Nil(t, current.PaidAt)
	require.NoError(t, notifyErr)
	require.NoError(t, svc.HandlePaymentNotification(ctx, notification, payment.TypeQufu))
	require.Equal(t, OrderStatusCompleted, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
	require.Equal(t, order.Amount, svc.entClient.User.GetX(ctx, order.UserID).Balance)
	require.Equal(t, 1, paymentCancellationAuditCount(t, svc, order.ID, "ORDER_PAID"))
}

func TestAdminCancelOrderPaidSubscriptionRecoversOnceAfterFulfillmentFailure(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	ensurePaymentAuditOrderActionUniqueIndex(t, ctx, client)
	order := createPaymentFulfillmentSubscriptionOrder(t, ctx, client, OrderStatusPending, time.Now())
	order, err := client.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().Save(ctx)
	require.NoError(t, err)
	groups := &subscriptionGroupRepoStub{group: &Group{ID: 7, Status: "inactive", SubscriptionType: SubscriptionTypeSubscription}}
	subs := newSubscriptionUserSubRepoStub()
	svc := &PaymentService{entClient: client, registry: payment.NewRegistry(), providersLoaded: true,
		groupRepo: groups, subscriptionSvc: NewSubscriptionService(groups, subs, nil, nil, nil)}
	prov := &paymentOrderLifecycleQueryProvider{resp: &payment.QueryOrderResponse{
		Status: payment.ProviderStatusPaid, TradeNo: order.PaymentTradeNo, Amount: order.PayAmount,
	}}
	svc.registry.Register(prov)

	outcome, err := svc.AdminCancelOrder(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, checkPaidResultAlreadyPaid, outcome)
	current := client.PaymentOrder.GetX(ctx, order.ID)
	require.Equal(t, OrderStatusFailed, current.Status)
	require.NotNil(t, current.PaidAt)
	require.Zero(t, prov.cancelCalls)
	require.Zero(t, paymentCancellationAuditCount(t, svc, order.ID, "SUBSCRIPTION_ASSIGNED"))

	groups.group.Status = payment.EntityStatusActive
	n := &payment.PaymentNotification{OrderID: order.OutTradeNo, TradeNo: order.PaymentTradeNo, Amount: order.PayAmount, Status: payment.NotificationStatusSuccess}
	require.NoError(t, svc.HandlePaymentNotification(ctx, n, payment.TypeAlipay))
	sub, err := subs.GetByUserIDAndGroupID(ctx, order.UserID, *order.SubscriptionGroupID)
	require.NoError(t, err)
	expiry := sub.ExpiresAt
	require.NoError(t, svc.HandlePaymentNotification(ctx, n, payment.TypeAlipay))
	assertPaymentSubscriptionExpiry(t, subs, order, expiry)
	require.Equal(t, OrderStatusCompleted, client.PaymentOrder.GetX(ctx, order.ID).Status)
	require.Equal(t, 1, paymentCancellationAuditCount(t, svc, order.ID, "SUBSCRIPTION_ASSIGNED"))
}

func TestPaymentOrderLookupReloadsAfterRacingNotification(t *testing.T) {
	for _, route := range []string{"authenticated", "resume"} {
		t.Run(route, func(t *testing.T) {
			ctx := context.Background()
			svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
			order, err := svc.entClient.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().Save(ctx)
			require.NoError(t, err)
			svc.registry = payment.NewRegistry()
			svc.providersLoaded = true
			// The provider read started first, but its pending response arrived
			// after the success notification committed.
			prov := &gelvLatencyProvider{query: func(ctx context.Context, ref string) (*payment.QueryOrderResponse, error) {
				require.Equal(t, order.OutTradeNo, ref)
				require.NoError(t, svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{
					OrderID: order.OutTradeNo, TradeNo: order.PaymentTradeNo, Amount: order.PayAmount, Status: payment.NotificationStatusSuccess,
				}, payment.TypeAlipay))
				return &payment.QueryOrderResponse{Status: payment.ProviderStatusPending}, nil
			}}
			svc.registry.Register(prov)
			var got *dbent.PaymentOrder
			if route == "resume" {
				svc.resumeService = NewPaymentResumeService([]byte("0123456789abcdef0123456789abcdef"))
				token, err := svc.resumeService.CreateToken(ResumeTokenClaims{
					OrderID: order.ID, UserID: order.UserID, PaymentType: order.PaymentType, CanonicalReturnURL: "https://app.example.com/payment/result",
				})
				require.NoError(t, err)
				got, err = svc.GetPublicOrderByResumeToken(ctx, token)
				require.NoError(t, err)
			} else {
				got, err = svc.VerifyOrderByOutTradeNo(ctx, order.OutTradeNo, order.UserID)
				require.NoError(t, err)
			}
			current := svc.entClient.PaymentOrder.GetX(ctx, order.ID)
			t.Logf("outcome=%s stored=%s", got.Status, current.Status)
			require.Equal(t, OrderStatusCompleted, current.Status)
			require.Equal(t, current.Status, got.Status)
			require.Equal(t, current.PaidAt, got.PaidAt)
			require.Zero(t, prov.cancelCalls)
		})
	}
}

func TestCancelOrderConcurrentPaymentReviewTakesPrecedence(t *testing.T) {
	for _, status := range []string{OrderStatusCancelled, OrderStatusExpired, OrderStatusFailed} {
		t.Run(status, func(t *testing.T) {
			ctx := context.Background()
			svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
			pending := svc.entClient.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().SaveX(ctx)
			prov := &paymentOrderLifecycleQueryProvider{resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPending}}
			svc.registry = payment.NewRegistry()
			svc.registry.Register(prov)
			svc.providersLoaded = true
			target := OrderStatusCancelled
			hold := map[string]any{"coupon_review_required": true, "coupon_recovery_reason": "canonical_recovery_ineligible", "recharge_coupon_id": 1}
			if status == OrderStatusExpired {
				target = OrderStatusExpired
			}
			if status == OrderStatusFailed {
				hold = map[string]any{"payment_review_required": true}
			}
			// A different request has committed the receipt while this worker
			// still has its initial PENDING snapshot.
			svc.entClient.PaymentOrder.UpdateOneID(order.ID).SetStatus(status).SetPaidAt(time.Now()).SetProviderSnapshot(hold).ExecX(ctx)
			outcome, err := svc.cancelCore(ctx, pending, target, "test", "stale cancellation")
			require.NoError(t, err)
			require.Equal(t, checkPaidResultAlreadyPaid, outcome)
			require.Equal(t, status, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
			require.Zero(t, paymentCancellationAuditCount(t, svc, order.ID, "ORDER_CANCELLED"))
		})
	}
}

func TestCancelOrderSquarespaceReference(t *testing.T) {
	t.Setenv("SQUARESPACE_PAYMENTS_PAUSED", "false")
	for _, tc := range []struct {
		name, tradeNo   string
		missingInstance bool
		queries         int
	}{
		{name: "unbound"},
		{name: "missing historical instance", missingInstance: true},
		{name: "bound", tradeNo: "external-order", queries: 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
			quote := &RetailQuote{CheckoutReference: order.OutTradeNo, CreditedAmountUSD: order.Amount, PaymentClaimMode: "reference"}
			update := svc.entClient.PaymentOrder.UpdateOneID(order.ID).ClearPaidAt().SetPaymentType(payment.TypeSquarespace).
				SetProviderSnapshot(map[string]any{"retail_quote": retailQuoteSnapshot(quote)}).SetPaymentTradeNo(tc.tradeNo)
			if tc.missingInstance {
				update.SetProviderKey(payment.TypeSquarespace).SetProviderInstanceID("999999")
			}
			order = update.SaveX(ctx)
			require.Equal(t, "reference", PaymentOrderClaimMode(order))
			prov := &paymentOrderLifecycleQueryProvider{key: payment.TypeSquarespace, queryErr: context.DeadlineExceeded}
			svc.registry = payment.NewRegistry()
			svc.registry.Register(prov)
			svc.providersLoaded = true
			outcome, err := svc.CancelOrder(ctx, order.ID, order.UserID)
			require.Equal(t, tc.queries, prov.queryCalls)
			require.Equal(t, tc.tradeNo, prov.lastQueryTradeNo)
			if tc.missingInstance || tc.tradeNo != "" {
				require.Equal(t, "PAYMENT_STATUS_UNKNOWN", infraerrors.Reason(err))
				require.Empty(t, outcome)
				require.Equal(t, OrderStatusPending, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
				return
			}
			require.NoError(t, err)
			require.Equal(t, checkPaidResultCancelled, outcome)
		})
	}
}

func TestCancelOrderRequiresUsableReferenceAndRespectsReceipt(t *testing.T) {
	ctx := t.Context()
	svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
	order = order.Update().ClearPaidAt().SetPaymentType("").SetPaymentTradeNo("").SaveX(ctx)
	_, err := svc.AdminCancelOrder(ctx, order.ID)
	require.Equal(t, "PAYMENT_STATUS_UNKNOWN", infraerrors.Reason(err))
	order.Update().SetPaymentType(payment.TypeAlipay).SetPaidAt(time.Now()).ExecX(ctx)
	svc.registry = payment.NewRegistry()
	svc.providersLoaded = true
	prov := &paymentOrderLifecycleQueryProvider{key: payment.TypeAlipay, resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusPending}}
	svc.registry.Register(prov)
	msg, err := svc.CancelOrder(ctx, order.ID, order.UserID)
	require.NoError(t, err)
	require.Equal(t, checkPaidResultAlreadyPaid, msg)
	require.Zero(t, prov.queryCalls)
	require.Zero(t, prov.cancelCalls)
	require.Zero(t, paymentCancellationAuditCount(t, svc, order.ID, "ORDER_CANCELLED"))
}

func TestCancelOrderAlreadyClosedUpstreamSkipsRedundantClose(t *testing.T) {
	for _, key := range []string{payment.TypeStripe, payment.TypeAlipay, payment.TypeAirwallex, payment.TypeBEpusdt} {
		for _, admin := range []bool{false, true} {
			name := key + "/user"
			if admin {
				name = key + "/admin"
			}
			t.Run(name, func(t *testing.T) {
				ctx := t.Context()
				svc, order, _ := newPaymentCancellationFixture(t, OrderStatusPending)
				order = order.Update().ClearPaidAt().SetPaymentType(key).SaveX(ctx)
				svc.registry = payment.NewRegistry()
				svc.providersLoaded = true
				prov := &paymentOrderLifecycleQueryProvider{
					key:  key,
					resp: &payment.QueryOrderResponse{Status: payment.ProviderStatusFailed},
				}
				// Already-closed upstream orders reject a second close call; cancellation must still succeed.
				svc.registry.Register(rejectedCloseProvider{prov})
				var (
					outcome string
					err     error
				)
				if admin {
					outcome, err = svc.AdminCancelOrder(ctx, order.ID)
				} else {
					outcome, err = svc.CancelOrder(ctx, order.ID, order.UserID)
				}
				require.NoError(t, err)
				require.Equal(t, checkPaidResultCancelled, outcome)
				require.Equal(t, 1, prov.queryCalls)
				require.Zero(t, prov.cancelCalls)
				require.Equal(t, OrderStatusCancelled, svc.entClient.PaymentOrder.GetX(ctx, order.ID).Status)
			})
		}
	}
}
