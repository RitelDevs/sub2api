package provider

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/payment"
)

// DFY holds only the site-to-site key. No credentials, callback URLs, user IDs or
// client-selected return URLs are forwarded to the merchant gateway.
type DFY struct {
	secret, instance string
	client           *http.Client
}

const dfyHost = "https://dafeiyuchat.cn"

var (
	errDFY      = errors.New("hosted payment evidence unavailable")
	dfyOrdinary = regexp.MustCompile(`^sub2_[0-9]{8}[A-Za-z0-9]{8}$`)
	dfyRetail   = regexp.MustCompile(`^sub2_[0-9a-f]{32}$`)
	dfyURL      = regexp.MustCompile(`^https://dafeiyuchat\.cn/partner-pay/#[A-Za-z0-9_-]{43}$`)
	dfyID       = regexp.MustCompile(`^[A-Za-z0-9_.:-]{1,32}$`)
)

func NewDFY(instance string, config map[string]string) (*DFY, error) {
	for name := range config {
		if name != "partnerSecret" && name != "currency" && name != "paymentMode" {
			return nil, errors.New("unsupported hosted checkout setting")
		}
	}
	if mode := config["paymentMode"]; mode != "" && mode != "redirect" {
		return nil, errors.New("DFY requires redirect mode")
	}
	key := config["partnerSecret"]
	if len(key) < 32 || len(key) > 512 || strings.ContainsAny(key, " \t\r\n\x00") || (config["currency"] != "" && config["currency"] != "CNY") {
		return nil, errors.New("DFY requires a separate partnerSecret and CNY")
	}
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return &DFY{secret: key, instance: instance, client: client}, nil
}

func (*DFY) Name() string { return "DFY hosted WeChat" }

func (*DFY) ProviderKey() string { return payment.TypeDFY }

func (*DFY) SupportedTypes() []payment.PaymentType { return []string{payment.TypeWxpay} }

func (*DFY) VerifyNotification(context.Context, string, map[string]string) (*payment.PaymentNotification, error) {
	return nil, errDFY
}

func (*DFY) Refund(context.Context, payment.RefundRequest) (*payment.RefundResponse, error) {
	return nil, errors.New("DFY refunds require manual review")
}

func DFYReference(local string) string {
	if dfyOrdinary.MatchString(local) {
		return "API_S" + local[5:]
	}
	if dfyRetail.MatchString(local) {
		raw, _ := hex.DecodeString(local[5:])
		return "API_R" + base64.RawURLEncoding.EncodeToString(raw)
	}
	return ""
}

func dfyHash(body []byte) string { return fmt.Sprintf("%x", sha256.Sum256(body)) }

func dfySign(key string, parts ...string) string {
	h := hmac.New(sha256.New, []byte(key))
	h.Write([]byte(strings.Join(parts, "\n")))
	return hex.EncodeToString(h.Sum(nil))
}

func (g *DFY) post(ctx context.Context, op string, in, out any) error {
	path := "/partner/v1/" + op
	body, e := json.Marshal(in)
	if e != nil {
		return errDFY
	}
	var entropy [16]byte
	if _, e = rand.Read(entropy[:]); e != nil {
		return errDFY
	}
	nonce, stamp := hex.EncodeToString(entropy[:]), strconv.FormatInt(time.Now().UnixMilli(), 10)
	req, e := http.NewRequestWithContext(ctx, "POST", dfyHost+path, bytes.NewReader(body))
	if e != nil {
		return errDFY
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-DFY-Partner", "api")
	req.Header.Set("X-DFY-Time", stamp)
	req.Header.Set("X-DFY-Nonce", nonce)
	req.Header.Set("X-DFY-Signature", dfySign(g.secret, "POST", path, "api", stamp, nonce, dfyHash(body)))
	resp, e := g.client.Do(req)
	if e != nil {
		return errDFY
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return errDFY
	}
	raw, e := io.ReadAll(io.LimitReader(resp.Body, 8193))
	if e != nil || len(raw) > 8192 {
		return errDFY
	}
	want := dfySign(g.secret, "REPLY", path, "api", stamp, nonce, dfyHash(body), dfyHash(raw))
	if !hmac.Equal([]byte(want), []byte(resp.Header.Get("X-DFY-Signature"))) || json.Unmarshal(raw, out) != nil {
		return errDFY
	}
	return nil
}

type dfyReceipt struct {
	Partner  string `json:"partner"`
	ID       string `json:"partnerOrderId"`
	Currency string `json:"currency"`
	Product  string `json:"product"`
	Ref      string `json:"ref"`
	Fen      int64  `json:"amountFen"`
	Status   string `json:"status"`
	Checkout string `json:"checkoutUrl"`
	Txn      string `json:"transactionId"`
	Open     string `json:"openOrderId"`
}

func (g *DFY) receipt(ctx context.Context, op, id string, fields map[string]any) (dfyReceipt, error) {
	var r dfyReceipt
	ref := DFYReference(id)
	if ref == "" {
		return r, errDFY
	}
	fields["partnerOrderId"] = id
	if e := g.post(ctx, op, fields, &r); e != nil {
		return r, e
	}
	if r.Partner != "api" || r.ID != id || r.Currency != "CNY" || r.Product != "api_balance" || r.Ref != ref || r.Fen <= 0 || r.Fen > 9007199254740991 {
		return r, errDFY
	}
	if r.Checkout != "" && (op != "orders" || r.Status != "pending" || !dfyURL.MatchString(r.Checkout)) {
		return r, errDFY
	}
	switch r.Status {
	case "paid", "review":
		if !dfyID.MatchString(r.Txn) || !dfyID.MatchString(r.Open) {
			return r, errDFY
		}
	case "pending", "closed":
		if r.Txn != "" || r.Open != "" {
			return r, errDFY
		}
	default:
		return r, errDFY
	}
	return r, nil
}

func (g *DFY) CreatePayment(ctx context.Context, req payment.CreatePaymentRequest) (*payment.CreatePaymentResponse, error) {
	fen, err := payment.AmountToMinorUnit(req.Amount, "CNY")
	if err != nil || fen <= 0 || fen > 9007199254740991 || req.PaymentType != payment.TypeWxpay || !req.ExpiresAt.After(time.Now()) {
		return nil, errDFY
	}
	r, err := g.receipt(ctx, "orders", req.OrderID, map[string]any{"amountFen": fen, "currency": "CNY", "product": "api_balance", "expires": req.ExpiresAt.UnixMilli()})
	if err != nil || r.Fen != fen || r.Status != "pending" || r.Checkout == "" {
		return nil, errDFY
	}
	return &payment.CreatePaymentResponse{TradeNo: r.Ref, PayURL: r.Checkout, Currency: r.Currency}, nil
}

func (g *DFY) QueryOrder(ctx context.Context, id string) (*payment.QueryOrderResponse, error) {
	r, err := g.receipt(ctx, "lookup", id, map[string]any{})
	if err != nil {
		return nil, err
	}
	status := map[string]string{"paid": payment.ProviderStatusPaid, "pending": payment.ProviderStatusPending, "review": payment.ProviderStatusRefunded, "closed": payment.ProviderStatusFailed}[r.Status]
	return &payment.QueryOrderResponse{TradeNo: r.Ref, Amount: float64(r.Fen) / 100, Currency: r.Currency, Status: status, Metadata: map[string]string{
		"partner_id": r.Partner, "instance": g.instance, "partner_order_id": id, "dfy_ref": r.Ref, "amount_fen": strconv.FormatInt(r.Fen, 10), "currency": r.Currency, "dfy_status": r.Status, "transaction_id": r.Txn, "open_order_id": r.Open}}, nil
}

func (g *DFY) CancelPayment(ctx context.Context, id string) error {
	r, e := g.receipt(ctx, "cancel", id, map[string]any{})
	if e != nil || r.Status != "closed" {
		return errDFY
	}
	return nil
}

func (g *DFY) Events(ctx context.Context) ([]string, error) {
	var out struct {
		Orders []string `json:"orders"`
	}
	if g.post(ctx, "events", struct{}{}, &out) != nil || out.Orders == nil || len(out.Orders) > 20 {
		return nil, errDFY
	}
	for _, id := range out.Orders {
		if DFYReference(id) == "" {
			return nil, errDFY
		}
	}
	return out.Orders, nil
}

func (g *DFY) Acknowledge(ctx context.Context, id, status string) error {
	var out struct {
		Accepted bool `json:"accepted"`
	}
	if g.post(ctx, "ack", map[string]string{"partnerOrderId": id, "ref": DFYReference(id), "status": status}, &out) != nil || !out.Accepted {
		return errDFY
	}
	return nil
}
