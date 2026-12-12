package service

import (
	"context"
	"errors"
	"math"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

func (s *PaymentService) holdRefundBalance(ctx context.Context, tx *dbent.Tx, p *RefundPlan) (float64, error) {
	if p.BalanceToDeduct == 0 {
		return 0, nil
	}
	if p.BalanceToDeduct < 0 || math.IsInf(p.BalanceToDeduct, 0) || math.IsNaN(p.BalanceToDeduct) {
		return 0, errors.New("invalid refund balance hold amount")
	}
	ctx = dbent.NewTxContext(ctx, tx)
	if repo, ok := s.userRepo.(interface {
		DeductRefundBalance(context.Context, int64, float64, bool) (float64, error)
	}); ok {
		return repo.DeductRefundBalance(ctx, p.Order.UserID, p.BalanceToDeduct, p.Force)
	}
	return s.deductAvailableBalance(ctx, p.Order.UserID, p.BalanceToDeduct)
}

func (s *PaymentService) releaseRefundBalance(ctx context.Context, tx *dbent.Tx, p *RefundPlan, amount float64) error {
	repo, ok := s.userRepo.(interface {
		ReturnHeldRefundBalance(context.Context, int64, float64) error
	})
	if !ok {
		return errors.New("user repository does not support returning a refund balance hold")
	}
	return repo.ReturnHeldRefundBalance(dbent.NewTxContext(ctx, tx), p.Order.UserID, amount)
}
