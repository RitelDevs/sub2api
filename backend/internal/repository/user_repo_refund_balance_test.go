//go:build unit

package repository

import (
	"testing"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestReturnHeldRefundBalancePreservesSpendingAndTotalRecharged(t *testing.T) {
	ctx := t.Context()
	repo, client := newUserEntRepo(t)
	wallet, err := client.User.Create().SetEmail("refund-hold@example.com").SetPasswordHash("hash").
		SetBalance(-30).SetTotalRecharged(100).Save(ctx)
	require.NoError(t, err)

	// Spending after the hold put the wallet into debt. Return the held 20 to
	// the *current* balance, even when it cannot clear the entire deficit.
	for _, commit := range []bool{false, true} {
		tx, err := client.Tx(ctx)
		require.NoError(t, err)
		require.NoError(t, repo.ReturnHeldRefundBalance(dbent.NewTxContext(ctx, tx), wallet.ID, 20))
		wantBalance := -30.0
		if commit {
			require.NoError(t, tx.Commit())
			wantBalance = -10
		} else {
			require.NoError(t, tx.Rollback())
		}
		readback, err := client.User.Get(ctx, wallet.ID)
		require.NoError(t, err)
		require.Equal(t, wantBalance, readback.Balance)
		require.Equal(t, 100.0, readback.TotalRecharged)
	}
}
