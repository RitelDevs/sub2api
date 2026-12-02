//go:build unit

package handler

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"entgo.io/ent"
	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/enttest"
	"github.com/Wei-Shaw/sub2api/ent/redeemcode"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

type cancellationWebhookProvider struct {
	webhookHandlerProviderStub
	t          *testing.T
	confirmErr error
	confirmed  int
}

func (p *cancellationWebhookProvider) VerifyNotification(ctx context.Context, raw string, headers map[string]string) (*payment.PaymentNotification, error) {
	require.NoError(p.t, ctx.Err(), "verification remains request bound")
	if headers["x-fixture-signature"] != "accepted-fixture" {
		return nil, errors.New("fixture signature rejected")
	}
	return p.webhookHandlerProviderStub.VerifyNotification(ctx, raw, headers)
}

func (p *cancellationWebhookProvider) ConfirmNotification(ctx context.Context, _ *payment.PaymentNotification) error {
	require.NoError(p.t, ctx.Err(), "upstream confirmation remains request bound")
	p.confirmed++
	return p.confirmErr
}

type alipayWebhookFixture struct {
	client   *dbent.Client
	order    *dbent.PaymentOrder
	provider *cancellationWebhookProvider
	handler  *PaymentWebhookHandler
}

func newAlipayWebhookFixture(t *testing.T) *alipayWebhookFixture {
	t.Helper()
	ctx := context.Background()
	db, err := sql.Open("sqlite", "file:"+t.Name()+"?mode=memory&cache=shared&_pragma=foreign_keys(1)")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	client := enttest.NewClient(t, enttest.WithOptions(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))))
	t.Cleanup(func() { _ = client.Close() })
	user, err := client.User.Create().SetEmail("webhook@example.com").SetPasswordHash("fixture").Save(ctx)
	require.NoError(t, err)
	order, err := client.PaymentOrder.Create().SetUserID(user.ID).SetUserEmail(user.Email).SetUserName("fixture-user").
		SetAmount(10).SetPayAmount(10).SetRechargeCode("WEBHOOK-CANCELLATION").SetOutTradeNo("fixture-order").
		SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo("").SetOrderType(payment.OrderTypeBalance).SetStatus(service.OrderStatusPending).
		SetExpiresAt(time.Now().Add(time.Hour)).SetClientIP("127.0.0.1").SetSrcHost("merchant.example.com").Save(ctx)
	require.NoError(t, err)
	prov := &cancellationWebhookProvider{t: t, webhookHandlerProviderStub: webhookHandlerProviderStub{
		key: payment.TypeAlipay, notification: &payment.PaymentNotification{OrderID: order.OutTradeNo,
			TradeNo: "fixture-trade", Amount: 10, Status: payment.NotificationStatusSuccess},
	}}
	registry := payment.NewRegistry()
	registry.Register(prov)
	users := repository.NewUserRepository(client, db)
	redeems := service.NewRedeemService(repository.NewRedeemCodeRepository(client), users, nil, nil, nil, client, nil, nil)
	payments := service.NewPaymentService(client, registry, nil, redeems, nil, nil, users, nil, nil)
	return &alipayWebhookFixture{client: client, order: order, provider: prov, handler: NewPaymentWebhookHandler(payments, registry)}
}

func (f *alipayWebhookFixture) notify(ctx context.Context, signature string) *httptest.ResponseRecorder {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/payment/webhook/alipay",
		strings.NewReader("out_trade_no="+f.order.OutTradeNo)).WithContext(ctx)
	c.Request.Header.Set("X-Fixture-Signature", signature)
	f.handler.AlipayNotify(c)
	return recorder
}

func TestPaymentWebhookCancellationCreditsOnceAfterVerification(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, scenario := range []string{"disconnect", "invalid_signature", "upstream_rejected", "amount_mismatch"} {
		t.Run(scenario, func(t *testing.T) {
			ctx := context.Background()
			f := newAlipayWebhookFixture(t)
			client, order, prov := f.client, f.order, f.provider
			if scenario == "upstream_rejected" {
				prov.confirmErr = errors.New("fixture upstream rejected")
			}
			if scenario == "amount_mismatch" {
				prov.notification.Amount = 11
			}
			requestCtx, cancel := context.WithCancel(ctx)
			defer cancel()
			writes := 0
			client.User.Use(func(next dbent.Mutator) dbent.Mutator {
				return dbent.MutateFunc(func(execCtx context.Context, m dbent.Mutation) (dbent.Value, error) {
					writes++
					cancel() // callback disconnects while the real balance transaction is open
					require.NoError(t, execCtx.Err())
					_, bounded := execCtx.Deadline()
					require.True(t, bounded)
					return next.Mutate(execCtx, m)
				})
			})
			signature := "accepted-fixture"
			if scenario == "invalid_signature" {
				signature = ""
			}
			response := f.notify(requestCtx, signature)
			if scenario != "disconnect" {
				require.NotEqual(t, http.StatusOK, response.Code)
				require.Zero(t, writes, "rejected callbacks must never reach balance mutation")
				current, err := client.PaymentOrder.Get(ctx, order.ID)
				require.NoError(t, err)
				require.Equal(t, service.OrderStatusPending, current.Status)
				return
			}
			require.Equal(t, http.StatusOK, response.Code)
			require.Equal(t, "success", response.Body.String())
			require.ErrorIs(t, requestCtx.Err(), context.Canceled)
			require.Equal(t, http.StatusOK, f.notify(ctx, signature).Code)
			require.Equal(t, 2, prov.confirmed)
			require.Equal(t, 1, writes)
			credited, err := client.User.Get(ctx, order.UserID)
			require.NoError(t, err)
			require.Equal(t, 10.0, credited.Balance)
			code, err := client.RedeemCode.Query().Where(redeemcode.CodeEQ(order.RechargeCode)).Only(ctx)
			require.NoError(t, err)
			require.Equal(t, service.StatusUsed, code.Status)
			require.NotNil(t, code.UsedBy)
			require.Equal(t, order.UserID, *code.UsedBy)
			current, err := client.PaymentOrder.Get(ctx, order.ID)
			require.NoError(t, err)
			require.Equal(t, service.OrderStatusCompleted, current.Status)
		})
	}
}

func (f *alipayWebhookFixture) beforeConfirmationRead(t *testing.T, inject func(context.Context) error) {
	t.Helper()
	// Verification also looks up the order. Only count reads made after
	// upstream confirmation, inside HandlePaymentNotification.
	reads := 0
	f.client.PaymentOrder.Intercept(ent.InterceptFunc(func(next ent.Querier) ent.Querier {
		return ent.QuerierFunc(func(ctx context.Context, q ent.Query) (ent.Value, error) {
			if f.provider.confirmed != 1 || reads == 2 {
				return next.Query(ctx, q)
			}
			reads++
			if reads == 2 {
				if err := inject(ctx); err != nil {
					return nil, err
				}
				return next.Query(ctx, q)
			}
			result, err := next.Query(ctx, q)
			require.NoError(t, err)
			orders := result.([]*dbent.PaymentOrder)
			require.Len(t, orders, 1)
			require.Equal(t, f.order.ID, orders[0].ID, "external order lookup succeeded")
			return result, nil
		})
	}))

	t.Cleanup(func() { require.Equal(t, 2, reads, "confirmation read was reached") })
}

func TestPaymentWebhookAcknowledgesOrderRemovedDuringConfirmation(t *testing.T) {
	ctx := context.Background()
	f := newAlipayWebhookFixture(t)
	f.beforeConfirmationRead(t, func(ctx context.Context) error {
		require.NoError(t, f.client.PaymentOrder.DeleteOneID(f.order.ID).Exec(ctx))
		return nil // Let confirmPayment read the now-absent row from SQLite.
	})
	ack := f.notify(ctx, "accepted-fixture")
	require.Equal(t, http.StatusOK, ack.Code)
	require.Equal(t, "success", ack.Body.String())
	require.Zero(t, f.client.User.GetX(ctx, f.order.UserID).Balance)
	require.Zero(t, f.client.RedeemCode.Query().CountX(ctx))
}

func TestPaymentWebhookRetriesConfirmationReadAndCreditsOnce(t *testing.T) {
	ctx := context.Background()
	f := newAlipayWebhookFixture(t)
	f.beforeConfirmationRead(t, func(context.Context) error { return errors.New("temporary database read failure") })
	first := f.notify(ctx, "accepted-fixture")
	require.Equal(t, http.StatusInternalServerError, first.Code)
	require.Equal(t, "handle failed", first.Body.String())
	require.Equal(t, service.OrderStatusPending, f.client.PaymentOrder.GetX(ctx, f.order.ID).Status)
	require.Zero(t, f.client.User.GetX(ctx, f.order.UserID).Balance)
	codes := f.client.RedeemCode.Query().Where(redeemcode.CodeEQ(f.order.RechargeCode))
	require.Zero(t, codes.Clone().CountX(ctx))

	for range 2 { // First replay recovers; the duplicate must be idempotent.
		replay := f.notify(ctx, "accepted-fixture")
		require.Equal(t, http.StatusOK, replay.Code)
		require.Equal(t, "success", replay.Body.String())
		require.Equal(t, service.OrderStatusCompleted, f.client.PaymentOrder.GetX(ctx, f.order.ID).Status)
		require.Equal(t, f.order.Amount, f.client.User.GetX(ctx, f.order.UserID).Balance)
		code := codes.Clone().OnlyX(ctx)
		require.Equal(t, service.StatusUsed, code.Status)
		require.Equal(t, &f.order.UserID, code.UsedBy)
	}
}
