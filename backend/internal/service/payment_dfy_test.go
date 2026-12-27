//go:build unit

package service

import (
	"context"
	"strconv"
	"strings"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/payment/provider"
	"github.com/stretchr/testify/require"
)

func dfyTestService(t *testing.T, client *dbent.Client) (*PaymentService, *dbent.PaymentProviderInstance, *dbent.User) {
	t.Helper()
	ctx := t.Context()
	settings := &paymentFulfillmentSettingRepoStub{values: map[string]string{
		SettingPaymentEnabled: "true", SettingEnabledPaymentTypes: payment.TypeWxpay,
		SettingPaymentVisibleMethodWxpaySource: VisibleMethodSourceDFYWechat,
	}}
	cs := NewPaymentConfigService(client, settings, []byte(webhookProviderTestEncryptionKey))
	config := map[string]string{"partnerSecret": strings.Repeat("synthetic-partner-", 3)}
	instance, err := cs.CreateProviderInstance(ctx, CreateProviderInstanceRequest{ProviderKey: payment.TypeDFY, Name: "Offline merchant", Config: config, SupportedTypes: []string{payment.TypeWxpay}, PaymentMode: "redirect", Enabled: true})
	require.NoError(t, err)
	safe, err := cs.ProviderInstanceForResponse(instance)
	require.NoError(t, err)
	require.Empty(t, safe.Config["partnerSecret"])
	require.NotContains(t, RedactAuditBody([]byte(`{"config":{"partnerSecret":"audit-canary"}}`), "application/json"), "audit-canary")
	require.NotContains(t, instance.Config, config["partnerSecret"])
	user := matureCouponTestUser(t, client)
	users := &mockUserRepo{getByIDUser: &User{ID: user.ID, Email: user.Email, Username: user.Username, Status: StatusActive}}
	users.updateBalanceFn = func(ctx context.Context, id int64, amount float64) error {
		tx := dbent.TxFromContext(ctx)
		require.NotNil(t, tx)
		_, err := tx.User.UpdateOneID(id).AddBalance(amount).Save(ctx)
		return err
	}
	svc := &PaymentService{entClient: client, configService: cs, loadBalancer: newWebhookProviderTestLoadBalancer(client), registry: payment.NewRegistry(), userRepo: users, redeemService: NewRedeemService(&paymentCancellationRedeemRepo{client: client}, users, nil, nil, nil, client, nil, nil)}
	return svc, instance, user
}

func TestDFYHostedConfig(t *testing.T) {
	svc, inst, _ := dfyTestService(t, newPaymentConfigServiceTestClient(t))
	_, e := svc.configService.CreateProviderInstance(t.Context(), CreateProviderInstanceRequest{ProviderKey: payment.TypeDFY, Name: "duplicate", SupportedTypes: []string{"wxpay"}})
	require.Error(t, e)
	_, e = svc.configService.UpdateProviderInstance(t.Context(), inst.ID, UpdateProviderInstanceRequest{Config: map[string]string{"gateway": "https://example.invalid"}})
	require.Error(t, e)
	require.Equal(t, VisibleMethodSourceDFYWechat, NormalizeVisibleMethodSource("wxpay", payment.TypeDFY))
	require.Empty(t, NormalizeVisibleMethodSource("alipay", payment.TypeDFY))
	require.True(t, buildVisibleMethodSourceAvailability([]*dbent.PaymentProviderInstance{inst})[VisibleMethodSourceDFYWechat])
	require.Error(t, validateProviderRequest(payment.TypeDFY, "dfy", "alipay"))
	require.False(t, payment.CanSubmitRefund(payment.TypeDFY))
	require.True(t, hasPendingOrderProtectedConfigChange(payment.TypeDFY, map[string]string{"partnerSecret": "old"}, map[string]string{"partnerSecret": "new"}))
	sel := &payment.InstanceSelection{ProviderKey: payment.TypeDFY}
	for _, req := range []CreateOrderRequest{{PaymentType: "wxpay", OrderType: "subscription"}, {PaymentType: "wxpay", OrderType: "balance", CouponID: 1}, {PaymentType: "alipay", OrderType: "balance"}} {
		require.Error(t, svc.validateSelectedCreateOrderInstance(t.Context(), req, sel))
	}
}

func TestDFYHostedSettlement(t *testing.T) {
	ctx := t.Context()
	svc, inst, buyer := dfyTestService(t, newPaymentConfigServiceTestClient(t))
	client := svc.entClient
	iid := strconv.FormatInt(inst.ID, 10)
	id, e := newRetailCheckoutReference()
	require.NoError(t, e)
	snapshot := buildPaymentOrderProviderSnapshot(&payment.InstanceSelection{InstanceID: iid, ProviderKey: payment.TypeDFY}, CreateOrderRequest{PaymentType: payment.TypeWxpay})
	o := client.PaymentOrder.Create().SetUserID(buyer.ID).SetUserName("lab").SetUserEmail(buyer.Email).SetAmount(20).SetPayAmount(12.30).
		SetRechargeCode("PAY-DFY-TEST").SetPaymentType(payment.TypeWxpay).SetProviderKey(payment.TypeDFY).SetProviderInstanceID(iid).
		SetProviderSnapshot(snapshot).SetOutTradeNo(id).SetPaymentTradeNo("").SetOrderType(payment.OrderTypeBalance).SetStatus(OrderStatusPending).
		SetExpiresAt(time.Now().Add(time.Hour)).SetClientIP("127.0.0.1").SetSrcHost("example.invalid").SaveX(ctx)
	m := map[string]string{"partner_order_id": id, "partner_id": "api", "instance": iid, "amount_fen": "1230", "currency": "CNY", "dfy_status": "paid", "dfy_ref": provider.DFYReference(id), "transaction_id": "TX1", "open_order_id": "OPEN1"}
	confirm := func(f float64) error { return svc.confirmPayment(ctx, o.ID, m["dfy_ref"], f, payment.TypeDFY, m) }
	for k, v := range map[string]string{"instance": "other", "currency": "USD", "partner_id": "dfy", "amount_fen": "1229", "dfy_ref": "wrong", "transaction_id": "", "open_order_id": "", "dfy_status": "review"} {
		old := m[k]
		m[k] = v
		require.Error(t, confirm(12.30))
		m[k] = old
	}
	require.Error(t, confirm(12.29))
	require.Error(t, confirm(12.31))
	require.Zero(t, client.User.GetX(ctx, buyer.ID).Balance)
	require.NoError(t, validateDFY(client.PaymentOrder.GetX(ctx, o.ID), m))
	for i := range 2 {
		require.NoError(t, confirm(12.30), "attempt %d", i)
	}
	require.Equal(t, 20.0, client.User.GetX(ctx, buyer.ID).Balance)
	require.Equal(t, 1, paymentCancellationAuditCount(t, svc, o.ID, "RECHARGE_SUCCESS"))
	require.Error(t, svc.configService.DeleteProviderInstance(ctx, inst.ID))
	m["transaction_id"] = "OTHER"
	require.Error(t, confirm(12.30))
	m["transaction_id"] = "TX1"
	m["dfy_status"] = "review"
	require.NoError(t, svc.holdDFY(ctx, o.ID, m))
	require.True(t, PaymentOrderRefundReconciliationPending(client.PaymentOrder.GetX(ctx, o.ID)))
	m["dfy_status"] = "paid"
	require.Error(t, confirm(12.30))
	require.Equal(t, 20.0, client.User.GetX(ctx, buyer.ID).Balance)
}
