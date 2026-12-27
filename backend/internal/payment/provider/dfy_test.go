//go:build unit

package provider

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

type dfyRoundTrip func(*http.Request) (*http.Response, error)

func (f dfyRoundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestDFYReceiptBinding(t *testing.T) {
	ctx := context.Background()
	_, e := NewDFY("1", map[string]string{})
	require.Error(t, e)
	key := strings.Repeat("test-", 9)
	p, e := NewDFY("1", map[string]string{"partnerSecret": key})
	require.NoError(t, e)
	local := "sub2_0123456789ab4def8123456789abcdef"
	require.Equal(t, "API_RASNFZ4mrTe-BI0VniavN7w", DFYReference(local))
	good := dfyHost + "/partner-pay/#" + strings.Repeat("a", 43)
	fixture := dfyReceipt{Partner: "api", ID: local, Currency: "CNY", Product: "api_balance", Ref: DFYReference(local), Fen: 1230, Status: "pending", Checkout: good}
	wrongSignature := false
	p.client.Transport = dfyRoundTrip(func(r *http.Request) (*http.Response, error) {
		require.Equal(t, "dafeiyuchat.cn", r.URL.Host)
		require.Equal(t, "https", r.URL.Scheme)
		require.Equal(t, "POST", r.Method)
		b, e := io.ReadAll(r.Body)
		require.NoError(t, e)
		require.NotContains(t, string(b), key)
		h := r.Header
		stamp, nonce := h.Get("X-DFY-Time"), h.Get("X-DFY-Nonce")
		require.Equal(t, dfySign(key, "POST", r.URL.Path, "api", stamp, nonce, dfyHash(b)), h.Get("X-DFY-Signature"))
		out, e := json.Marshal(fixture)
		require.NoError(t, e)
		sig := dfySign(key, "REPLY", r.URL.Path, "api", stamp, nonce, dfyHash(b), dfyHash(out))
		if wrongSignature {
			sig = "bad"
		}
		headers := http.Header{}
		headers.Set("X-DFY-Signature", sig)
		return &http.Response{StatusCode: 200, Header: headers, Body: io.NopCloser(strings.NewReader(string(out)))}, nil
	})
	create := func() error {
		_, e := p.CreatePayment(ctx, payment.CreatePaymentRequest{PaymentType: "wxpay", OrderID: local, ExpiresAt: time.Now().Add(time.Hour), Amount: "12.30"})
		return e
	}
	require.NoError(t, create())
	wrongSignature = true
	require.Error(t, create())
	wrongSignature = false
	fixture.Checkout = strings.Replace(good, ".cn/", ".cn.example.invalid/", 1)
	require.Error(t, create())
	fixture.Checkout = good
	fixture.Fen++
	require.Error(t, create())
	fixture.Fen--
	fixture.Checkout = ""
	fixture.Status = "paid"
	_, e = p.QueryOrder(ctx, local)
	require.Error(t, e)
	fixture.Txn = "TX1"
	fixture.Open = "OPEN1"
	r, e := p.QueryOrder(ctx, local)
	require.NoError(t, e)
	require.Equal(t, payment.ProviderStatusPaid, r.Status)
	require.Error(t, p.CancelPayment(ctx, local))
	_, e = p.Refund(ctx, payment.RefundRequest{})
	require.Error(t, e)
}
