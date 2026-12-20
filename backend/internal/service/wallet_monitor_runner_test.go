package service

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type walletRunnerRepo struct {
	*upstreamBillingProbeAccountRepo
	states  map[string]WalletMonitorState
	changes []WalletMonitorChange
	events  []WalletRiskEvent
}

func (repo *walletRunnerRepo) ListWalletMonitorAccounts(context.Context) ([]*Account, error) {
	repo.mu.Lock()
	defer repo.mu.Unlock()
	accounts := make([]*Account, 0, len(repo.accounts))
	for _, account := range repo.accounts {
		accounts = append(accounts, account)
	}
	return accounts, nil
}

func (repo *walletRunnerRepo) LoadWalletMonitorStates(_ context.Context, scopes []string) (map[string]WalletMonitorState, error) {
	repo.mu.Lock()
	defer repo.mu.Unlock()
	states := make(map[string]WalletMonitorState)
	for _, scope := range scopes {
		if state, found := repo.states[scope]; found {
			states[scope] = state
		}
	}
	return states, nil
}

func (repo *walletRunnerRepo) SaveWalletMonitor(_ context.Context, change WalletMonitorChange) (bool, error) {
	repo.mu.Lock()
	defer repo.mu.Unlock()
	if repo.states[change.Scope].Version != change.PreviousVersion {
		return false, nil
	}
	repo.states[change.Scope] = change.State
	repo.changes = append(repo.changes, change)
	if change.Event != nil {
		repo.events = append(repo.events, *change.Event)
	}
	return true, nil
}

func walletRunnerAccount(id int64, rateDue time.Time) *Account {
	rate := 1.25
	prior := rateDue.Add(-30 * time.Minute)
	return &Account{
		ID: id, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true,
		UpdatedAt: prior, Concurrency: 1, RateMultiplier: &rate,
		Credentials: map[string]any{"base_url": "https://wallet.invalid/v1", "api_key": fmt.Sprintf("synthetic-%d", id)},
		Extra: map[string]any{
			UpstreamBillingProbeEnabledExtraKey: true, AccountCostAutoSyncExtraKey: false, AccountCostMultiplierExtraKey: 0.31,
			UpstreamBillingProbeExtraKey: &UpstreamBillingProbeSnapshot{
				Status: UpstreamBillingProbeStatusOK, LastAttemptAt: prior, NextProbeAt: rateDue,
				Balance: &UpstreamBalanceSnapshot{
					Status: UpstreamBillingProbeStatusOK, ReceivedAt: &prior, LastAttemptAt: prior,
					Data: map[string]any{"mode": "unrestricted", "is_valid": true, "unit": "USD", "remaining": 25.0, "wallet_balance": 25.0},
				},
			},
		},
	}
}

func newWalletRunner(test *testing.T, now *time.Time, enrollments map[int64]WalletMonitorEnrollment, accounts ...*Account) (*UpstreamBillingProbeService, *walletRunnerRepo, *walletCollectorTransport) {
	test.Helper()
	repo := &walletRunnerRepo{
		upstreamBillingProbeAccountRepo: &upstreamBillingProbeAccountRepo{accounts: make(map[int64]*Account)},
		states:                          make(map[string]WalletMonitorState),
	}
	for _, account := range accounts {
		repo.accounts[account.ID] = account
	}
	transport := &walletCollectorTransport{routes: map[string]walletCollectorResponse{
		"/v1/sub2api/billing": {status: 200, body: `{"object":"sub2api.key_billing","schema_version":1,"billing_scope":"token","group_rate_multiplier":0.8,"resolved_rate_multiplier":0.8,"peak_rate_enabled":false,"effective_rate_multiplier":0.8,"observed_at":"2026-12-20T00:00:00Z"}`},
	}}
	probe := newUpstreamBillingProbeTestService(repo, transport, &upstreamBillingProbeSettingRepo{})
	test.Cleanup(probe.Stop)
	probe.now = func() time.Time { return *now }
	settings := &UpstreamBillingProbeSettings{Enabled: true, IntervalMinutes: 30, WalletMonitor: &WalletMonitorPolicy{Enabled: true, Accounts: enrollments}}
	require.NoError(test, probe.UpdateSettings(context.Background(), settings))
	return probe, repo, transport
}

func TestWalletMonitorRunnerSharedWallet(test *testing.T) {
	start := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC)
	now := start
	active, cold := walletRunnerAccount(101, start), walletRunnerAccount(102, start)
	probe, repo, transport := newWalletRunner(test, &now, map[int64]WalletMonitorEnrollment{
		active.ID: {Role: "active", VerifiedWallet: "wallet-A", AccountRevision: NewAPIAccountFingerprint(active)},
		cold.ID:   {Role: "cold", VerifiedWallet: "wallet-A", AccountRevision: NewAPIAccountFingerprint(cold)},
	}, active, cold)
	const price, wallet = "GET /v1/sub2api/billing", "GET /v1/usage"
	run := func(minutes, amount int, expected ...string) {
		test.Helper()
		now = start.Add(time.Duration(minutes) * time.Minute)
		transport.paths = nil
		response := walletCollectorResponse{status: 200, body: fmt.Sprintf(`{"mode":"unrestricted","isValid":true,"unit":"USD","balance":%d,"remaining":%d}`, amount, amount)}
		if amount == -1 {
			response = walletCollectorResponse{status: http.StatusTooManyRequests, retryAfter: "1200"}
		}
		transport.routes["/v1/usage"] = response
		require.NoError(test, probe.RunDue(context.Background()))
		require.ElementsMatch(test, expected, transport.paths, "minute %d", minutes)
	}
	run(0, 8, wallet, price, price)
	require.Len(test, repo.changes, 1)
	require.Len(test, repo.changes[0].Accounts, 2)
	require.Len(test, repo.events, 1)
	incident := repo.events[0].IncidentID
	require.NotEmpty(test, incident)
	for _, account := range repo.accounts {
		snapshot := decodeUpstreamBillingProbeSnapshot(account.Extra)
		require.NotNil(test, snapshot)
		require.Equal(test, UpstreamBillingProbeStatusOK, snapshot.Status)
		require.True(test, snapshot.NextProbeAt.Sub(start) >= 25*time.Minute && snapshot.NextProbeAt.Sub(start) <= 35*time.Minute)
	}
	run(0, 8)
	run(4, 8)
	run(5, 8, wallet)
	require.Len(test, repo.events, 1)
	run(10, 0, wallet)
	require.Len(test, repo.changes, 3)
	require.True(test, repo.changes[2].ConfirmedWalletEmpty(now))
	run(15, -1, wallet)
	require.Len(test, repo.changes, 4)
	limited := repo.changes[3]
	require.Equal(test, http.StatusTooManyRequests, limited.Balance.HTTPStatus)
	require.Equal(test, start.Add(35*time.Minute), limited.State.NotBefore)
	require.False(test, limited.State.Risk.Valid)
	require.True(test, limited.State.Depleted)
	require.False(test, limited.ConfirmedWalletEmpty(now))
	require.Len(test, repo.events, 2)
	run(34, 50)
	run(35, 50, wallet, price, price)
	require.Len(test, repo.changes, 5)
	recovered := repo.changes[4].State
	require.True(test, recovered.Risk.Valid)
	require.False(test, recovered.Depleted)
	require.Zero(test, recovered.Failures)
	require.True(test, recovered.NotBefore.IsZero())
	require.Equal(test, start.Add(50*time.Minute), recovered.NextAt)
	run(49, 50)
	run(50, 50, wallet)
	require.Len(test, repo.states, 1)
	require.Equal(test, []WalletRiskEvent{
		{IncidentID: incident, IncidentVersion: 1, Kind: "firing", Stage: "warning", Cause: "amount"},
		{IncidentID: incident, IncidentVersion: 2, Kind: "escalated", Stage: "urgent", Cause: "amount"},
		{IncidentID: incident, IncidentVersion: 3, Kind: "resolved", Stage: "recovered", Cause: "amount"},
	}, repo.events)
	for _, account := range repo.accounts {
		require.Equal(test, 1.25, account.BillingRateMultiplier())
		require.Equal(test, 0.31, account.CostMultiplier())
	}
	require.Empty(test, repo.bulkUpdates)
	require.Empty(test, repo.updates)
}

func TestWalletMonitorRunnerEnrollmentAndPriceOnly(test *testing.T) {
	start := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC)
	now := start
	var accounts []*Account
	for id := int64(201); id <= 207; id++ {
		accounts = append(accounts, walletRunnerAccount(id, start.Add(2*time.Minute)))
	}
	accounts[1].Schedulable, accounts[2].Schedulable = false, false
	accounts[4].Extra[UpstreamBillingProbeEnabledExtraKey] = false
	accounts[5].Extra[UpstreamBillingProbeExtraKey].(*UpstreamBillingProbeSnapshot).Balance = nil
	probe, repo, transport := newWalletRunner(test, &now, map[int64]WalletMonitorEnrollment{
		202: {Role: "cold"}, 203: {Role: "temporary"}, 204: {Role: "retired"}, 205: {Role: "active"},
		207: {Role: "active", VerifiedWallet: "wallet-A", AccountRevision: NewAPIAccountFingerprint(accounts[0])},
	}, accounts...)
	transport.routes["/v1/usage"] = walletCollectorResponse{status: 200, body: `{"mode":"unrestricted","isValid":true,"unit":"USD","balance":25,"remaining":25}`}
	var queried []int64
	transport.check = func(request *http.Request, _ string, id int64, _ int) {
		if request.URL.Path == "/v1/usage" {
			queried = append(queried, id)
		}
	}
	require.NoError(test, probe.RunDue(context.Background()))
	require.ElementsMatch(test, []int64{201, 202, 203}, queried)
	require.Len(test, transport.paths, 3)
	require.Len(test, repo.states, 3)
	transport.paths, queried = nil, nil
	now = start.Add(2 * time.Minute)
	require.NoError(test, probe.RunDue(context.Background()))
	require.Empty(test, queried)
	require.Len(test, transport.paths, 6)
	for _, path := range transport.paths {
		require.Equal(test, "GET /v1/sub2api/billing", path)
	}
	now = start.Add(15 * time.Minute)
	require.NoError(test, probe.RunDue(context.Background()))
	require.ElementsMatch(test, []int64{201, 203}, queried)
	require.Empty(test, repo.events)
}

func TestWalletMonitorRunnerPriceLimitBlocksSiteOnly(test *testing.T) {
	start := time.Unix(1800000000, 0).UTC()
	now := start
	first := walletRunnerAccount(301, start.Add(-time.Minute))
	second := walletRunnerAccount(302, start)
	other := walletRunnerAccount(303, start)
	other.Credentials["base_url"] = "https://independent.invalid/v1"
	probe, _, transport := newWalletRunner(test, &now, nil, first, second, other)
	transport.routes["/v1/usage"] = walletCollectorResponse{status: 200, body: `{"mode":"unrestricted","isValid":true,"unit":"USD","balance":25,"remaining":25}`}
	price := transport.routes["/v1/sub2api/billing"]
	var rateIDs, balanceIDs []int64
	transport.check = func(request *http.Request, _ string, id int64, _ int) {
		deadline, bounded := request.Context().Deadline()
		if !bounded || time.Until(deadline) >= upstreamBillingProbeLeaderLockTTL {
			test.Error("missing runner deadline")
		}
		if request.URL.Path == "/v1/usage" {
			balanceIDs = append(balanceIDs, id)
			return
		}
		rateIDs = append(rateIDs, id)
		transport.routes[request.URL.Path] = price
		if id == first.ID && now.Equal(start) {
			transport.routes[request.URL.Path] = walletCollectorResponse{status: 429, retryAfter: "3600"}
		}
	}
	require.NoError(test, probe.RunDue(test.Context()))
	require.ElementsMatch(test, []int64{301, 303}, rateIDs)
	require.ElementsMatch(test, []int64{301, 302, 303}, balanceIDs)
	firstSnapshot := decodeUpstreamBillingProbeSnapshot(first.Extra)
	require.NotNil(test, firstSnapshot.WalletRetryAt)
	require.True(test, firstSnapshot.WalletRetryAt.Equal(start.Add(time.Hour)))
	rateIDs, balanceIDs = nil, nil
	now = start.Add(15 * time.Minute)
	require.NoError(test, probe.RunDue(test.Context()))
	require.Empty(test, rateIDs)
	require.Equal(test, []int64{303}, balanceIDs)
	now = start.Add(time.Hour)
	require.NoError(test, probe.RunDue(test.Context()))
	require.Contains(test, rateIDs, int64(302))
	require.Contains(test, balanceIDs, int64(301))
	require.Contains(test, balanceIDs, int64(302))
}

func TestWalletMonitorRunnerSharedNewAPIRespectsKeyQuotas(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	_, first, source := walletCollectorFixture(now)
	_, second, _ := walletCollectorFixture(now)
	second.ID = 102
	second.Credentials["api_key"] = "sk-peer-fixture-code"
	firstBinding, secondBinding := walletCollectorBinding(first), walletCollectorBinding(second)
	secondBinding.TokenID = 18
	for _, account := range []*Account{first, second} {
		account.Extra[UpstreamBillingProbeExtraKey] = &UpstreamBillingProbeSnapshot{Status: UpstreamBillingProbeStatusOK, NextProbeAt: now.Add(time.Hour)}
	}
	probe, repo, transport := newWalletRunner(test, &now, map[int64]WalletMonitorEnrollment{102: {Role: "cold"}}, first, second)
	probe.SetNewAPIAuthorization(&newAPIAuthRepoFake{bindings: map[int64]*NewAPIAccountBinding{101: firstBinding, 102: secondBinding}}, newAPIEncryptorFake{}, true)
	transport.routes = source.routes
	transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"items":[{"id":17,"key":"fake**********-key","group":"vip","status":1,"expired_time":-1,"unlimited_quota":false,"remain_quota":25},{"id":18,"key":"peer**********code","group":"vip","status":1,"expired_time":-1,"unlimited_quota":false,"remain_quota":0}],"total":2,"page":1,"page_size":100}}`}
	require.NoError(test, probe.RunDue(test.Context()))
	require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/"}, transport.paths)
	require.Len(test, repo.changes, 1)
	change := repo.changes[0]
	require.False(test, change.State.Depleted)
	require.False(test, change.ConfirmedWalletEmpty(now))
	require.Nil(test, change.Event)
	require.Len(test, change.PeerBalances, 1)
	change.PeerBalances[change.Representative.ID] = change.Balance
	for id, balance := range change.PeerBalances {
		require.True(test, balance.MonitorAttemptAt.Equal(now))
		snapshot := &UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: balance}
		require.Equal(test, id == 101, UpstreamBalanceAllowsRecovery(snapshot, now))
		require.Equal(test, id == 102, UpstreamBalanceConfirmsExhaustion(snapshot, now))
	}
}
