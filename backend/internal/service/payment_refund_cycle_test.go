//go:build unit

package service

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

// Use the same Ent transaction for a paid renewal and its assignment audit.
// SQLite is serial. PostgreSQL exercises the row lock used in production.
type cycleSubscriptions struct{ refundSubscriptionLookup }

func (r cycleSubscriptions) store(ctx context.Context) *dbent.Client {
	if tx := dbent.TxFromContext(ctx); tx != nil {
		return tx.Client()
	}
	return r.client
}

func cycleSubscription(row *dbent.UserSubscription, err error) (*UserSubscription, error) {
	if err != nil {
		return nil, err
	}
	return &UserSubscription{
		ID: row.ID, UserID: row.UserID, GroupID: row.GroupID, StartsAt: row.StartsAt,
		ExpiresAt: row.ExpiresAt, Status: row.Status, Notes: psStringValue(row.Notes),
		DailyUsageUSD: row.DailyUsageUsd, WeeklyUsageUSD: row.WeeklyUsageUsd, MonthlyUsageUSD: row.MonthlyUsageUsd,
		DailyWindowStart: row.DailyWindowStart, WeeklyWindowStart: row.WeeklyWindowStart, MonthlyWindowStart: row.MonthlyWindowStart,
	}, nil
}

func (r cycleSubscriptions) GetByID(ctx context.Context, id int64) (*UserSubscription, error) {
	return cycleSubscription(r.store(ctx).UserSubscription.Get(ctx, id))
}

func (r cycleSubscriptions) GetByIDForUpdate(ctx context.Context, id int64) (*UserSubscription, error) {
	if paymentAuditDialect(r.client) == dialect.Postgres {
		return cycleSubscription(r.store(ctx).UserSubscription.Query().Where(usersubscription.IDEQ(id)).ForUpdate().Only(ctx))
	}
	return r.GetByID(ctx, id)
}

func (r cycleSubscriptions) GetByUserIDAndGroupID(ctx context.Context, uid, gid int64) (*UserSubscription, error) {
	return cycleSubscription(r.store(ctx).UserSubscription.Query().Where(usersubscription.UserIDEQ(uid), usersubscription.GroupIDEQ(gid)).Only(ctx))
}

func (r cycleSubscriptions) Update(ctx context.Context, sub *UserSubscription) error {
	return r.store(ctx).UserSubscription.UpdateOneID(sub.ID).SetStartsAt(sub.StartsAt).
		SetExpiresAt(sub.ExpiresAt).SetStatus(sub.Status).SetNotes(sub.Notes).
		SetNillableDailyWindowStart(sub.DailyWindowStart).SetNillableWeeklyWindowStart(sub.WeeklyWindowStart).
		SetNillableMonthlyWindowStart(sub.MonthlyWindowStart).SetDailyUsageUsd(sub.DailyUsageUSD).
		SetWeeklyUsageUsd(sub.WeeklyUsageUSD).SetMonthlyUsageUsd(sub.MonthlyUsageUSD).Exec(ctx)
}

func (r cycleSubscriptions) ExtendExpiry(ctx context.Context, id int64, end time.Time) error {
	return r.store(ctx).UserSubscription.UpdateOneID(id).SetExpiresAt(end).Exec(ctx)
}

func (r cycleSubscriptions) UpdateNotes(ctx context.Context, id int64, notes string) error {
	return r.store(ctx).UserSubscription.UpdateOneID(id).SetNotes(notes).Exec(ctx)
}

type cycleProvider struct {
	refundProviderTestDouble
	mu                            sync.Mutex
	key, currency, initial, final string
	sent                          []payment.RefundRequest
	queried                       []payment.RefundQueryRequest
	observe                       func()
}

func (p *cycleProvider) ProviderKey() string { return p.key }
func (p *cycleProvider) MerchantIdentityMetadata() map[string]string {
	return map[string]string{"currency": p.currency}
}

func (p *cycleProvider) Refund(_ context.Context, req payment.RefundRequest) (*payment.RefundResponse, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.sent = append(p.sent, req)
	p.observe()
	if p.initial == "timeout" {
		return nil, errors.New("synthetic timeout")
	}
	return &payment.RefundResponse{Status: p.initial, RefundID: "synthetic-refund"}, nil
}

func (p *cycleProvider) QueryRefund(_ context.Context, req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.queried = append(p.queried, req)
	return &payment.RefundResponse{Status: p.final, RefundID: "synthetic-refund"}, nil
}

type refundCycle struct {
	svc      *PaymentService
	order    *dbent.PaymentOrder
	subID    int64
	base     time.Time
	provider *cycleProvider
	heldDays int
}

func newRefundCycle(t *testing.T, key, currency string, amount, paid float64, used, remaining int) *refundCycle {
	t.Helper()
	return newRefundCycleWithDB(t, newPaymentConfigServiceTestClient(t), key, currency, amount, paid, used, remaining)
}

func newRefundCycleWithDB(t *testing.T, db *dbent.Client, key, currency string, amount, paid float64, used, remaining int) *refundCycle {
	t.Helper()
	ctx := t.Context()
	ensurePaymentAuditOrderActionUniqueIndex(t, ctx, db)
	original := createCompletedRefundableOrderForTest(t, ctx, db, "partial-cycle")
	instID, err := strconv.ParseInt(*original.ProviderInstanceID, 10, 64)
	require.NoError(t, err)
	db.PaymentProviderInstance.UpdateOneID(instID).SetProviderKey(key).SetSupportedTypes(key).ExecX(ctx)
	group := db.Group.Create().SetName("synthetic").SaveX(ctx)
	base := time.Now().UTC().Truncate(time.Second)
	start := base.AddDate(0, 0, -used)
	order := original.Update().SetOrderType(payment.OrderTypeSubscription).
		SetSubscriptionGroupID(group.ID).SetSubscriptionDays(30).
		SetPaymentType(key).SetProviderKey(key).SetPaidAt(start).SetCompletedAt(start).
		SetAmount(amount).SetPayAmount(paid).SetProviderSnapshot(map[string]any{
		"provider_key": key, "provider_instance_id": *original.ProviderInstanceID, "currency": currency,
	}).SaveX(ctx)
	sub := db.UserSubscription.Create().SetUserID(order.UserID).SetGroupID(group.ID).
		SetStartsAt(start).SetExpiresAt(base.AddDate(0, 0, remaining)).SetStatus(SubscriptionStatusActive).
		SetDailyUsageUsd(5).SetWeeklyUsageUsd(8).SetMonthlyUsageUsd(13).SaveX(ctx)
	groups := &subscriptionGroupRepoStub{group: &Group{ID: group.ID, Status: payment.EntityStatusActive, SubscriptionType: SubscriptionTypeSubscription}}
	subscriptions := &SubscriptionService{entClient: db, groupRepo: groups, userSubRepo: cycleSubscriptions{refundSubscriptionLookup{client: db}}}
	svc := &PaymentService{entClient: db, groupRepo: groups, registry: payment.NewRegistry(), providersLoaded: true,
		loadBalancer: &captureLoadBalancer{}, subscriptionSvc: subscriptions}
	provider := &cycleProvider{key: key, currency: currency, initial: payment.ProviderStatusSuccess, final: payment.ProviderStatusFailed}
	f := &refundCycle{svc: svc, order: order, subID: sub.ID, base: base, provider: provider}
	provider.observe = func() { f.heldDays = remaining - f.availableDays(t) }
	t.Cleanup(replacePaymentProviderFactoryForTest(t, provider))
	return f
}

func (f *refundCycle) row(t *testing.T) *dbent.UserSubscription {
	t.Helper()
	return f.svc.entClient.UserSubscription.GetX(mixins.SkipSoftDelete(t.Context()), f.subID)
}

func (f *refundCycle) availableDays(t *testing.T) int {
	t.Helper()
	row := f.row(t)
	if row.DeletedAt != nil {
		return 0
	}
	return int(row.ExpiresAt.Sub(f.base) / (24 * time.Hour))
}

func (f *refundCycle) refund(t *testing.T, amount float64, deduct bool) (*RefundResult, error) {
	t.Helper()
	plan, early, err := f.svc.PrepareRefund(t.Context(), f.order.ID, amount, "synthetic", false, deduct)
	if err != nil || early != nil {
		return early, err
	}
	return f.svc.ExecuteRefund(t.Context(), plan)
}

func (f *refundCycle) current(t *testing.T) *dbent.PaymentOrder {
	t.Helper()
	return f.svc.entClient.PaymentOrder.GetX(t.Context(), f.order.ID)
}

func (f *refundCycle) renew(t *testing.T, day int, mode string) {
	t.Helper()
	ctx := t.Context()
	f.svc.subscriptionSvc.now = func() time.Time { return f.base.AddDate(0, 0, day) }
	purchase := createPaymentFulfillmentSubscriptionOrder(t, ctx, f.svc.entClient, OrderStatusPending, f.base)
	purchase = purchase.Update().SetUserID(f.order.UserID).SetUserEmail(f.order.UserEmail).
		SetSubscriptionGroupID(*f.order.SubscriptionGroupID).SetSubscriptionRenewalMode(mode).
		SetSubscriptionDays(7).ClearPaidAt().SaveX(ctx)
	for i := 0; i < 2; i++ {
		require.NoError(t, f.svc.HandlePaymentNotification(ctx, &payment.PaymentNotification{
			OrderID: purchase.OutTradeNo, TradeNo: purchase.PaymentTradeNo, Amount: 80, Status: payment.NotificationStatusSuccess,
		}, payment.TypeAlipay))
	}
	require.Equal(t, OrderStatusCompleted, f.svc.entClient.PaymentOrder.GetX(ctx, purchase.ID).Status)
	require.Equal(t, 1, paymentCancellationAuditCount(t, f.svc, purchase.ID, "SUBSCRIPTION_ASSIGNED"))
}

// Days held are observed through an independent read inside the synthetic provider.
func TestRefundCycleMatrix(t *testing.T) {
	cases := []struct {
		label, key, currency string
		paid, request        float64
		used                 int
		deduct               bool
		gateway              string
		removed              int
	}{
		{"fresh_tenth", payment.TypeStripe, "CNY", 70, 10, 0, true, "7.00", 30},
		{"week_half", payment.TypeAlipay, "CNY", 70, 50, 7, true, "35.00", 23},
		{"last_day_tenth", payment.TypeWxpay, "CNY", 70, 10, 29, true, "7.00", 1},
		{"full", payment.TypeStripe, "CNY", 70, 100, 7, true, "70.00", 23},
		{"legacy_full", payment.TypeStripe, "CNY", 70, 0, 10, true, "70.00", 20},
		{"cash_only", payment.TypeWxpay, "CNY", 70, 10, 7, false, "7.00", 0},
		{"round_yen", payment.TypeStripe, "JPY", 103, 50, 7, true, "52", 23},
		{"round_three", payment.TypeStripe, "KWD", 12.345, 50, 7, true, "6.173", 23},
	}
	for _, tc := range cases {
		t.Run(tc.label, func(t *testing.T) {
			f := newRefundCycle(t, tc.key, tc.currency, 100, tc.paid, tc.used, 30-tc.used)
			result, err := f.refund(t, tc.request, tc.deduct)
			require.NoError(t, err)
			require.True(t, result.Success)
			require.Len(t, f.provider.sent, 1)
			sent := f.provider.sent[0]
			current := f.current(t)
			require.Equal(t, tc.gateway, sent.Amount)
			require.Equal(t, tc.currency, sent.Currency)
			require.Equal(t, tc.removed, f.heldDays)
			require.Equal(t, 30-tc.used-tc.removed, f.availableDays(t))
			want := OrderStatusPartiallyRefunded
			if tc.request == 100 || tc.request == 0 {
				want = OrderStatusRefunded
			}
			require.Equal(t, want, current.Status)
			if tc.deduct {
				require.Equal(t, 30, result.SubDaysDeducted)
			} else {
				require.Zero(t, result.SubDaysDeducted)
			}
			_, secondErr := f.refund(t, 100-tc.request, true)
			require.Equal(t, "INVALID_STATUS", infraerrors.Reason(secondErr))
			require.Len(t, f.provider.sent, 1)
			require.Equal(t, 30-tc.used-tc.removed, f.availableDays(t))
			t.Logf("MATRIX provider=%s used=%d request=%.2f paid=%.3f sent=%s %s removed=%d reported=%d remaining=%d status=%s second=%s", tc.key, tc.used, tc.request, tc.paid, sent.Amount, sent.Currency, f.heldDays, result.SubDaysDeducted, f.availableDays(t), current.Status, infraerrors.Reason(secondErr))
		})
	}
}

func TestRefundCycleDenial(t *testing.T) {
	for _, response := range []string{payment.ProviderStatusFailed, payment.ProviderStatusPending, "timeout"} {
		t.Run(response, func(t *testing.T) {
			f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 10, 20)
			f.provider.initial = response
			result, err := f.refund(t, 10, true)
			require.NoError(t, err)
			require.False(t, result.Success)
			require.Equal(t, 20, f.heldDays)
			status := OrderStatusCompleted
			if response != payment.ProviderStatusFailed {
				require.Equal(t, OrderStatusRefundPending, f.current(t).Status)
				require.Zero(t, f.availableDays(t))
				_, retryErr := f.refund(t, 10, true)
				require.Equal(t, "INVALID_STATUS", infraerrors.Reason(retryErr))
				result, err = f.svc.QueryAndFinalizeRefund(t.Context(), f.order.ID)
				require.NoError(t, err)
				require.False(t, result.Success)
				require.Len(t, f.provider.queried, 1)
				require.Equal(t, f.provider.sent[0].AttemptID, f.provider.queried[0].AttemptID)
				status = OrderStatusRefundFailed
			}
			require.Equal(t, status, f.current(t).Status)
			require.Equal(t, 20, f.availableDays(t))
			require.Equal(t, 5.0, f.row(t).DailyUsageUsd)
			_, err = f.svc.QueryAndFinalizeRefund(t.Context(), f.order.ID)
			require.Error(t, err)
			require.Equal(t, 20, f.availableDays(t))
			require.Len(t, f.provider.sent, 1)
			t.Logf("DENIED initial=%s requested=%s confirmed_cash=0 held=%d remaining=%d status=%s sends=1 queries=%d", response, f.provider.sent[0].Amount, f.heldDays, f.availableDays(t), status, len(f.provider.queried))
		})
	}
}

func TestRefundCycleOverlap(t *testing.T) {
	for _, tc := range []struct {
		name, mode                 string
		day, afterRenewal, control int
		changesCycle               bool
	}{
		{"active", "extend", 5, 17, 47, false},
		{"expiry_boundary", "extend", 10, 17, 47, true},
		{"expired_two_days", "extend", 12, 19, 47, true},
		{"restart", "restart", 5, 12, 12, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var control int
			t.Run("without_hold", func(t *testing.T) {
				f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 0, 40)
				f.renew(t, tc.day, tc.mode)
				control = f.availableDays(t)
				require.Equal(t, tc.control, control)
			})
			f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 0, 40)
			f.provider.initial = payment.ProviderStatusPending
			result, err := f.refund(t, 10, true)
			require.NoError(t, err)
			require.False(t, result.Success)
			require.Equal(t, 10, f.availableDays(t))
			require.Equal(t, OrderStatusRefundPending, f.current(t).Status)
			f.renew(t, tc.day, tc.mode)
			require.Equal(t, tc.afterRenewal, f.availableDays(t))
			renewed := f.row(t)
			_, err = f.svc.QueryAndFinalizeRefund(t.Context(), f.order.ID)
			current := f.current(t)
			attempt, loadErr := loadRefundAttempt(t.Context(), f.svc.entClient, current)
			require.NoError(t, loadErr)
			t.Logf("OVERLAP mode=%s day=%d held=10 renewal=%d denial=%d control=%d usage=%.0f status=%s phase=%s reason=%s",
				tc.mode, tc.day, tc.afterRenewal, f.availableDays(t), control, renewed.DailyUsageUsd, current.Status, attempt.Phase, infraerrors.Reason(err))
			if tc.changesCycle {
				require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
				require.Equal(t, OrderStatusRefundPending, current.Status)
				require.Equal(t, refundRefused, attempt.Phase)
				require.Equal(t, tc.afterRenewal, f.availableDays(t))
				require.Zero(t, renewed.DailyUsageUsd)
			} else {
				require.NoError(t, err)
				require.Equal(t, OrderStatusRefundFailed, current.Status)
				require.Equal(t, refundCompensated, attempt.Phase)
				require.Equal(t, control, f.availableDays(t))
				require.Equal(t, 5.0, renewed.DailyUsageUsd)
			}
			_, err = f.svc.QueryAndFinalizeRefund(t.Context(), f.order.ID)
			require.Error(t, err)
			require.Len(t, f.provider.sent, 1)
			require.Len(t, f.provider.queried, 1)
			require.Equal(t, renewed.StartsAt, f.row(t).StartsAt)
			require.Equal(t, renewed.DailyUsageUsd, f.row(t).DailyUsageUsd)
		})
	}
}

func TestRefundCycleAmountBoundary(t *testing.T) {
	for _, tc := range []struct {
		name, currency          string
		amount, paid, requested float64
		gateway, reason         string
	}{
		{"one_cent_short", "CNY", 10, 70, 9.99, "69.93", ""},
		{"one_cent_over", "CNY", 10, 70, 10.01, "", "REFUND_AMOUNT_EXCEEDED"},
		{"negative", "CNY", 10, 70, -1, "", "INVALID_AMOUNT"},
		{"rounds_to_zero", "JPY", 100, 103, 0.01, "", "INVALID_AMOUNT"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newRefundCycle(t, payment.TypeStripe, tc.currency, tc.amount, tc.paid, 3, 27)
			if tc.currency == "JPY" {
				f.provider.initial = "timeout"
			}
			_, err := f.refund(t, tc.requested, true)
			sent := "none"
			if len(f.provider.sent) > 0 {
				sent = f.provider.sent[0].Amount
			}
			t.Logf("AMOUNT currency=%s amount=%.2f paid=%.2f request=%.2f sent=%s removed=%d status=%s reason=%s", tc.currency, tc.amount, tc.paid, tc.requested, sent, f.heldDays, f.current(t).Status, infraerrors.Reason(err))
			if tc.reason != "" {
				require.Equal(t, tc.reason, infraerrors.Reason(err))
				require.Empty(t, f.provider.sent)
				require.Equal(t, 27, f.availableDays(t))
				require.Equal(t, OrderStatusCompleted, f.current(t).Status)
			} else {
				require.NoError(t, err)
				require.Equal(t, tc.gateway, sent)
			}
		})
	}
}

func TestRefundCycleRestrictedRoutes(t *testing.T) {
	for _, tc := range []struct{ key, reason string }{
		{internalBalanceProvider, "BALANCE_SUBSCRIPTION_REFUND_MANUAL"},
		{payment.TypeGelv, "REFUND_DISABLED"},
		{payment.TypeQufu, "REFUND_DISABLED"},
		{payment.TypeBEpusdt, "REFUND_DISABLED"},
	} {
		t.Run(tc.key, func(t *testing.T) {
			f := newRefundCycle(t, tc.key, "CNY", 100, 70, 10, 20)
			_, err := f.refund(t, 10, true)
			t.Logf("RESTRICTED provider=%s reason=%s remaining=%d sends=%d", tc.key, infraerrors.Reason(err), f.availableDays(t), len(f.provider.sent))
			require.Equal(t, tc.reason, infraerrors.Reason(err))
			require.Empty(t, f.provider.sent)
			require.Equal(t, 20, f.availableDays(t))
			require.Equal(t, OrderStatusCompleted, f.current(t).Status)
		})
	}
}

func TestRefundCycleOldOrderAfterFreshRenewal(t *testing.T) {
	for _, timing := range []string{"before_prepare", "between_prepare_and_execute"} {
		t.Run(timing, func(t *testing.T) {
			f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 31, 0)
			ctx := t.Context()
			if timing == "before_prepare" {
				f.renew(t, 0, "extend")
			} else {
				f.svc.entClient.UserSubscription.UpdateOneID(f.subID).SetExpiresAt(f.base.AddDate(0, 0, 10)).ExecX(ctx)
			}
			plan, early, err := f.svc.PrepareRefund(ctx, f.order.ID, 10, "synthetic old order", false, true)
			require.NoError(t, err)
			require.Nil(t, early)
			if timing == "between_prepare_and_execute" {
				f.renew(t, 0, "restart")
			}
			require.Equal(t, 7, f.availableDays(t))
			f.provider.observe = func() { f.heldDays = 7 - f.availableDays(t) }
			_, err = f.svc.ExecuteRefund(ctx, plan)
			t.Logf("OLD_ORDER timing=%s paid_days_ago=31 fresh=7 sends=%d removed=%d remaining=%d reason=%s",
				timing, len(f.provider.sent), f.heldDays, f.availableDays(t), infraerrors.Reason(err))
			require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
			require.Empty(t, f.provider.sent)
			require.Equal(t, 7, f.availableDays(t))
			require.Equal(t, OrderStatusCompleted, f.current(t).Status)
			_, err = f.svc.QueryAndFinalizeRefund(ctx, f.order.ID)
			require.Error(t, err)
			require.Empty(t, f.provider.queried)
		})
	}
}

// A legacy hold has no cycle anchor. A changed expiry cannot prove whether it
// came from a same-cycle extension or a later purchase.
func TestRefundCycleLegacyReceipt(t *testing.T) {
	for _, tc := range []struct {
		name    string
		current int
	}{{"unchanged", 10}, {"changed", 17}} {
		t.Run(tc.name, func(t *testing.T) {
			f := newRefundCycle(t, payment.TypeStripe, "CNY", 100, 70, 0, tc.current)
			plan := &RefundPlan{Order: f.order, SubscriptionID: f.subID, DeductionType: payment.DeductionTypeSubscription}
			old := refundEntitlementReceipt{SubDaysDeducted: 30, Subscription: &refundSubscriptionHold{
				ID: f.subID, GroupID: *f.order.SubscriptionGroupID, OriginalStatus: SubscriptionStatusActive,
				OriginalExpiry: f.base.AddDate(0, 0, 40), HeldExpiry: f.base.AddDate(0, 0, 10),
			}}
			ctx := t.Context()
			tx, err := f.svc.entClient.Tx(ctx)
			require.NoError(t, err)
			err = f.svc.releaseRefundEntitlement(ctx, tx, plan, old)
			if err != nil {
				require.NoError(t, tx.Rollback())
			} else {
				require.NoError(t, tx.Commit())
			}
			t.Logf("LEGACY observed=%d after=%d reason=%s", tc.current, f.availableDays(t), infraerrors.Reason(err))
			if tc.current == 10 {
				require.NoError(t, err)
				require.Equal(t, 40, f.availableDays(t))
			} else {
				require.Equal(t, "REFUND_RECONCILIATION_REQUIRED", infraerrors.Reason(err))
				require.Equal(t, 17, f.availableDays(t))
			}
		})
	}
}

func TestRefundCycleLegacyGatewayQuote(t *testing.T) {
	f := newRefundCycle(t, payment.TypeStripe, "CNY", 10, 70, 1, 29)
	historical := f.order.Update().SetStatus(OrderStatusRefundPending).SetRefundAmount(9.99).SaveX(t.Context())
	// The historic order was sent with the old tolerance. A query must use that same amount.
	require.Equal(t, 70.0, f.svc.refundFinalizePlan(historical).GatewayAmount)
}
