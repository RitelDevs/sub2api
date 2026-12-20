package service

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type opsAvailabilityWalletFixture struct {
	AccountRepository
	accounts []Account
}

func (fixture *opsAvailabilityWalletFixture) ListOpsAccountsForStats(context.Context, string, *int64) ([]Account, error) {
	return fixture.accounts, nil
}

func TestOpsAccountAvailabilityAutoPauseOnExpiry(test *testing.T) {
	past, future := time.Now().Add(-time.Hour), time.Now().Add(time.Hour)
	group := &Group{ID: 42, Platform: PlatformOpenAI}
	fixture := &opsAvailabilityWalletFixture{accounts: []Account{
		{ID: 1, AutoPauseOnExpired: true, ExpiresAt: &past},
		{ID: 2, AutoPauseOnExpired: false, ExpiresAt: &past},
		{ID: 3, AutoPauseOnExpired: true, ExpiresAt: &future},
		{ID: 4, AutoPauseOnExpired: true},
	}}
	for index := range fixture.accounts {
		account := &fixture.accounts[index]
		account.Platform, account.Type, account.Status = PlatformOpenAI, AccountTypeOAuth, StatusActive
		account.Schedulable, account.Groups = true, []*Group{group}
	}
	service := &OpsService{accountRepo: fixture}
	platforms, groups, accounts, _, err := service.GetAccountAvailabilityStats(context.Background(), PlatformOpenAI, &group.ID)
	require.NoError(test, err)
	require.False(test, accounts[1].IsAvailable)
	require.True(test, accounts[2].IsAvailable)
	require.True(test, accounts[3].IsAvailable)
	require.True(test, accounts[4].IsAvailable)
	require.Equal(test, int64(3), platforms[PlatformOpenAI].AvailableCount)
	require.Equal(test, int64(3), groups[group.ID].AvailableCount)
	require.Equal(test, int64(4), groups[group.ID].TotalAccounts)
}

func TestOpsAccountAvailabilityWalletMarkers(test *testing.T) {
	past, future := time.Now().Add(-time.Hour), time.Now().Add(time.Hour)
	reason := string(OpenAIWalletExhaustedReason)
	fixture := &opsAvailabilityWalletFixture{accounts: []Account{
		{ID: 1, TempUnschedulableUntil: &future, TempUnschedulableReason: reason},
		{ID: 2, TempUnschedulableUntil: &past, TempUnschedulableReason: reason},
		{ID: 3, TempUnschedulableReason: reason},
		{ID: 4, TempUnschedulableUntil: &future, TempUnschedulableReason: "other: " + reason},
		{ID: 5, Status: StatusError, ErrorMessage: UpstreamBalanceExhaustedError},
		{ID: 6, ErrorMessage: UpstreamBalanceExhaustedError},
		{ID: 7, Status: StatusError, ErrorMessage: "Insufficient balance"},
		{ID: 8, Type: AccountTypeOAuth, TempUnschedulableUntil: &future, TempUnschedulableReason: reason},
		{ID: 9, Platform: PlatformAnthropic, TempUnschedulableUntil: &future, TempUnschedulableReason: reason},
		{ID: 10, Platform: PlatformAnthropic, Status: StatusError, ErrorMessage: UpstreamBalanceExhaustedError},
	}}
	for index := range fixture.accounts {
		account := &fixture.accounts[index]
		account.Schedulable = true
		if account.Platform == "" {
			account.Platform = PlatformOpenAI
		}
		if account.Type == "" {
			account.Type = AccountTypeAPIKey
		}
		if account.Status == "" {
			account.Status = StatusActive
		}
	}
	service := &OpsService{accountRepo: fixture}
	availability, err := service.GetAccountAvailability(context.Background(), "", nil)
	require.NoError(test, err)
	require.Len(test, availability.Accounts, len(fixture.accounts))
	for id, account := range availability.Accounts {
		require.Equal(test, id == 1 || id == 5 || id == 10, account.WalletExhausted, "account %d", id)
	}
	require.False(test, availability.Accounts[1].IsAvailable)
	require.True(test, availability.Accounts[2].IsAvailable)
	require.True(test, availability.Accounts[5].HasError)
	encoded, err := json.Marshal(availability.Accounts)
	require.NoError(test, err)
	require.NotContains(test, string(encoded), reason)
	require.NotContains(test, string(encoded), "WalletExhausted")
	require.NotContains(test, string(encoded), "wallet_exhausted")
}
