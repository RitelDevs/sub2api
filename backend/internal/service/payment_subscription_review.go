package service

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/redeemcode"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var errRestartReviewHeld = errors.New("paid subscription restart held for review")

type restartReview struct{ sub *UserSubscription }

func (*restartReview) Error() string { return "subscription changed since checkout" }

// PaymentRestartNeedsReview exposes only the reason for a hold, never the provider snapshot.
func PaymentRestartNeedsReview(o *dbent.PaymentOrder) bool {
	if o == nil {
		return false
	}
	held, _ := o.ProviderSnapshot["subscription_restart_review"].(bool)
	return held
}

// IsRefundableRestartHold identifies a paid subscription order held before any
// entitlement was granted so an administrator can refund it without deduction.
func IsRefundableRestartHold(o *dbent.PaymentOrder) bool {
	return o != nil && o.Status == OrderStatusFailed && o.PaidAt != nil && o.CompletedAt == nil && PaymentRestartNeedsReview(o)
}

// Called under the subscription row lock. A later extension may have added days
// without changing StartsAt, so check the other paid orders in this group too.
func checkPaymentRestart(ctx context.Context, client *dbent.Client, o *dbent.PaymentOrder, sub *UserSubscription) error {
	if !sub.ExpiresAt.After(time.Now()) {
		return nil
	}
	if sub.StartsAt.IsZero() || sub.StartsAt.After(o.CreatedAt) || o.CreatedAt.IsZero() {
		return &restartReview{sub}
	}
	latest, err := client.PaymentOrder.Query().Where(
		paymentorder.IDNEQ(o.ID), paymentorder.UserIDEQ(o.UserID), paymentorder.SubscriptionGroupIDEQ(sub.GroupID),
		paymentorder.CompletedAtNotNil(),
	).Order(dbent.Desc(paymentorder.FieldCompletedAt)).Select(paymentorder.FieldCompletedAt).First(ctx)
	if err != nil && !dbent.IsNotFound(err) {
		return err
	}
	if latest != nil && latest.CompletedAt.After(o.CreatedAt) {
		return &restartReview{sub}
	}
	// An assignment commits before rebates and completion. The note and its
	// matching audit survive a failure between those two commits.
	var ids []string
	for _, line := range strings.Split(sub.Notes, "\n") {
		id, ok := strings.CutPrefix(strings.TrimSpace(line), "payment order ")
		if !ok {
			continue
		}
		if _, err := strconv.ParseInt(id, 10, 64); err == nil {
			ids = append(ids, id)
		}
	}
	if len(ids) > 0 {
		audit, err := client.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDIn(ids...), paymentauditlog.ActionEQ("SUBSCRIPTION_ASSIGNED")).Order(dbent.Desc(paymentauditlog.FieldCreatedAt)).Select(paymentauditlog.FieldCreatedAt).First(ctx)
		if err != nil && !dbent.IsNotFound(err) {
			return err
		}
		if audit != nil && audit.CreatedAt.After(o.CreatedAt) {
			return &restartReview{sub}
		}
	}
	redeemed, err := client.RedeemCode.Query().Where(
		redeemcode.UsedByEQ(o.UserID),
		redeemcode.GroupIDEQ(sub.GroupID),
		redeemcode.TypeEQ(RedeemTypeSubscription),
		redeemcode.ValidityDaysGTE(0),
		redeemcode.UsedAtGT(o.CreatedAt),
	).Exist(ctx)
	if err != nil {
		return err
	}
	if redeemed {
		return &restartReview{sub}
	}
	return nil
}

func holdPaymentRestart(ctx context.Context, tx *dbent.Tx, o *dbent.PaymentOrder, sub *UserSubscription) error {
	snapshot := make(map[string]any, len(o.ProviderSnapshot)+2)
	for k, v := range o.ProviderSnapshot {
		snapshot[k] = v
	}
	snapshot["payment_review_required"] = true
	snapshot["subscription_restart_review"] = true
	n, err := tx.PaymentOrder.Update().Where(paymentorder.IDEQ(o.ID), paymentorder.StatusEQ(OrderStatusRecharging),
		paymentorder.PaidAtNotNil(), paymentorder.UpdatedAtEQ(o.UpdatedAt)).
		SetStatus(OrderStatusFailed).SetFailedAt(time.Now()).SetFailedReason("付款已收到，订阅在下单后发生变化，请核对原单和当前权益后处理").SetProviderSnapshot(snapshot).Save(ctx)
	if err != nil {
		return err
	}
	if n != 1 {
		return infraerrors.Conflict("PAYMENT_REVIEW_CONFLICT", "order changed during subscription review")
	}
	detail, err := json.Marshal(map[string]any{"subscriptionID": sub.ID, "startsAt": sub.StartsAt, "expiresAt": sub.ExpiresAt, "orderCreatedAt": o.CreatedAt, "renewalMode": o.SubscriptionRenewalMode, "days": o.SubscriptionDays})
	if err != nil {
		return err
	}
	if err = tx.PaymentAuditLog.Create().SetOrderID(strconv.FormatInt(o.ID, 10)).SetAction("SUBSCRIPTION_RESTART_REVIEW").SetOperator("system").SetDetail(string(detail)).Exec(ctx); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	return errRestartReviewHeld
}
