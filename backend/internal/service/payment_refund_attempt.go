package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/servertiming"
)

// The action uniquely identifies one attempt under the existing (order_id, action)
// index. Each terminal attempt retains its own reference and entitlement receipt.
const refundAttemptPrefix = "REFUND_ATTEMPT_"
const (
	refundPrepared    = "prepared"
	refundHeld        = "held"
	refundSubmitted   = "submitted"
	refundAccepted    = "accepted"
	refundRefused     = "refused"
	refundSettled     = "settled"
	refundCompensated = "compensated"
)

type refundAttempt struct {
	ID              string                   `json:"id"`
	Phase           string                   `json:"phase"`
	OriginalStatus  string                   `json:"originalStatus"`
	InstanceID      int64                    `json:"instanceId"`
	ProviderKey     string                   `json:"providerKey"`
	TradeNo         string                   `json:"tradeNo"`
	OutTradeNo      string                   `json:"outTradeNo"`
	Currency        string                   `json:"currency"`
	GatewayAmount   float64                  `json:"gatewayAmount"`
	RefundAmount    float64                  `json:"refundAmount"`
	Reason          string                   `json:"reason"`
	Force           bool                     `json:"force"`
	DeductionType   string                   `json:"deductionType"`
	BalanceToDeduct float64                  `json:"balanceToDeduct"`
	SubDaysToDeduct int                      `json:"subDaysToDeduct"`
	SubscriptionID  int64                    `json:"subscriptionId"`
	Receipt         refundEntitlementReceipt `json:"receipt"`
	RefundID        string                   `json:"refundId,omitempty"`
	FailureStatus   string                   `json:"failureStatus,omitempty"`
	order           *dbent.PaymentOrder
	log             *dbent.PaymentAuditLog
}

func refundNeedsReview(reason string) error {
	return infraerrors.Conflict("REFUND_RECONCILIATION_REQUIRED", reason)
}

func refundChanged() error {
	return infraerrors.Conflict("CONFLICT", "refund state changed; reload order")
}

func loadRefundAttempt(ctx context.Context, client *dbent.Client, o *dbent.PaymentOrder) (*refundAttempt, error) {
	row, err := client.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(o.ID, 10)), paymentauditlog.ActionHasPrefix(refundAttemptPrefix)).Order(dbent.Desc(paymentauditlog.FieldID)).First(ctx)
	if dbent.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	a := refundAttempt{order: o, log: row}
	if err := json.Unmarshal([]byte(row.Detail), &a); err != nil {
		return nil, fmt.Errorf("read refund attempt: %w", err)
	}
	if a.ID == "" || row.Action != refundAttemptPrefix+a.ID || a.TradeNo != o.PaymentTradeNo || a.OutTradeNo != o.OutTradeNo || a.Currency != PaymentOrderCurrency(o) {
		return nil, refundNeedsReview("refund attempt does not match order")
	}
	return &a, nil
}

func checkRefundStart(ctx context.Context, client *dbent.Client, o *dbent.PaymentOrder) error {
	a, err := loadRefundAttempt(ctx, client, o)
	if err != nil {
		return err
	}
	if a != nil {
		if a.Phase != refundCompensated {
			return refundNeedsReview("previous refund has not been compensated")
		}
		return nil
	}
	audit := client.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(o.ID, 10)))
	if o.Status != OrderStatusRefundFailed {
		ambiguous, err := audit.Where(paymentauditlog.ActionIn("REFUND_GATEWAY_FAILED", "REFUND_ROLLBACK_FAILED")).Exist(ctx)
		if err != nil {
			return err
		}
		if ambiguous {
			return refundNeedsReview("historical refund outcome requires provider verification")
		}
		return nil
	}
	// Older adapters could mark an unmatched or inconclusive provider query
	// failed. A historical local failure alone cannot authorize another send.
	return refundNeedsReview("historical failed refund requires provider verification")
}

// Acquire the writer lock without changing updated_at, then compare the two
// decoded instants. SQLite timestamp text can differ for the same instant.
func lockRefundOrderVersion(ctx context.Context, tx *dbent.Tx, order *dbent.PaymentOrder, expectedStatus string) error {
	result, err := tx.ExecContext(ctx, `UPDATE payment_orders SET status = status WHERE id = $1 AND status = $2`, order.ID, expectedStatus)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return refundChanged()
	}
	current, err := tx.PaymentOrder.Get(ctx, order.ID)
	if err != nil {
		return err
	}
	if !current.UpdatedAt.Equal(order.UpdatedAt) {
		return refundChanged()
	}
	return nil
}

func lockLegacyPendingRefund(ctx context.Context, tx *dbent.Tx, p *RefundPlan) error {
	if err := lockRefundOrderVersion(ctx, tx, p.Order, OrderStatusRefundPending); err != nil {
		return err
	}
	// A reply from an old query cannot be applied to a new durable attempt,
	// even if a later attempt has already re-entered REFUND_PENDING.
	tracked, err := tx.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(p.OrderID, 10)), paymentauditlog.ActionHasPrefix(refundAttemptPrefix)).Exist(ctx)
	if err != nil {
		return err
	}
	if tracked {
		return refundChanged()
	}
	return nil
}

func (s *PaymentService) beginRefundAttempt(ctx context.Context, p *RefundPlan) (*refundAttempt, error) {
	if !psSliceContains([]string{OrderStatusCompleted, OrderStatusRefundRequested, OrderStatusRefundFailed}, p.Order.Status) && !IsRefundableRestartHold(p.Order) {
		return nil, refundChanged()
	}
	a := &refundAttempt{
		order: p.Order, Phase: refundPrepared, OriginalStatus: p.Order.Status,
		TradeNo: p.Order.PaymentTradeNo, OutTradeNo: p.Order.OutTradeNo,
		Currency: PaymentOrderCurrency(p.Order), GatewayAmount: p.GatewayAmount,
		RefundAmount: p.RefundAmount, Reason: p.Reason, Force: p.Force,
		DeductionType: p.DeductionType, BalanceToDeduct: p.BalanceToDeduct,
		SubDaysToDeduct: p.SubDaysToDeduct, SubscriptionID: p.SubscriptionID,
	}
	if strings.TrimSpace(a.TradeNo) == "" {
		return nil, refundNeedsReview("original payment transaction reference is missing")
	}
	inst, err := s.getRefundOrderProviderInstance(ctx, p.Order)
	if err != nil {
		return nil, err
	}
	if inst == nil {
		return nil, refundNeedsReview("refund provider instance missing")
	}
	if !payment.CanSubmitRefund(inst.ProviderKey) {
		return nil, infraerrors.BadRequest("REFUND_DISABLED", "this provider does not accept refund submissions")
	}
	a.InstanceID, a.ProviderKey = inst.ID, inst.ProviderKey
	if _, err := s.verifiedRefundProvider(ctx, p.Order, inst); err != nil {
		return nil, err
	}
	var id [16]byte
	rand.Read(id[:])
	a.ID = hex.EncodeToString(id[:])
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err := lockRefundOrderVersion(ctx, tx, p.Order, p.Order.Status); err != nil {
		return nil, err
	}
	if err := tx.PaymentOrder.UpdateOneID(p.OrderID).SetStatus(OrderStatusRefunding).Exec(ctx); err != nil {
		return nil, err
	}
	if err := checkRefundStart(ctx, tx.Client(), p.Order); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(a)
	if err != nil {
		return nil, err
	}
	a.log, err = tx.PaymentAuditLog.Create().SetOrderID(strconv.FormatInt(p.OrderID, 10)).SetAction(refundAttemptPrefix + a.ID).SetDetail(string(raw)).SetOperator("admin").Save(ctx)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return a, nil
}

func (a *refundAttempt) plan() *RefundPlan {
	return &RefundPlan{
		OrderID: a.order.ID, Order: a.order, RefundAmount: a.RefundAmount, GatewayAmount: a.GatewayAmount,
		Reason: a.Reason, Force: a.Force, DeductBalance: a.DeductionType != payment.DeductionTypeNone,
		DeductionType: a.DeductionType, BalanceToDeduct: a.BalanceToDeduct,
		SubDaysToDeduct: a.SubDaysToDeduct, SubscriptionID: a.SubscriptionID,
	}
}

// Claim the exact attempt version before executing any financial mutation. Both
// writes roll back together, including failures to serialize or store a receipt.
func (s *PaymentService) advanceRefund(ctx context.Context, a *refundAttempt, phase string, apply func(context.Context, *dbent.Tx, *refundAttempt) error) error {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	ctx = dbent.NewTxContext(ctx, tx)
	next := *a
	next.Phase = phase
	n, err := tx.PaymentAuditLog.Update().Where(paymentauditlog.IDEQ(a.log.ID), paymentauditlog.DetailEQ(a.log.Detail)).SetDetail(phase).Save(ctx)
	if err != nil {
		return err
	}
	if n != 1 {
		return refundChanged()
	}
	if apply != nil {
		if err := apply(ctx, tx, &next); err != nil {
			return err
		}
	}
	raw, err := json.Marshal(&next)
	if err != nil {
		return err
	}
	next.log, err = tx.PaymentAuditLog.UpdateOneID(a.log.ID).SetDetail(string(raw)).Save(ctx)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	*a = next
	return nil
}

func (s *PaymentService) holdRefundAttempt(ctx context.Context, a *refundAttempt) error {
	if a.Phase != refundPrepared {
		return refundChanged()
	}
	p := a.plan()
	err := s.advanceRefund(ctx, a, refundHeld, func(ctx context.Context, tx *dbent.Tx, next *refundAttempt) error {
		receipt, err := s.holdRefundEntitlement(ctx, tx, p)
		if err == errRefundFromPriorTerm {
			// No hold or submission occurred. Close this attempt atomically
			// so retries cannot submit it and the order is not stranded.
			next.Phase = refundCompensated
			return tx.PaymentOrder.UpdateOneID(a.order.ID).Where(paymentorder.StatusEQ(OrderStatusRefunding)).
				SetStatus(a.OriginalStatus).Exec(ctx)
		}
		next.Receipt = receipt
		return err
	})
	if err != nil {
		return err
	}
	if a.Phase == refundCompensated {
		return refundNeedsReview(errRefundFromPriorTerm.Error())
	}
	s.invalidateRefundEntitlement(ctx, p, a.Receipt)
	return nil
}

func (s *PaymentService) attemptProvider(ctx context.Context, a *refundAttempt) (payment.Provider, error) {
	inst, err := s.getRefundOrderProviderInstance(ctx, a.order)
	if err != nil {
		return nil, err
	}
	if inst == nil || inst.ID != a.InstanceID || inst.ProviderKey != a.ProviderKey {
		return nil, refundNeedsReview("refund provider binding changed")
	}
	return s.verifiedRefundProvider(ctx, a.order, inst)
}

func (s *PaymentService) resumeRefundAttempt(ctx context.Context, a *refundAttempt) (*RefundResult, error) {
	if a.Phase == refundPrepared {
		if err := s.holdRefundAttempt(ctx, a); err != nil {
			return nil, err
		}
	}
	switch a.Phase {
	case refundHeld:
		if !a.Force && a.DeductionType == payment.DeductionTypeBalance && a.Receipt.BalanceDeducted < a.BalanceToDeduct {
			plan := a.plan()
			err := s.advanceRefund(ctx, a, refundCompensated, func(ctx context.Context, tx *dbent.Tx, _ *refundAttempt) error {
				if err := s.releaseRefundEntitlement(ctx, tx, plan, a.Receipt); err != nil {
					return err
				}
				return tx.PaymentOrder.UpdateOneID(a.order.ID).SetStatus(a.OriginalStatus).Exec(ctx)
			})
			if err != nil {
				return nil, err
			}
			s.invalidateRefundEntitlement(ctx, plan, a.Receipt)
			return &RefundResult{Warning: "user balance is insufficient for deduction, use force", RequireForce: true}, nil
		}
		prov, err := s.attemptProvider(ctx, a)
		if err != nil {
			return nil, err
		}
		// A crash after this commit may have sent the refund. Recovery must
		// only query the original reference, even if the submit response was lost.
		if err := s.advanceRefund(ctx, a, refundSubmitted, nil); err != nil {
			return nil, err
		}
		done := servertiming.ObserveDependency(ctx, "payment")
		resp, sendErr := prov.Refund(ctx, payment.RefundRequest{
			AttemptID: a.ID, TradeNo: a.TradeNo, OrderID: a.OutTradeNo,
			Currency: a.Currency, Amount: payment.FormatAmountForCurrency(a.GatewayAmount, a.Currency), Reason: a.Reason,
		})
		done()
		// A disconnected administrator cannot revoke a provider decision. Give its
		// receipt a bounded persistence window independent of the HTTP request.
		receiptCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer cancel()
		return s.recordRefundResponse(receiptCtx, a, resp, sendErr, true)
	case refundSubmitted:
		prov, err := s.attemptProvider(ctx, a)
		if err != nil {
			return nil, err
		}
		qp, ok := prov.(payment.RefundQueryProvider)
		if !ok {
			return nil, infraerrors.BadRequest("REFUND_QUERY_UNSUPPORTED", "this payment provider does not support refund status query; please verify manually")
		}
		done := servertiming.ObserveDependency(ctx, "payment")
		resp, queryErr := qp.QueryRefund(ctx, payment.RefundQueryRequest{
			AttemptID: a.ID, TradeNo: a.TradeNo, OrderID: a.OutTradeNo, RefundID: a.RefundID,
			Currency: a.Currency, Amount: payment.FormatAmountForCurrency(a.GatewayAmount, a.Currency), RequestedAt: a.log.CreatedAt,
		})
		done()
		if queryErr != nil {
			return nil, fmt.Errorf("query refund: %w", queryErr)
		}
		return s.recordRefundResponse(ctx, a, resp, nil, false)
	case refundAccepted, refundRefused:
		return s.settleRefundAttempt(ctx, a)
	default:
		return nil, refundNeedsReview("refund attempt is not recoverable in this state")
	}
}

func (s *PaymentService) recordRefundResponse(ctx context.Context, a *refundAttempt, resp *payment.RefundResponse, callErr error, submittedNow bool) (*RefundResult, error) {
	status := ""
	id := refundResponseID(resp)
	if a.RefundID != "" && a.RefundID != id {
		return nil, refundNeedsReview("provider refund reference changed")
	}
	if callErr == nil && resp != nil {
		status = strings.TrimSpace(resp.Status)
	}
	phase := refundSubmitted
	switch status {
	case payment.ProviderStatusSuccess, payment.ProviderStatusRefunded:
		phase = refundAccepted
	case payment.ProviderStatusFailed:
		phase = refundRefused
	}
	saveResponse := func(ctx context.Context, tx *dbent.Tx, next *refundAttempt) error {
		if id != "" {
			next.RefundID = id
		}
		if phase == refundRefused {
			next.FailureStatus = OrderStatusRefundFailed
			if submittedNow {
				next.FailureStatus = a.OriginalStatus
			}
		}
		_, err := tx.PaymentOrder.UpdateOneID(a.order.ID).SetStatus(OrderStatusRefundPending).SetRefundAmount(a.RefundAmount).SetRefundReason(a.Reason).SetForceRefund(a.Force).Save(ctx)
		return err
	}
	err := s.advanceRefund(ctx, a, phase, saveResponse)
	// Another observer may have recorded the provider ID while this final
	// response was in flight. Merge only into the same still-submitted attempt.
	if phase != refundSubmitted && infraerrors.Reason(err) == "CONFLICT" {
		fresh, loadErr := loadRefundAttempt(ctx, s.entClient, a.order)
		if loadErr != nil {
			return nil, loadErr
		}
		if fresh != nil && fresh.ID == a.ID && fresh.Phase == refundSubmitted && (fresh.RefundID == "" || fresh.RefundID == id) {
			a = fresh
			err = s.advanceRefund(ctx, a, phase, saveResponse)
		}
	}
	if err != nil {
		return nil, err
	}
	if phase == refundSubmitted {
		return &RefundResult{Warning: "gateway refund is pending confirmation"}, nil
	}
	return s.settleRefundAttempt(ctx, a)
}

func (s *PaymentService) settleRefundAttempt(ctx context.Context, a *refundAttempt) (*RefundResult, error) {
	p := a.plan()
	p.BalanceToDeduct = a.Receipt.BalanceDeducted
	p.SubDaysToDeduct = a.Receipt.SubDaysDeducted
	p.deductionHeld = true
	var result *RefundResult
	if a.Phase == refundAccepted {
		err := s.advanceRefund(ctx, a, refundSettled, func(ctx context.Context, tx *dbent.Tx, _ *refundAttempt) error {
			var err error
			result, err = s.markRefundOkTx(ctx, tx.Client(), p)
			return err
		})
		return result, err
	}
	if a.Phase != refundRefused {
		return nil, refundChanged()
	}
	err := s.advanceRefund(ctx, a, refundCompensated, func(ctx context.Context, tx *dbent.Tx, _ *refundAttempt) error {
		if err := s.releaseRefundEntitlement(ctx, tx, p, a.Receipt); err != nil {
			return err
		}
		upd := tx.PaymentOrder.UpdateOneID(a.order.ID).SetStatus(a.FailureStatus)
		if a.FailureStatus == OrderStatusCompleted {
			upd.SetRefundAmount(0).ClearRefundReason().SetForceRefund(false)
		}
		if a.FailureStatus == OrderStatusRefundFailed {
			upd.SetFailedReason("gateway refund refused").SetFailedAt(time.Now())
		}
		if _, err := upd.Save(ctx); err != nil {
			return err
		}
		// Historical consumers look up this fixed action. The attempt row
		// retains the individual refusal even after multiple safe retries.
		action := "REFUND_GATEWAY_FAILED"
		if a.FailureStatus == OrderStatusRefundFailed {
			action = "REFUND_FAILED"
		}
		exists, err := tx.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDEQ(a.log.OrderID), paymentauditlog.ActionEQ(action)).Exist(ctx)
		if err != nil || exists {
			return err
		}
		return createPaymentAuditLogTx(ctx, tx.Client(), a.order.ID, action, map[string]any{"attemptID": a.ID, "refundID": a.RefundID, "detail": "gateway refund refused"})
	})
	if err != nil {
		return nil, err
	}
	s.invalidateRefundEntitlement(ctx, p, a.Receipt)
	return &RefundResult{Warning: "gateway refund refused; deduction restored"}, nil
}
