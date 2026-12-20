//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestListOpsAccountsForStatsProjectsAlertInputs(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newAccountRepositoryWithSQL(client, tx, nil)
	group := mustCreateGroup(t, client, &service.Group{Name: "ops-stats", Platform: service.PlatformOpenAI})
	other := mustCreateGroup(t, client, &service.Group{Name: "ops-stats-other", Platform: service.PlatformOpenAI})
	until := time.Now().UTC().Truncate(time.Second).Add(time.Hour)
	expired := until.Add(-2 * time.Hour)
	oauth := mustCreateAccount(t, client, &service.Account{Name: "stats-oauth", Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth})
	wallet := mustCreateAccount(t, client, &service.Account{
		Name: "stats-wallet", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
		Credentials: map[string]any{"api_key": "not-for-ops"}, Extra: map[string]any{"private_fixture": true},
	})
	blocked := mustCreateAccount(t, client, &service.Account{
		Name: "stats-blocked", Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
		Status: service.StatusError, ErrorMessage: service.UpstreamBalanceExhaustedError,
	})
	deleted := mustCreateAccount(t, client, &service.Account{Name: "stats-deleted", Platform: service.PlatformOpenAI})
	outside := mustCreateAccount(t, client, &service.Account{Name: "stats-outside", Platform: service.PlatformOpenAI})
	for _, account := range []*service.Account{oauth, wallet, blocked, deleted} {
		mustBindAccountToGroup(t, client, account.ID, group.ID, 1)
	}
	mustBindAccountToGroup(t, client, wallet.ID, other.ID, 2)
	mustBindAccountToGroup(t, client, outside.ID, other.ID, 1)
	require.NoError(t, client.Account.UpdateOneID(wallet.ID).
		SetTempUnschedulableUntil(until).
		SetTempUnschedulableReason(string(service.OpenAIWalletExhaustedReason)).
		SetExpiresAt(expired).SetAutoPauseOnExpired(true).Exec(ctx))
	require.NoError(t, client.Account.UpdateOneID(deleted.ID).SetDeletedAt(expired).Exec(ctx))

	rows, err := repo.ListOpsAccountsForStats(ctx, service.PlatformOpenAI, &group.ID)
	require.NoError(t, err)
	require.Len(t, rows, 3)
	require.Equal(t, oauth.ID, rows[0].ID)
	require.Equal(t, service.AccountTypeOAuth, rows[0].Type)
	require.Equal(t, wallet.ID, rows[1].ID)
	require.Equal(t, service.AccountTypeAPIKey, rows[1].Type)
	require.ElementsMatch(t, []int64{group.ID, other.ID}, rows[1].GroupIDs)
	require.Equal(t, string(service.OpenAIWalletExhaustedReason), rows[1].TempUnschedulableReason)
	require.NotNil(t, rows[1].TempUnschedulableUntil)
	require.True(t, rows[1].TempUnschedulableUntil.Equal(until))
	require.True(t, rows[1].AutoPauseOnExpired)
	require.NotNil(t, rows[1].ExpiresAt)
	require.True(t, rows[1].ExpiresAt.Equal(expired))
	require.Empty(t, rows[1].Credentials)
	require.Empty(t, rows[1].Extra)
	require.Equal(t, blocked.ID, rows[2].ID)
	require.Equal(t, service.UpstreamBalanceExhaustedError, rows[2].ErrorMessage)

	stats := service.NewOpsService(nil, nil, nil, repo, nil, nil, nil, nil, nil, nil, nil)
	availability, err := stats.GetAccountAvailability(ctx, service.PlatformOpenAI, &group.ID)
	require.NoError(t, err)
	require.Len(t, availability.Accounts, 3)
	require.Equal(t, service.AccountTypeOAuth, availability.Accounts[oauth.ID].AccountType)
	require.True(t, availability.Accounts[oauth.ID].IsAvailable)
	require.Equal(t, service.AccountTypeAPIKey, availability.Accounts[wallet.ID].AccountType)
	require.False(t, availability.Accounts[wallet.ID].IsAvailable)
	require.Equal(t, service.AccountTypeAPIKey, availability.Accounts[blocked.ID].AccountType)
	require.True(t, availability.Accounts[blocked.ID].HasError)
	forPlatform, err := repo.ListOpsAccountsForStats(ctx, service.PlatformAnthropic, &group.ID)
	require.NoError(t, err)
	require.Empty(t, forPlatform)
}
