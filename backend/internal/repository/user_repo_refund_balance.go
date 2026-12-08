package repository

import (
	"context"

	"github.com/Wei-Shaw/sub2api/ent/user"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// ReturnHeldRefundBalance credits the amount in the refund receipt to the
// current balance. Only actual recharges count towards total_recharged.
func (r *userRepository) ReturnHeldRefundBalance(ctx context.Context, userID int64, amount float64) error {
	n, err := clientFromContext(ctx, r.client).User.Update().
		Where(user.IDEQ(userID), user.DeletedAtIsNil()).
		AddBalance(amount).
		Save(ctx)
	if err != nil {
		return err
	}
	if n == 0 {
		return service.ErrUserNotFound
	}
	return nil
}
