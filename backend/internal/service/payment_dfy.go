package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"strconv"
	"time"

	"entgo.io/ent/dialect"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/paymentproviderinstance"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/payment/provider"
)

var errDFYEvidence = errors.New("DFY order requires reconciliation")

func dfyHeld(o *dbent.PaymentOrder) bool {
	return o != nil && psStringValue(o.ProviderKey) == payment.TypeDFY && o.ProviderSnapshot["dfy_review"] == true
}

func validateDFY(o *dbent.PaymentOrder, m map[string]string) error {
	snap := psOrderProviderSnapshot(o)
	if snap == nil || snap.ProviderKey != payment.TypeDFY || psStringValue(o.ProviderKey) != payment.TypeDFY ||
		snap.MerchantID != "api" || m["partner_id"] != "api" || snap.ProviderInstanceID == "" ||
		snap.ProviderInstanceID != psStringValue(o.ProviderInstanceID) || m["instance"] != snap.ProviderInstanceID ||
		snap.Currency != "CNY" || m["currency"] != "CNY" || o.PaymentType != payment.TypeWxpay ||
		o.OrderType != payment.OrderTypeBalance || orderHasCoupon(o) {
		return errDFYEvidence
	}
	fen, e := payment.AmountToMinorUnit(strconv.FormatFloat(o.PayAmount, 'f', -1, 64), "CNY")
	if e != nil || fen <= 0 || strconv.FormatInt(fen, 10) != m["amount_fen"] ||
		m["partner_order_id"] != o.OutTradeNo || m["dfy_ref"] == "" || m["dfy_ref"] != provider.DFYReference(o.OutTradeNo) ||
		(o.PaymentTradeNo != "" && o.PaymentTradeNo != m["dfy_ref"]) {
		return errDFYEvidence
	}
	for _, k := range []string{"transaction_id", "open_order_id"} {
		if saved := psSnapshotStringValue(o.ProviderSnapshot["dfy_"+k]); saved != "" && saved != m[k] {
			return errDFYEvidence
		}
		if (m["dfy_status"] == "paid" || m["dfy_status"] == "review") && m[k] == "" {
			return errDFYEvidence
		}
	}
	return nil
}

func requireDFYEvidence(o *dbent.PaymentOrder) error {
	if o == nil || psStringValue(o.ProviderKey) != payment.TypeDFY {
		return nil
	}
	if dfyHeld(o) || o.PaidAt == nil || o.PaymentTradeNo == "" || o.PaymentTradeNo != provider.DFYReference(o.OutTradeNo) ||
		psSnapshotStringValue(o.ProviderSnapshot["dfy_transaction_id"]) == "" || psSnapshotStringValue(o.ProviderSnapshot["dfy_open_order_id"]) == "" {
		return errDFYEvidence
	}
	return nil
}

func dfySnapshot(o *dbent.PaymentOrder, m map[string]string) map[string]any {
	snap := maps.Clone(o.ProviderSnapshot)
	snap["dfy_transaction_id"] = m["transaction_id"]
	snap["dfy_open_order_id"] = m["open_order_id"]
	return snap
}

func (s *PaymentService) holdDFY(ctx context.Context, id int64, m map[string]string) error {
	tx, e := s.entClient.Tx(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback()
	q := tx.PaymentOrder.Query().Where(paymentorder.IDEQ(id))
	if s.entClient.Driver().Dialect() == dialect.Postgres {
		q = q.ForUpdate()
	}
	o, e := q.Only(ctx)
	if e != nil {
		return e
	}
	if e = validateDFY(o, m); e != nil {
		return e
	}
	if dfyHeld(o) {
		return nil
	}
	snap := dfySnapshot(o, m)
	snap["dfy_review"] = true
	snap["dfy_review_status"] = m["dfy_status"]
	update := tx.PaymentOrder.UpdateOneID(id).SetProviderSnapshot(snap).SetPaymentTradeNo(m["dfy_ref"]).ClearPayURL()
	// An unpaid receipt under review must no longer occupy an active checkout slot.
	if o.Status == OrderStatusPending && o.PaidAt == nil {
		update.SetStatus(OrderStatusFailed)
	}
	if e = update.Exec(ctx); e != nil {
		return e
	}
	if e = tx.Commit(); e != nil {
		return e
	}
	s.writeAuditLog(ctx, id, "DFY_PAYMENT_REVIEW_REQUIRED", payment.TypeDFY, map[string]any{"previous_status": o.Status, "receipt": m["dfy_status"]})
	slog.Warn("hosted payment requires review", "orderID", id)
	return nil
}

// Pull durable merchant events, then verify the current signed receipt. An event alone never credits a user.
func (s *PaymentService) reconcileDFY(ctx context.Context) error {
	if s == nil || s.entClient == nil || s.loadBalancer == nil {
		return nil
	}
	instances, err := s.entClient.PaymentProviderInstance.Query().Where(paymentproviderinstance.ProviderKeyEQ(payment.TypeDFY)).All(ctx)
	if err != nil {
		return err
	}
	for _, inst := range instances {
		if !inst.Enabled {
			used, e := s.entClient.PaymentOrder.Query().Where(paymentorder.ProviderKeyEQ(payment.TypeDFY), paymentorder.ProviderInstanceIDEQ(strconv.FormatInt(inst.ID, 10))).Exist(ctx)
			if e != nil {
				return e
			}
			if !used {
				continue
			}
		}
		p, e := s.createProviderFromInstance(ctx, inst)
		if e != nil {
			return e
		}
		g, ok := p.(*provider.DFY)
		if !ok {
			return errDFYEvidence
		}
		ids, e := g.Events(ctx)
		if e != nil {
			return e
		}
		for _, id := range ids {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if e = s.reconcileDFYOrder(ctx, g, inst.ID, id); e != nil {
				slog.Warn("hosted receipt retained for reconciliation", "instance", inst.ID, "error", e)
			}
		}
	}
	return nil
}

func (s *PaymentService) reconcileDFYOrder(ctx context.Context, g *provider.DFY, instance int64, id string) error {
	o, e := s.entClient.PaymentOrder.Query().Where(paymentorder.OutTradeNoEQ(id), paymentorder.ProviderKeyEQ(payment.TypeDFY), paymentorder.ProviderInstanceIDEQ(strconv.FormatInt(instance, 10))).Only(ctx)
	if e != nil {
		return e
	}
	r, e := g.QueryOrder(ctx, id)
	if e != nil {
		return e
	}
	m := r.Metadata
	if e = validateDFY(o, m); e != nil {
		return e
	}
	switch m["dfy_status"] {
	case "review":
		e = s.holdDFY(ctx, o.ID, m)
	case "paid":
		if o.Status == OrderStatusExpired || o.Status == OrderStatusCancelled || dfyHeld(o) {
			e = s.holdDFY(ctx, o.ID, m)
		} else {
			if o.Status == OrderStatusRecharging && time.Since(o.UpdatedAt) < paymentFulfillmentLeaseDuration {
				return nil
			}
			if e = s.confirmPayment(ctx, o.ID, r.TradeNo, r.Amount, payment.TypeDFY, m); e != nil {
				return e
			}
			current, err := s.entClient.PaymentOrder.Get(ctx, o.ID)
			if err != nil {
				return err
			}
			if current.Status != OrderStatusCompleted || requireDFYEvidence(current) != nil {
				return fmt.Errorf("hosted order %d not fulfilled", o.ID)
			}
		}
	default:
		return errDFYEvidence
	}
	if e != nil {
		return e
	}
	return g.Acknowledge(ctx, id, m["dfy_status"])
}
