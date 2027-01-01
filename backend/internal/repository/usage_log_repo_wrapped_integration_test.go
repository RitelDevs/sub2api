//go:build integration

package repository

import (
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestAnnualWrappedCalendarAndCharges(t *testing.T) {
	ctx := t.Context()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	user := mustCreateUser(t, client, &service.User{})
	other := mustCreateUser(t, client, &service.User{})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID})
	key2 := mustCreateApiKey(t, client, &service.APIKey{UserID: other.ID})
	account := mustCreateAccount(t, client, &service.Account{Name: "wrapped"})
	_, err := tx.ExecContext(ctx, `SET LOCAL TIME ZONE 'America/Los_Angeles'`)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_logs(user_id,api_key_id,account_id,request_id,model,requested_model,created_at,input_tokens,cache_read_tokens,output_tokens,cache_creation_tokens,image_count,video_count,billing_type,actual_cost,total_cost) VALUES
 ($1,$2,$3,'before','ignore',NULL,'2025-12-31 15:59:59.999999Z',999,0,0,0,0,0,0,10,70),
 ($1,$2,$3,'first','private',' alpha ','2025-12-31 16:00:00Z',10,60,10,20,0,0,0,1.125,4),
 ($1,$2,$3,'plan','beta',NULL,'2026-01-01 16:00:00Z',50,0,0,0,0,0,1,2,5),
 ($1,$2,$3,'free','beta',NULL,'2026-01-02 16:00:00Z',10,0,0,0,0,0,0,0,0),
 ($1,$2,$3,'empty','ignore',NULL,'2026-01-03 16:00:00Z',0,0,0,0,0,0,0,0,0),
 ($1,$2,$3,'free-image','art',NULL,'2026-01-31 16:00:00Z',0,0,0,0,2,0,0,0,0),
 ($1,$2,$3,'free-video','art',NULL,'2026-02-01 12:00:00Z',0,0,0,0,0,1,0,0,0),
 ($1,$2,$3,'team','beta',NULL,'2026-01-02 12:00:00Z',0,0,0,0,0,0,0,0.25,1),
 ($1,$2,$3,'legacy','beta',NULL,'2026-01-02 13:00:00Z',0,0,0,0,0,0,0,0.50,2),
 ($1,$2,$3,'historic','alpha',NULL,'2026-12-31 15:59:59.999999Z',20,0,0,0,0,0,0,3,6),
 ($1,$2,$3,'after','ignore',NULL,'2026-12-31 16:00:00Z',999,0,0,0,0,0,0,20,80),
 ($4,$5,$3,'first','other',NULL,'2026-01-01 00:00:00Z',999,0,0,0,0,0,0,40,100)`, user.ID, key.ID, account.ID, other.ID, key2.ID)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_billing_quotes(request_id,api_key_id,request_fingerprint,quoted_actual_cost,canonical_actual_cost,debited_user_id,wallet_debit) VALUES
 ('first',$1,'a',1.125,1.125,$2,1.125),('first',$3,'b',40,40,$4,40),('plan',$1,'c',2,2,NULL,NULL),('historic',$1,'d',3,3,$4,3)`, key.ID, user.ID, key2.ID, other.ID)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, `WITH team AS (INSERT INTO teams(name,owner_user_id) VALUES ('wrapped',$1) RETURNING id)
 INSERT INTO usage_billing_quotes(request_id,api_key_id,request_fingerprint,quoted_actual_cost,canonical_actual_cost,debited_team_id,wallet_debit)
 SELECT 'team',$2,'team',0.25,0.25,team.id,0.25 FROM team`, user.ID, key.ID)
	require.NoError(t, err)
	// Refunds of top-ups do not undo request usage or modify a historical debit receipt.
	_, err = tx.ExecContext(ctx, `INSERT INTO payment_orders(user_id,amount,pay_amount,status,refund_amount,refund_at,expires_at) VALUES ($1,50,50,'REFUNDED',50,'2026-05-10','2026-05-11')`, user.ID)
	require.NoError(t, err)
	loc, err := time.LoadLocation("Asia/Shanghai")
	require.NoError(t, err)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, loc)
	w, err := repo.GetUserAnnualWrapped(ctx, user.ID, 2026, start.UTC(), start.AddDate(1, 0, 0).UTC(), loc.String())
	require.NoError(t, err)
	t.Logf("summary %+v", w.Summary)
	require.Equal(t, int64(8), w.Summary.Requests)
	require.Equal(t, int64(180), w.Summary.TotalTokens)
	require.Equal(t, int64(2), w.Summary.ImageCount)
	require.Equal(t, int64(1), w.Summary.VideoCount)
	require.Equal(t, 5, w.Summary.ActiveDays)
	require.Equal(t, 3, w.Summary.LongestStreak)
	require.NotNil(t, w.Summary.FirstRequestAt)
	require.NotNil(t, w.Summary.PeakDay)
	require.Equal(t, "2025-12-31T16:00:00Z", *w.Summary.FirstRequestAt)
	require.Equal(t, "2026-01-01", *w.Summary.PeakDay)
	require.Equal(t, 1, w.Summary.PeakMonth)
	require.Equal(t, 18.0, w.Summary.TotalCost)
	require.Equal(t, 6.875, w.Summary.ActualCost)
	require.Equal(t, 1.125, w.Summary.WalletDebit)
	require.Equal(t, 2.0, w.Summary.SubscriptionCost)
	require.Len(t, w.Monthly, 12)
	require.Equal(t, int64(2), w.Monthly[1].Requests)
	require.Equal(t, "art", w.Monthly[1].TopModel)
	require.Equal(t, 3.875, w.Monthly[0].ActualCost)
	require.Equal(t, 3.0, w.Monthly[11].ActualCost)
	require.Len(t, w.TopModels, 3)
	require.Equal(t, "alpha", w.TopModels[0].Model)
	require.Equal(t, 4.125, w.TopModels[0].ActualCost)
	require.Equal(t, 66.7, w.TopModels[0].Share)
	empty, err := repo.GetUserAnnualWrapped(ctx, user.ID, 2024, start.AddDate(-2, 0, 0).UTC(), start.AddDate(-1, 0, 0).UTC(), loc.String())
	require.NoError(t, err)
	require.Zero(t, empty.Summary)
	require.Len(t, empty.Monthly, 12)
	require.NotNil(t, empty.TopModels)
	require.Empty(t, empty.TopModels)
}

func TestAnnualWrappedWideTokens(t *testing.T) {
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	u := mustCreateUser(t, client, &service.User{})
	k := mustCreateApiKey(t, client, &service.APIKey{UserID: u.ID})
	a := mustCreateAccount(t, client, &service.Account{Name: "wrapped-wide"})
	start := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC)
	_, err := tx.ExecContext(t.Context(), `INSERT INTO usage_logs(user_id,api_key_id,account_id,request_id,model,created_at,input_tokens,cache_read_tokens) VALUES ($1,$2,$3,'large','large','2024-02-29 20:00Z',2000000000,300000000)`, u.ID, k.ID, a.ID)
	require.NoError(t, err)
	w, err := repo.GetUserAnnualWrapped(t.Context(), u.ID, 2024, start, start.AddDate(1, 0, 0), "UTC")
	require.NoError(t, err)
	require.Equal(t, int64(2300000000), w.Monthly[1].Tokens)
	require.Equal(t, int64(2300000000), w.Summary.TotalTokens)
}

func TestAnnualWrappedMediaOnlyYear(t *testing.T) {
	tx := testEntTx(t)
	client := tx.Client()
	u := mustCreateUser(t, client, &service.User{})
	k := mustCreateApiKey(t, client, &service.APIKey{UserID: u.ID})
	a := mustCreateAccount(t, client, &service.Account{Name: "wrapped-media"})
	_, err := tx.ExecContext(t.Context(), `INSERT INTO usage_logs(user_id,api_key_id,account_id,request_id,model,created_at,image_output_tokens,actual_cost,total_cost) VALUES
	 ($1,$2,$3,'free','art','2025-06-01',900,0,0),
	 ($1,$2,$3,'discounted','art','2025-06-01',0,0,8),
	 ($1,$2,$3,'paid','video','2025-06-01',0,1,2)`, u.ID, k.ID, a.ID)
	require.NoError(t, err)
	start := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	w, err := newUsageLogRepositoryWithSQL(client, tx).GetUserAnnualWrapped(t.Context(), u.ID, 2025, start, start.AddDate(1, 0, 0), "UTC")
	require.NoError(t, err)
	require.Equal(t, int64(3), w.Summary.Requests)
	require.Zero(t, w.Summary.TotalTokens) // Independent image tokens are not a fifth text bucket.
	require.Zero(t, w.Summary.PeakMonth)
	require.Zero(t, w.Summary.WalletDebit)
	require.Equal(t, 1.0, w.Summary.ActualCost)
	require.Equal(t, 10.0, w.Summary.TotalCost)
	require.Equal(t, "art", w.Monthly[5].TopModel)
	require.Equal(t, int64(2), w.TopModels[0].Requests)
}
