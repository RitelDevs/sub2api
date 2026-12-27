package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/payment"
)

// The refund attempt persists this receipt in the transaction that makes the deduction.
// Revocation retains the original expiry on the tombstone; shortening changes only expiry.
type refundEntitlementReceipt struct {
	BalanceDeducted float64                 `json:"balanceDeducted,omitempty"`
	SubDaysDeducted int                     `json:"subDaysDeducted,omitempty"`
	Subscription    *refundSubscriptionHold `json:"subscription,omitempty"`
}

var errRefundFromPriorTerm = errors.New("cannot confirm the current subscription term belongs to this order")

type refundSubscriptionHold struct {
	OriginalStart  *time.Time `json:"originalStart,omitempty"`
	ID             int64      `json:"id"`
	GroupID        int64      `json:"groupID"`
	OriginalStatus string     `json:"originalStatus"`
	OriginalExpiry time.Time  `json:"originalExpiry"`
	HeldExpiry     time.Time  `json:"heldExpiry"`
	RevokedAt      *time.Time `json:"revokedAt,omitempty"`
}

func (s *PaymentService) holdRefundEntitlement(ctx context.Context, tx *dbent.Tx, p *RefundPlan) (refundEntitlementReceipt, error) {
	var receipt refundEntitlementReceipt
	switch p.DeductionType {
	case payment.DeductionTypeBalance:
		amount, err := s.holdRefundBalance(ctx, tx, p)
		receipt.BalanceDeducted = amount
		return receipt, err
	case payment.DeductionTypeSubscription:
		if p.SubscriptionID == 0 || p.SubDaysToDeduct == 0 {
			return receipt, nil // Forced refund with no subscription to deduct.
		}
	default:
		return receipt, nil
	}
	if p.Order.SubscriptionGroupID == nil || p.SubDaysToDeduct < 0 {
		return receipt, errors.New("invalid refund subscription target")
	}
	sub, err := tx.UserSubscription.Query().Where(usersubscription.IDEQ(p.SubscriptionID),
		usersubscription.UserIDEQ(p.Order.UserID), usersubscription.GroupIDEQ(*p.Order.SubscriptionGroupID)).Only(ctx)
	if err != nil {
		return receipt, fmt.Errorf("load subscription for refund: %w", err)
	}
	now := time.Now().UTC().Truncate(time.Microsecond) // Match PostgreSQL timestamptz precision.
	if sub.Status != SubscriptionStatusActive || !sub.ExpiresAt.After(now) {
		return receipt, errors.New("subscription is no longer active for refund")
	}
	// The active row can be reused after expiry or an explicit restart.
	// Recheck inside the deduction transaction, even after a successful prepare.
	if p.Order.CompletedAt == nil || sub.StartsAt.After(*p.Order.CompletedAt) {
		return receipt, errRefundFromPriorTerm
	}
	days := min(p.SubDaysToDeduct, MaxValidityDays)
	hold := &refundSubscriptionHold{ID: sub.ID, GroupID: sub.GroupID, OriginalStatus: sub.Status,
		OriginalStart: &sub.StartsAt, OriginalExpiry: sub.ExpiresAt}
	update := refundSubscriptionUpdate(tx, sub).Where(usersubscription.DeletedAtIsNil())
	hold.HeldExpiry = sub.ExpiresAt.AddDate(0, 0, -days)
	if hold.HeldExpiry.After(now) {
		update.SetExpiresAt(hold.HeldExpiry)
	} else {
		hold.HeldExpiry = sub.ExpiresAt
		hold.RevokedAt = &now
		update.SetDeletedAt(now)
	}
	if err := applyRefundSubscriptionUpdate(ctx, update); err != nil {
		return receipt, err
	}
	return refundEntitlementReceipt{SubDaysDeducted: days, Subscription: hold}, nil
}

// Order-level CAS in the caller's transaction ensures each hold is released once.
func (s *PaymentService) releaseRefundEntitlement(ctx context.Context, tx *dbent.Tx, p *RefundPlan, r refundEntitlementReceipt) error {
	if r.BalanceDeducted > 0 {
		if p.DeductionType != payment.DeductionTypeBalance || r.Subscription != nil || r.SubDaysDeducted != 0 {
			return errors.New("inconsistent refund balance receipt")
		}
		return s.releaseRefundBalance(ctx, tx, p, r.BalanceDeducted)
	}
	if r.SubDaysDeducted == 0 && r.Subscription == nil {
		return nil
	}
	hold := r.Subscription
	if p.DeductionType != payment.DeductionTypeSubscription || hold == nil || r.SubDaysDeducted <= 0 || hold.ID != p.SubscriptionID ||
		p.Order.SubscriptionGroupID == nil || hold.GroupID != *p.Order.SubscriptionGroupID || hold.OriginalStatus != SubscriptionStatusActive {
		return errors.New("inconsistent refund subscription receipt")
	}
	// Include the original row even when the refund revoked it. Never reassign days to another ID.
	sub, err := tx.UserSubscription.Query().Where(usersubscription.IDEQ(hold.ID), usersubscription.UserIDEQ(p.Order.UserID),
		usersubscription.GroupIDEQ(hold.GroupID)).Only(mixins.SkipSoftDelete(ctx))
	if err != nil {
		return fmt.Errorf("load held subscription: %w", err)
	}
	// An extension within the same term preserves StartsAt. A new term can
	// reuse both the row ID and the old expiry. Never add time across terms.
	if hold.OriginalStart != nil && !sub.StartsAt.Equal(*hold.OriginalStart) {
		return refundNeedsReview("subscription term changed while refund was pending")
	}
	if hold.OriginalStart == nil && !sub.ExpiresAt.Equal(hold.HeldExpiry) {
		return refundNeedsReview("legacy hold lacks a term start for the changed subscription")
	}
	update := refundSubscriptionUpdate(tx, sub)
	expiry := sub.ExpiresAt
	if hold.RevokedAt != nil {
		if sub.DeletedAt == nil || !sub.DeletedAt.Equal(*hold.RevokedAt) || !sub.ExpiresAt.Equal(hold.HeldExpiry) || !hold.HeldExpiry.Equal(hold.OriginalExpiry) {
			return errors.New("refund subscription revocation no longer matches the receipt")
		}
		replacement, err := tx.UserSubscription.Query().Where(usersubscription.UserIDEQ(sub.UserID), usersubscription.GroupIDEQ(sub.GroupID), usersubscription.DeletedAtIsNil()).Exist(ctx)
		if err != nil {
			return err
		}
		if replacement {
			return ErrSubscriptionRestoreConflict
		}
		// The partial unique index also arbitrates a concurrent replacement after this check.
		update.Where(usersubscription.DeletedAtEQ(*sub.DeletedAt)).ClearDeletedAt()
	} else {
		if sub.DeletedAt != nil || !hold.HeldExpiry.Before(hold.OriginalExpiry) {
			return errors.New("held subscription was revoked or its receipt is invalid")
		}
		// Add only the time that was taken. A renewal can have changed the expiry since the hold.
		expiry = sub.ExpiresAt.Add(hold.OriginalExpiry.Sub(hold.HeldExpiry))
		if expiry.After(MaxExpiresAt) {
			return errors.New("restoring refund subscription would exceed maximum expiry")
		}
		update.Where(usersubscription.DeletedAtIsNil()).SetExpiresAt(expiry)
	}
	now := time.Now()
	if sub.Status == SubscriptionStatusActive && !expiry.After(now) {
		update.SetStatus(SubscriptionStatusExpired)
	} else if sub.Status == SubscriptionStatusExpired && !sub.ExpiresAt.After(now) && expiry.After(now) {
		update.SetStatus(SubscriptionStatusActive)
	}
	return applyRefundSubscriptionUpdate(ctx, update)
}

func refundSubscriptionUpdate(tx *dbent.Tx, sub *dbent.UserSubscription) *dbent.UserSubscriptionUpdate {
	return tx.UserSubscription.Update().Where(usersubscription.IDEQ(sub.ID), usersubscription.UserIDEQ(sub.UserID),
		usersubscription.GroupIDEQ(sub.GroupID), usersubscription.StartsAtEQ(sub.StartsAt),
		usersubscription.ExpiresAtEQ(sub.ExpiresAt), usersubscription.StatusEQ(sub.Status))
}

func applyRefundSubscriptionUpdate(ctx context.Context, update *dbent.UserSubscriptionUpdate) error {
	n, err := update.Save(ctx)
	if err != nil {
		return err
	}
	if n != 1 {
		return errors.New("refund subscription changed concurrently")
	}
	return nil
}

func (s *PaymentService) invalidateRefundEntitlement(ctx context.Context, p *RefundPlan, r refundEntitlementReceipt) {
	if r.BalanceDeducted > 0 {
		s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
	}
	if r.Subscription != nil && s.subscriptionSvc != nil {
		if err := s.subscriptionSvc.invalidateSubscriptionCaches(p.Order.UserID, r.Subscription.GroupID); err != nil {
			slog.Error("invalidate refund subscription caches", "orderID", p.OrderID, "error", err)
		}
	}
}
