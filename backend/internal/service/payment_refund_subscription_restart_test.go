//go:build unit

package service

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

// PrepareRefund uses the normal active-subscription lookup. Holds and releases
// go through the payment service's own transaction, observed via separate reads.
type refundSubscriptionLookup struct {
	UserSubscriptionRepository
	client *dbent.Client
}

func (r refundSubscriptionLookup) GetActiveByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (*UserSubscription, error) {
	row, err := r.client.UserSubscription.Query().Where(usersubscription.UserIDEQ(userID),
		usersubscription.GroupIDEQ(groupID), usersubscription.StatusEQ(SubscriptionStatusActive),
		usersubscription.ExpiresAtGT(time.Now())).Only(ctx)
	if err != nil {
		return nil, err
	}
	return &UserSubscription{ID: row.ID, UserID: userID, GroupID: groupID, Status: row.Status, ExpiresAt: row.ExpiresAt}, nil
}

func TestRefundSubscriptionRevocationAfterDenial(t *testing.T) {
	for _, tc := range []struct {
		name          string
		initialStatus string
		replacement   bool
	}{
		{"immediate", payment.ProviderStatusFailed, false},
		{"pending_then_denied_after_restart", payment.ProviderStatusPending, false},
		{"replacement_after_revocation", payment.ProviderStatusPending, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			dsn := filepath.Join(t.TempDir(), "payments.sqlite") + "?_pragma=foreign_keys(1)"
			openDB := func() (*dbent.Client, *sql.DB) {
				db, err := sql.Open("sqlite", dsn)
				require.NoError(t, err)
				return dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))), db
			}
			client, db := openDB()
			t.Cleanup(func() { _ = client.Close() })
			require.NoError(t, client.Schema.Create(ctx))
			_, err := db.ExecContext(ctx, `CREATE UNIQUE INDEX user_subscriptions_user_group_unique_active ON user_subscriptions(user_id,group_id) WHERE deleted_at IS NULL`)
			require.NoError(t, err)
			_, err = db.ExecContext(ctx, `CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_audit_logs_order_action_uniq ON payment_audit_logs(order_id,action)`)
			require.NoError(t, err)
			order := createCompletedRefundableOrderForTest(t, ctx, client, "subscription-revoke")
			group, err := client.Group.Create().SetName("subscription-revoke").Save(ctx)
			require.NoError(t, err)
			now := time.Now().UTC().Truncate(time.Microsecond)
			order, err = order.Update().SetCompletedAt(now).SetOrderType(payment.OrderTypeSubscription).SetSubscriptionGroupID(group.ID).SetSubscriptionDays(7).Save(ctx)
			require.NoError(t, err)
			original, err := client.UserSubscription.Create().SetUserID(order.UserID).SetGroupID(group.ID).
				SetStartsAt(now.Add(-24 * time.Hour)).SetExpiresAt(now.Add(3*time.Hour + 4*time.Minute)).
				SetStatus(SubscriptionStatusActive).SetDailyUsageUsd(7.5).Save(ctx)
			require.NoError(t, err)
			var submissions, queries int
			var issued payment.RefundRequest
			const providerRefundID = "rf_subscription"
			provider := &restartRefundProvider{
				refund: func(req payment.RefundRequest) (*payment.RefundResponse, error) {
					submissions++
					issued = req
					require.NotEmpty(t, req.AttemptID)
					_, err := client.UserSubscription.Get(ctx, original.ID)
					require.True(t, dbent.IsNotFound(err), "subscription should be revoked before provider submission")
					row, err := client.UserSubscription.Get(mixins.SkipSoftDelete(ctx), original.ID)
					require.NoError(t, err)
					require.NotNil(t, row.DeletedAt)
					return &payment.RefundResponse{RefundID: providerRefundID, Status: tc.initialStatus}, nil
				},
				query: func(req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
					queries++
					require.Equal(t, issued.AttemptID, req.AttemptID)
					require.Equal(t, providerRefundID, req.RefundID)
					return &payment.RefundResponse{RefundID: providerRefundID, Status: payment.ProviderStatusFailed}, nil
				},
			}
			t.Cleanup(replacePaymentProviderFactoryForTest(t, provider))
			service := func() *PaymentService {
				return &PaymentService{entClient: client, loadBalancer: &captureLoadBalancer{},
					subscriptionSvc: &SubscriptionService{entClient: client, userSubRepo: refundSubscriptionLookup{client: client}}}
			}
			svc := service()
			plan, early, err := svc.PrepareRefund(ctx, order.ID, 0, "revoked subscription", false, true)
			require.NoError(t, err)
			require.Nil(t, early)
			require.Equal(t, original.ID, plan.SubscriptionID)
			result, err := svc.ExecuteRefund(ctx, plan)
			require.NoError(t, err)
			require.NotNil(t, result)
			require.False(t, result.Success)

			// Discard the original connection and service before recovery or duplicate delivery.
			require.NoError(t, client.Close())
			client, _ = openDB()
			svc = service()
			wantStatus := OrderStatusCompleted
			if tc.initialStatus == payment.ProviderStatusPending {
				require.Equal(t, OrderStatusRefundPending, client.PaymentOrder.GetX(ctx, order.ID).Status)
				if tc.replacement {
					replacement := client.UserSubscription.Create().SetUserID(order.UserID).SetGroupID(group.ID).
						SetStartsAt(now).SetExpiresAt(now.AddDate(0, 0, 30)).SaveX(ctx)
					result, err := svc.QueryAndFinalizeRefund(ctx, order.ID)
					require.True(t, err != nil || result != nil && !result.Success)
					visible, err := client.UserSubscription.Query().Only(ctx)
					require.NoError(t, err)
					require.Equal(t, replacement.ID, visible.ID)
					require.True(t, replacement.ExpiresAt.Equal(visible.ExpiresAt))
					tombstone := client.UserSubscription.GetX(mixins.SkipSoftDelete(ctx), original.ID)
					require.NotNil(t, tombstone.DeletedAt)
					require.Equal(t, OrderStatusRefundPending, client.PaymentOrder.GetX(ctx, order.ID).Status)
					require.Equal(t, 1, queries)
					require.Equal(t, 1, submissions)
					return
				}
				result, err = svc.QueryAndFinalizeRefund(ctx, order.ID)
				require.NoError(t, err)
				require.NotNil(t, result)
				require.False(t, result.Success)
				require.Equal(t, 1, queries)
				wantStatus = OrderStatusRefundFailed
			}
			require.Equal(t, wantStatus, client.PaymentOrder.GetX(ctx, order.ID).Status)
			restored := client.UserSubscription.Query().OnlyX(ctx)
			require.Equal(t, original.ID, restored.ID)
			require.Equal(t, original.Status, restored.Status)
			require.True(t, original.ExpiresAt.Equal(restored.ExpiresAt))
			require.Equal(t, original.DailyUsageUsd, restored.DailyUsageUsd)
			require.Nil(t, restored.DeletedAt)

			priorQueries := queries
			_, err = service().QueryAndFinalizeRefund(ctx, order.ID)
			require.Error(t, err)
			require.Equal(t, priorQueries, queries)
			require.Equal(t, 1, submissions)
			afterDuplicate := client.UserSubscription.Query().OnlyX(ctx)
			require.Equal(t, restored.ID, afterDuplicate.ID)
			require.True(t, restored.UpdatedAt.Equal(afterDuplicate.UpdatedAt))
			require.True(t, restored.ExpiresAt.Equal(afterDuplicate.ExpiresAt))
		})
	}
}
