package service

import (
	"context"
	"encoding/json"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

func paymentSnapshotUnchanged(o *dbent.PaymentOrder) func(*entsql.Selector) {
	before, err := json.Marshal(o.ProviderSnapshot)
	return func(sel *entsql.Selector) {
		if err != nil {
			sel.Where(entsql.False())
			return
		}
		if sel.Dialect() == dialect.SQLite {
			sel.Where(entsql.P(func(b *entsql.Builder) {
				b.WriteString("CAST(").Ident(sel.C(paymentorder.FieldProviderSnapshot)).WriteString(" AS TEXT) = ").Arg(string(before))
			}))
		} else {
			sel.Where(entsql.EQ(sel.C(paymentorder.FieldProviderSnapshot), string(before)))
		}
	}
}

// PaymentOrderRefundReconciliationPending is a public review signal, independent
// of order/refund status and of the confirmed refunded amount (which may be zero).
func PaymentOrderRefundReconciliationPending(o *dbent.PaymentOrder) bool {
	return gelvRefundHeld(o) || dfyHeld(o)
}

func requireProviderFulfillmentEvidence(o *dbent.PaymentOrder) error {
	if err := requireDFYEvidence(o); err != nil {
		return err
	}
	return requireGelvFulfillmentEvidence(o)
}

type paymentRedeemGuardKey struct{}
type paymentRedeemGuard struct {
	OrderID      int64
	LeaseVersion time.Time
}

// Guard payment redemption in the same transaction that consumes its code and
// credits balance. Refund reconciliation locks this same payment row.
func lockPaymentRedemptionGuard(ctx context.Context, tx *dbent.Tx, client *dbent.Client, userID int64, code string) error {
	guard, ok := ctx.Value(paymentRedeemGuardKey{}).(paymentRedeemGuard)
	if !ok {
		// Payment-generated codes may be visible in a user's history. Only the
		// payment fulfillment path may consume them: it holds the order lease,
		// verifies its owner/refund state, and uses principal excluding gifts.
		backedByPayment, err := tx.PaymentOrder.Query().Where(paymentorder.RechargeCodeEQ(code)).Exist(ctx)
		if err != nil {
			return infraerrors.ServiceUnavailable("PAYMENT_REDEMPTION_UNAVAILABLE", "cannot verify recharge code payment source")
		}
		if backedByPayment {
			return infraerrors.Conflict("PAYMENT_FULFILLMENT_REQUIRED", "payment recharge codes must be processed by payment fulfillment")
		}
		return nil
	}
	query := tx.PaymentOrder.Query().Where(paymentorder.IDEQ(guard.OrderID), paymentorder.UserIDEQ(userID), paymentorder.RechargeCodeEQ(code))
	if client.Driver().Dialect() == dialect.Postgres {
		query = query.ForUpdate()
	}
	order, err := query.Only(ctx)
	if err != nil {
		return infraerrors.Conflict("PAYMENT_REDEMPTION_CHANGED", "payment order cannot be locked for redemption")
	}
	if err := requireProviderFulfillmentEvidence(order); err != nil {
		return err
	}
	if order.OrderType != "balance" || order.Status != OrderStatusRecharging || !order.UpdatedAt.Equal(guard.LeaseVersion) {
		return infraerrors.Conflict("PAYMENT_REDEMPTION_CHANGED", "payment order was changed or refunded before redemption")
	}
	return nil
}
