//go:build unit

package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
	stripe "github.com/stripe/stripe-go/v85"
)

type stripeRefundBackend struct {
	params []*stripe.RefundCreateParams
}

func (b *stripeRefundBackend) Call(_ string, _ string, _ string, params stripe.ParamsContainer, v stripe.LastResponseSetter) error {
	b.params = append(b.params, params.(*stripe.RefundCreateParams))
	refund := v.(*stripe.Refund)
	refund.ID = "re_123"
	refund.PaymentIntent = &stripe.PaymentIntent{ID: *params.(*stripe.RefundCreateParams).PaymentIntent}
	refund.Amount = *params.(*stripe.RefundCreateParams).Amount
	refund.Currency = stripe.CurrencyCNY
	refund.Status = stripe.RefundStatusSucceeded
	return nil
}

func TestStripeRefundAttemptRecovery(t *testing.T) {
	const attempt = "ff4d329c37744be3bf8966841fd34559"
	const trade = "pi_123"
	const id = "re_match"
	refund := map[string]any{"object": "refund", "id": id, "payment_intent": trade, "amount": 1234, "currency": "cny", "metadata": map[string]string{stripeRefundAttemptKey: attempt}, "status": "succeeded"}
	other := map[string]any{"object": "refund", "id": "re_other", "payment_intent": trade, "amount": 1234, "currency": "cny", "status": "succeeded"}
	pages := 0
	var list []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		var body any
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/refunds":
			if r.Header.Get("Idempotency-Key") != "re-"+attempt || r.FormValue("metadata["+stripeRefundAttemptKey+"]") != attempt {
				t.Error("missing original merchant reference")
			}
			body = refund
		case r.Method == http.MethodGet && r.URL.Path == "/v1/refunds":
			if r.URL.Query().Get("payment_intent") != trade {
				t.Errorf("incorrect intent %q", r.URL.RawQuery)
			}
			pages++
			firstPage := r.URL.Query().Get("starting_after") == ""
			data := list
			if firstPage {
				data = []map[string]any{other}
			}
			body = map[string]any{"object": "list", "has_more": firstPage, "data": data}
		case r.Method == http.MethodGet && r.URL.Path == "/v1/refunds/"+id:
			body = refund
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_ = json.NewEncoder(w).Encode(body)
	}))
	defer server.Close()
	backends := stripe.NewBackendsWithConfig(&stripe.BackendConfig{URL: stripe.String(server.URL), HTTPClient: server.Client()})
	p := &Stripe{config: map[string]string{"currency": "CNY"}, initialized: true, sc: stripe.NewClient("sk_test", stripe.WithBackends(backends))}
	ctx := context.Background()
	query := payment.RefundQueryRequest{AttemptID: attempt, TradeNo: trade, Amount: "12.34"}
	got, err := p.Refund(ctx, payment.RefundRequest{AttemptID: attempt, OrderID: "order", TradeNo: trade, Amount: "12.34"})
	require.NoError(t, err)
	require.Equal(t, payment.RefundResponse{RefundID: id, Status: payment.ProviderStatusSuccess}, *got)
	list = []map[string]any{refund}
	got, err = p.QueryRefund(ctx, query)
	require.NoError(t, err)
	require.Equal(t, id, got.RefundID)
	require.Equal(t, 2, pages)
	for _, data := range [][]map[string]any{{other}, {refund, refund}} {
		list = data
		_, err = p.QueryRefund(ctx, query)
		require.Error(t, err)
	}
	query.RefundID = id
	for _, mismatch := range []struct {
		field string
		value any
	}{{"id", "re_wrong"}, {"payment_intent", "pi_wrong"}, {"amount", 99}, {"currency", "usd"}, {"metadata", map[string]string{}}, {"status", ""}} {
		old := refund[mismatch.field]
		refund[mismatch.field] = mismatch.value
		_, err = p.QueryRefund(ctx, query)
		require.Error(t, err, mismatch.field)
		refund[mismatch.field] = old
	}
	refund["status"] = "failed"
	got, err = p.QueryRefund(ctx, query)
	require.NoError(t, err)
	require.Equal(t, payment.ProviderStatusFailed, got.Status)
}

func (*stripeRefundBackend) CallStreaming(string, string, string, stripe.ParamsContainer, stripe.StreamingLastResponseSetter) error {
	return nil
}

func (*stripeRefundBackend) CallRaw(string, string, string, []byte, *stripe.Params, stripe.LastResponseSetter) error {
	return nil
}

func (*stripeRefundBackend) CallMultipart(string, string, string, string, *bytes.Buffer, *stripe.Params, stripe.LastResponseSetter) error {
	return nil
}

func (*stripeRefundBackend) SetMaxNetworkRetries(int64) {}

func TestStripeRefundUsesStableAmountSpecificIdempotencyKey(t *testing.T) {
	backend := &stripeRefundBackend{}
	client := stripe.NewClient("sk_test", stripe.WithBackends(&stripe.Backends{API: backend}))
	provider := &Stripe{
		config:      map[string]string{"currency": "CNY"},
		initialized: true,
		sc:          client,
	}

	refund := func(amount string) {
		_, err := provider.Refund(context.Background(), payment.RefundRequest{
			TradeNo: "pi_123",
			OrderID: "sub2_order_456",
			Amount:  amount,
		})
		require.NoError(t, err)
	}

	refund("12.34")
	refund("12.34")
	refund("12.35")

	require.Len(t, backend.params, 3)
	require.Equal(t, int64(1234), *backend.params[0].Amount)
	require.Equal(t, "re-sub2_order_456-1234", *backend.params[0].IdempotencyKey)
	require.Equal(t, backend.params[0].IdempotencyKey, backend.params[1].IdempotencyKey)
	require.Equal(t, int64(1235), *backend.params[2].Amount)
	require.Equal(t, "re-sub2_order_456-1235", *backend.params[2].IdempotencyKey)
	require.NotEqual(t, *backend.params[0].IdempotencyKey, *backend.params[2].IdempotencyKey)
}

func TestStripeRefundRejectsChangedCurrencyBeforeSubmission(t *testing.T) {
	backend := &stripeRefundBackend{}
	provider := &Stripe{config: map[string]string{"currency": "JPY"}, initialized: true,
		sc: stripe.NewClient("sk_test", stripe.WithBackends(&stripe.Backends{API: backend}))}
	_, err := provider.Refund(context.Background(), payment.RefundRequest{
		AttemptID: "ff4d329c37744be3bf8966841fd34559", Currency: "CNY", TradeNo: "pi_123", Amount: "100.00",
	})
	require.ErrorContains(t, err, "order currency")
	require.Empty(t, backend.params)
}
