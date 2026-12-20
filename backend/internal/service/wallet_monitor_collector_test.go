package service

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/stretchr/testify/require"
)

type walletCollectorResponse struct {
	status     int
	body       string
	retryAfter string
	failure    error
}

type walletCollectorTransport struct {
	HTTPUpstream
	mu     sync.Mutex
	paths  []string
	routes map[string]walletCollectorResponse
	check  func(*http.Request, string, int64, int)
}

func (transport *walletCollectorTransport) DoWithTLS(request *http.Request, proxy string, id int64, concurrency int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	transport.mu.Lock()
	defer transport.mu.Unlock()
	transport.paths = append(transport.paths, request.Method+" "+request.URL.Path)
	if transport.check != nil {
		transport.check(request, proxy, id, concurrency)
	}
	result, found := transport.routes[request.URL.Path]
	if result.failure != nil {
		return nil, result.failure
	}
	if !found || request.Method != http.MethodGet {
		result = walletCollectorResponse{status: http.StatusNotFound}
	}
	headers := http.Header{}
	if result.retryAfter != "" {
		headers.Set("Retry-After", result.retryAfter)
	}
	return &http.Response{StatusCode: result.status, Header: headers, Body: io.NopCloser(strings.NewReader(result.body))}, nil
}

type walletCollectorRepository struct {
	NewAPIAuthorizationRepository
	writes int
}

func (repo *walletCollectorRepository) WriteSnapshot(context.Context, *Account, *NewAPIAccountBinding, *UpstreamBillingProbeSnapshot) error {
	repo.writes++
	return nil
}

func walletCollectorFixture(now time.Time) (*UpstreamBillingProbeService, *Account, *walletCollectorTransport) {
	transport := &walletCollectorTransport{routes: map[string]walletCollectorResponse{
		"/relay/v1/usage":      {status: 200, body: `{"mode":"unrestricted","isValid":true,"unit":"CNY","balance":7,"remaining":7,"usage":{"requests":99}}`},
		"/relay/api/status":    {status: 200, body: `{"success":true,"data":{"quota_per_unit":500000,"quota_display_type":"CNY","usd_exchange_rate":7}}`},
		"/relay/api/user/self": {status: 200, body: `{"success":true,"data":{"id":11,"quota":1250000}}`},
		"/relay/api/pricing":   {status: 200, body: `{"success":true,"group_ratio":{"vip":0.5}}`},
		"/relay/api/token/":    {status: 200, body: `{"success":true,"data":{"items":[{"id":17,"key":"fake**********-key","group":"vip","status":1,"expired_time":-1,"unlimited_quota":false,"remain_quota":25}],"total":1,"page":1,"page_size":100}}`},
	}}
	account := &Account{ID: 101, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true, Concurrency: 3, UpdatedAt: now.Add(-time.Minute),
		Credentials: map[string]any{"base_url": "https://relay.invalid/relay/v1", "api_key": "sk-fake-wallet-key"},
		Extra:       map[string]any{UpstreamBillingProbeEnabledExtraKey: true}}
	probe := newUpstreamBillingProbeTestService(nil, transport, nil)
	probe.now = func() time.Time { return now.Add(time.Second) }
	probe.SetNewAPIAuthorization(&walletCollectorRepository{}, newAPIEncryptorFake{}, true)
	return probe, account, transport
}

func walletCollectorBinding(account *Account) *NewAPIAccountBinding {
	account.Extra[UpstreamBillingProviderExtraKey] = "new_api"
	account.Extra[UpstreamBillingSiteExtraKey] = "https://relay.invalid/relay"
	account.Extra[UpstreamBillingUserIDExtraKey] = float64(11)
	return &NewAPIAccountBinding{AccountID: account.ID, TokenID: 17, Fingerprint: NewAPIAccountFingerprint(account),
		Profile: NewAPISiteAuthorization{ID: 19, Revision: 3, UserID: 11, SiteURL: "https://relay.invalid/relay", Ciphertext: "encrypted-fake-management"}}
}

func TestWalletMonitorCollectorSub2API(test *testing.T) {
	now := time.Date(2026, 12, 20, 11, 0, 0, 0, time.UTC)
	probe, account, transport := walletCollectorFixture(now)
	proxy := &Proxy{ID: 12, Protocol: "http", Host: "proxy.invalid", Port: 1234}
	account.ProxyID, account.Proxy = &proxy.ID, proxy
	account.Credentials["header_override_enabled"] = true
	account.Credentials["header_overrides"] = map[string]any{"Authorization": "Bearer different"}
	transport.check = func(request *http.Request, route string, id int64, concurrency int) {
		require.Equal(test, proxy.URL(), route)
		require.Equal(test, account.ID, id)
		require.Equal(test, account.Concurrency, concurrency)
		require.Equal(test, "Bearer sk-fake-wallet-key", request.Header.Get("Authorization"))
		require.Equal(test, "relay.invalid", request.URL.Host)
		require.Equal(test, "1", request.URL.Query().Get("days"))
		require.Equal(test, "2026-12-20", request.URL.Query().Get("start_date"))
		require.Equal(test, HTTPUpstreamProfileOpenAI, HTTPUpstreamProfileFromContext(request.Context()))
		require.True(test, HTTPUpstreamRedirectsDisabled(request.Context()))
		_, deadline := request.Context().Deadline()
		require.True(test, deadline)
	}
	ctx := withWalletMonitorBinding(context.Background(), nil)
	balance, retry := probe.collectWalletOnly(ctx, account, now)
	require.Equal(test, []string{"GET /relay/v1/usage"}, transport.paths)
	require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
	require.Equal(test, "CNY", balance.Data["unit"])
	require.Equal(test, 7.0, balance.Data["wallet_balance"])
	require.NotContains(test, balance.Data, "usage")
	require.Equal(test, now, *balance.ReceivedAt)
	require.Nil(test, balance.FreshUntil)
	require.True(test, retry.IsZero())
	transport.routes["/relay/v1/usage"] = walletCollectorResponse{status: 200, body: `{"mode":"unrestricted","isValid":true,"unit":"积分","balance":0,"remaining":0}`}
	balance, _ = probe.collectWalletOnly(ctx, account, now)
	require.Equal(test, "积分", balance.Data["unit"])
	require.Equal(test, 0.0, balance.Data["wallet_balance"])
}

func TestWalletMonitorCollectorSub2APIRejectsUnknown(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	ctx := withWalletMonitorBinding(context.Background(), nil)
	const valid = `{"mode":"unrestricted","isValid":true,"unit":"USD","balance":3,"remaining":3}`
	for _, body := range []string{
		`{"isValid":true,"remaining":0,"unit":"USD"}`,
		strings.Replace(valid, "unrestricted", "quota_limited", 1),
		strings.Replace(valid, `"isValid":true`, `"isValid":false`, 1),
		strings.Replace(valid, `"unit":"USD",`, "", 1),
		strings.Replace(valid, "USD", " USD ", 1),
		strings.Replace(valid, `"remaining":3`, `"remaining":0`, 1),
		valid[:len(valid)-1] + `,"subscription":{}}`,
		valid[:len(valid)-1] + `,"quota":{}}`,
		valid[:len(valid)-1] + `,"rate_limits":[{"used":3,"limit":3}]}`,
		valid[:len(valid)-1] + `,"status":"expired"}`,
		valid[:len(valid)-1] + `,"expires_at":"2020-01-01T00:00:00Z"}`,
		valid[:len(valid)-1] + `,"error":"rejected"}`,
		valid[:len(valid)-1] + `,"balance":3}`,
		valid[:len(valid)-1] + `,"Balance":3}`,
		valid + `{}`,
	} {
		probe, account, transport := walletCollectorFixture(now)
		transport.routes["/relay/v1/usage"] = walletCollectorResponse{status: 200, body: body}
		balance, retry := probe.collectWalletOnly(ctx, account, now)
		require.Equal(test, UpstreamBillingProbeStatusFailed, balance.Status, body)
		require.Nil(test, balance.Data)
		require.Nil(test, balance.ReceivedAt)
		require.True(test, retry.IsZero())
	}
}

func TestWalletMonitorCollectorSub2APIRetryAfter(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for header, expected := range map[string]time.Time{"300": now.Add(5*time.Minute + time.Second), now.Add(time.Hour).Format(http.TimeFormat): now.Add(time.Hour), "invalid": {}} {
		probe, account, transport := walletCollectorFixture(now)
		transport.routes["/relay/v1/usage"] = walletCollectorResponse{status: 429, retryAfter: header, body: `{"error":"not for logs"}`}
		balance, retry := probe.collectWalletOnly(withWalletMonitorBinding(context.Background(), nil), account, now)
		require.Equal(test, expected, retry)
		require.Equal(test, 429, balance.HTTPStatus)
		require.Equal(test, UpstreamBillingProbeStatusFailed, balance.Status)
		require.NotContains(test, balance.LastError, "not for logs")
		require.Nil(test, balance.Data)
		require.Len(test, transport.paths, 1)
	}
}

func TestWalletMonitorCollectorRejectsMissingOrMismatchedIdentity(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, mutate := range []func(*Account, *NewAPIAccountBinding){
		func(account *Account, _ *NewAPIAccountBinding) {
			account.Extra[UpstreamBillingProbeEnabledExtraKey] = false
		},
		func(account *Account, _ *NewAPIAccountBinding) {
			account.Credentials["base_url"] = "https://api.openai.com"
		},
		func(account *Account, _ *NewAPIAccountBinding) { account.Type = AccountTypeOAuth },
		func(account *Account, _ *NewAPIAccountBinding) { account.ProxyID = &account.ID },
		func(account *Account, _ *NewAPIAccountBinding) { account.Credentials["api_key"] = "different" },
		func(account *Account, _ *NewAPIAccountBinding) { account.Extra[UpstreamBillingUserIDExtraKey] = 11.5 },
		func(_ *Account, binding *NewAPIAccountBinding) { binding.AccountID++ },
		func(_ *Account, binding *NewAPIAccountBinding) { binding.Profile.SiteURL += "/other" },
		func(_ *Account, binding *NewAPIAccountBinding) { binding.Profile.UserID++ },
		func(_ *Account, binding *NewAPIAccountBinding) { binding.Profile.Revision = 0 },
	} {
		probe, account, transport := walletCollectorFixture(now)
		binding := walletCollectorBinding(account)
		mutate(account, binding)
		for _, ctx := range []context.Context{context.Background(), withWalletMonitorBinding(context.Background(), nil), withWalletMonitorBinding(context.Background(), binding)} {
			balance, _ := probe.collectWalletOnly(ctx, account, now)
			require.Equal(test, UpstreamBillingProbeStatusFailed, balance.Status)
		}
		require.Empty(test, transport.paths)
	}
	probe, account, transport := walletCollectorFixture(now)
	_, _ = probe.collectWalletOnly(context.Background(), account, now)
	account.Credentials["header_override_enabled"] = true
	account.Credentials["header_overrides"] = map[string]any{"New-Api-User": "99"}
	_, _ = probe.collectWalletOnly(withWalletMonitorBinding(context.Background(), nil), account, now)
	account.Credentials["base_url"] = "https://api.openai.com"
	_, _ = probe.collectWalletOnly(withWalletMonitorBinding(context.Background(), nil), account, now)
	require.Empty(test, transport.paths)
}

func TestWalletMonitorCollectorNewAPISharedOnlyWithinRevisionAndRun(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	probe, account, transport := walletCollectorFixture(now)
	binding := walletCollectorBinding(account)
	_, peer, _ := walletCollectorFixture(now)
	peer.ID++
	peer.Credentials["api_key"] = "sk-fake-peer-key"
	peerBinding := walletCollectorBinding(peer)
	peerBinding.TokenID++
	ctx := withWalletMonitorRun(context.Background())
	var group sync.WaitGroup
	results := make([]*UpstreamBalanceSnapshot, 2)
	for index, selected := range []*Account{account, peer} {
		group.Add(1)
		go func() {
			defer group.Done()
			current := []*NewAPIAccountBinding{binding, peerBinding}[index]
			results[index], _ = probe.collectWalletOnly(withWalletMonitorBinding(ctx, current), selected, now)
		}()
	}
	group.Wait()
	require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/"}, transport.paths)
	require.True(test, walletMonitorHasSample(ctx, peerBinding))
	for index, balance := range results {
		require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
		require.Equal(test, "CNY", balance.Data["unit"])
		require.Equal(test, 17.5, balance.Data["wallet_balance"])
		require.Equal(test, 2.5, balance.Data["raw_wallet_balance"])
		require.Equal(test, index == 0, balance.Data["recovery_ready"] == true)
		require.NotContains(test, balance.Data, "token_quota_exhausted")
		balance.FreshUntil = probeTimePtr(now.Add(time.Hour))
		require.Equal(test, index == 0, UpstreamBalanceAllowsRecovery(&UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: balance}, probe.currentTime()))
	}
	results[0].Data["wallet_balance"] = 111.0
	require.Equal(test, 17.5, results[1].Data["wallet_balance"])
	binding.Profile.Revision++
	require.False(test, walletMonitorHasSample(ctx, binding))
	_, _ = probe.collectWalletOnly(withWalletMonitorBinding(ctx, binding), account, now)
	_, _ = probe.collectWalletOnly(withWalletMonitorBinding(withWalletMonitorRun(ctx), binding), account, now)
	require.Len(test, transport.paths, 9)
	require.Zero(test, probe.newAPIRepo.(*walletCollectorRepository).writes)
}

func TestWalletMonitorCollectorNewAPIFailureIsShared(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, scenario := range []struct {
		path     string
		response walletCollectorResponse
		calls    int
	}{
		{"/relay/api/status", walletCollectorResponse{status: 429, retryAfter: "3600"}, 1},
		{"/relay/api/user/self", walletCollectorResponse{status: 429, retryAfter: now.Add(time.Hour).Format(http.TimeFormat)}, 2},
		{"/relay/api/status", walletCollectorResponse{status: 200, body: `{"success":true,"data":{"quota_per_unit":0}}`}, 1},
		{"/relay/api/user/self", walletCollectorResponse{status: 200, body: `{"success":true,"data":{"id":12,"quota":100}}`}, 2},
		{"/relay/api/user/self", walletCollectorResponse{status: 200, body: `{"success":true,"data":{"id":11,"quota":100,"quota":0}}`}, 2},
		{"/relay/api/user/self", walletCollectorResponse{status: 200, body: `{"success":true,"data":{"id":11,"quota":100,"Quota":0}}`}, 2},
	} {
		probe, account, transport := walletCollectorFixture(now)
		binding := walletCollectorBinding(account)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		transport.routes[scenario.path] = scenario.response
		transport.check = func(request *http.Request, _ string, _ int64, _ int) {
			require.Equal(test, "Bearer fake-management", request.Header.Get("Authorization"))
			require.Equal(test, "11", request.Header.Get("New-Api-User"))
			require.True(test, HTTPUpstreamRedirectsDisabled(request.Context()))
		}
		for attempt := range 2 {
			balance, retry := probe.collectWalletOnly(ctx, account, now.Add(time.Duration(attempt)*time.Second))
			require.Equal(test, UpstreamBillingProbeStatusFailed, balance.Status)
			require.False(test, walletMonitorHasSample(ctx, binding))
			require.Nil(test, balance.Data)
			require.Nil(test, balance.ReceivedAt)
			require.Equal(test, now, balance.LastAttemptAt)
			if scenario.response.status == 429 {
				require.Equal(test, 429, balance.HTTPStatus)
				expected := now.Add(time.Hour)
				if scenario.response.retryAfter == "3600" {
					expected = probe.currentTime().Add(time.Hour)
				}
				require.Equal(test, expected, retry)
				require.Equal(test, retry, walletMonitorRetryAfter(ctx, binding))
				_, err := probe.probeNewAPIAccount(withWalletMonitorRateOnly(ctx), account, binding, 30)
				require.Error(test, err)
			}
		}
		require.Len(test, transport.paths, scenario.calls)
		require.Zero(test, probe.newAPIRepo.(*walletCollectorRepository).writes)
	}
}

func TestWalletMonitorCollectorRateOnlyPreservesWallet(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, failure := range []string{"", "pricing", "token", "missing"} {
		probe, account, transport := walletCollectorFixture(now)
		binding := walletCollectorBinding(account)
		before := now.Add(-time.Minute)
		old := &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, ReceivedAt: &before, LastAttemptAt: before, FreshUntil: probeTimePtr(now.Add(time.Minute)),
			Data: map[string]any{"is_valid": true, "source": "new_api", "unit": "USD", "wallet_balance": 8.0, "remaining": 8.0, "recovery_ready": true}}
		account.Extra[UpstreamBillingProbeExtraKey] = &UpstreamBillingProbeSnapshot{Status: UpstreamBillingProbeStatusOK, LastAttemptAt: before, Balance: old}
		ctx := withWalletMonitorRateOnly(withWalletMonitorRun(context.Background()))
		switch failure {
		case "pricing":
			transport.routes["/relay/api/pricing"] = walletCollectorResponse{status: 429, retryAfter: "7200"}
		case "token":
			transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 502}
		case "missing":
			transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"items":[],"total":0,"page":1,"page_size":100}}`}
		}
		snapshot, err := probe.probeNewAPIAccount(ctx, account, binding, 30)
		require.NoError(test, err)
		require.Equal(test, old, snapshot.Balance)
		require.False(test, UpstreamBalanceAllowsRecovery(snapshot, probe.currentTime()))
		require.Equal(test, 1, probe.newAPIRepo.(*walletCollectorRepository).writes)
		if failure == "pricing" {
			require.Equal(test, []string{"GET /relay/api/pricing"}, transport.paths)
			require.Equal(test, 429, snapshot.HTTPStatus)
			require.Equal(test, probe.currentTime().Add(2*time.Hour), snapshot.NextProbeAt)
			continue
		}
		require.Equal(test, []string{"GET /relay/api/pricing", "GET /relay/api/token/"}, transport.paths)
		if failure == "" {
			require.Equal(test, UpstreamBillingProbeStatusOK, snapshot.Status)
			require.Equal(test, 0.5, snapshot.Data["effective_rate_multiplier"])
		} else {
			require.Equal(test, UpstreamBillingProbeStatusFailed, snapshot.Status)
		}
	}
}

func TestWalletMonitorCollectorCurrentWalletRequiresCurrentToken(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, scenario := range []string{"matching", "new_failure", "missing_eligibility", "not_fresh", "explicit_rate_only"} {
		probe, account, transport := walletCollectorFixture(now)
		binding := walletCollectorBinding(account)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		if scenario == "missing_eligibility" {
			transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"items":[{"id":17,"key":"fake**********-key","group":"vip"}],"total":1,"page":1,"page_size":100}}`}
		}
		balance, _ := probe.collectWalletOnly(ctx, account, now)
		require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
		until := now.Add(10 * time.Minute)
		if scenario != "not_fresh" {
			setWalletMonitorFreshUntil(ctx, binding, until)
		}
		switch scenario {
		case "new_failure":
			account.UpdatedAt = now.Add(time.Millisecond)
		case "explicit_rate_only":
			ctx = withWalletMonitorRateOnly(ctx)
		}
		snapshot, err := probe.probeNewAPIAccount(ctx, account, binding, 30)
		require.NoError(test, err)
		require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/", "GET /relay/api/pricing"}, transport.paths)
		require.Equal(test, scenario == "matching", UpstreamBalanceAllowsRecovery(snapshot, probe.currentTime()), scenario)
		if scenario == "matching" {
			require.Equal(test, now, snapshot.LastAttemptAt)
			require.Equal(test, now, *snapshot.Balance.ReceivedAt)
			require.Equal(test, until, *snapshot.Balance.FreshUntil)
		} else {
			require.Nil(test, snapshot.Balance)
		}
	}
}

func TestWalletMonitorCollectorRateOnlyNeverReplaysWalletAtSameClock(test *testing.T) {
	probe, account, _ := walletCollectorFixture(time.Unix(1800000000, 0).UTC())
	binding := walletCollectorBinding(account)
	now := probe.currentTime()
	old := &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, ReceivedAt: &now, LastAttemptAt: now, FreshUntil: probeTimePtr(now.Add(time.Minute)),
		Data: map[string]any{"is_valid": true, "source": "new_api", "unit": "USD", "wallet_balance": 8.0, "remaining": 8.0, "recovery_ready": true}}
	account.Extra[UpstreamBillingProbeExtraKey] = &UpstreamBillingProbeSnapshot{Status: UpstreamBillingProbeStatusOK, LastAttemptAt: now, Balance: old}
	_, err := probe.probeNewAPIAccount(withWalletMonitorRateOnly(context.Background()), account, binding, 30)
	require.ErrorIs(test, err, ErrUpstreamBillingProbeIdentityChanged)
	require.Zero(test, probe.newAPIRepo.(*walletCollectorRepository).writes)
}

func TestWalletMonitorCollectorPendingRecoversWithoutPrice(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	probe, account, transport := walletCollectorFixture(now)
	account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
	binding := walletCollectorBinding(account)
	ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
	balance, retry := probe.collectWalletOnly(ctx, account, now)
	require.True(test, retry.IsZero())
	require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/"}, transport.paths)
	require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
	require.Equal(test, true, balance.Data["recovery_ready"])
	require.NotContains(test, balance.Data, "key")
	require.NotContains(test, balance.Data, "group")
	require.NotContains(test, balance.Data, "cost_multiplier")
	require.Zero(test, probe.newAPIRepo.(*walletCollectorRepository).writes)
	balance.FreshUntil = probeTimePtr(now.Add(2 * walletFast))
	require.True(test, UpstreamBalanceAllowsRecovery(&UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: balance}, probe.currentTime()))
	setWalletMonitorFreshUntil(ctx, binding, *balance.FreshUntil)
	snapshot, err := probe.probeNewAPIAccount(ctx, account, binding, 30)
	require.NoError(test, err)
	require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/", "GET /relay/api/pricing"}, transport.paths)
	require.Equal(test, UpstreamBillingProbeStatusOK, snapshot.Status)
	require.Equal(test, 0.5, snapshot.Data["effective_rate_multiplier"])
}

func TestWalletMonitorCollectorPendingEmptyOrNewerFailureSkipsToken(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, scenario := range []string{"empty", "newer"} {
		probe, account, transport := walletCollectorFixture(now)
		account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
		if scenario == "empty" {
			transport.routes["/relay/api/user/self"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"id":11,"quota":0}}`}
		} else {
			account.UpdatedAt = now.Add(time.Millisecond)
		}
		balance, _ := probe.collectWalletOnly(withWalletMonitorBinding(context.Background(), walletCollectorBinding(account)), account, now)
		require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self"}, transport.paths)
		require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
		require.NotContains(test, balance.Data, "recovery_ready")
	}
}

func TestWalletMonitorCollectorPendingUnknownTokenKeepsObservation(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	const token = `{"id":17,"key":"fake**********-key","status":1,"expired_time":-1,"unlimited_quota":false,"remain_quota":25}`
	for _, item := range []string{
		strings.Replace(token, `"id":17`, `"id":18`, 1),
		strings.Replace(token, `"id":17`, `"id":17,"user_id":12`, 1),
		strings.Replace(token, `fake**********-key`, `fake-wallet-key`, 1),
		strings.Replace(token, `fake**********-key`, `peer**********-key`, 1),
		strings.Replace(token, `"status":1`, `"status":0`, 1),
		strings.Replace(token, `"status":1`, `"status":0,"Status":1`, 1),
		strings.Replace(token, `"expired_time":-1`, `"expired_time":1799999999`, 1),
		strings.Replace(token, `"unlimited_quota":false,`, "", 1),
		strings.Replace(token, `"remain_quota":25`, `"remain_quota":0`, 1),
		token + "," + strings.Replace(token, `"id":17`, `"id":18`, 1),
	} {
		probe, account, transport := walletCollectorFixture(now)
		account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
		binding := walletCollectorBinding(account)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		total := "1"
		if strings.Contains(item, "},{") {
			total = "2"
		}
		transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"items":[` + item + `],"total":` + total + `,"page":1,"page_size":100}}`}
		balance, _ := probe.collectWalletOnly(ctx, account, now)
		require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
		require.Equal(test, 17.5, balance.Data["wallet_balance"])
		require.NotContains(test, balance.Data, "recovery_ready")
		balance.FreshUntil = probeTimePtr(now.Add(2 * walletFast))
		require.False(test, UpstreamBalanceAllowsRecovery(&UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: balance}, probe.currentTime()))
		setWalletMonitorFreshUntil(ctx, binding, *balance.FreshUntil)
		_, err := probe.probeNewAPIAccount(ctx, account, binding, 30)
		require.NoError(test, err)
		require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/", "GET /relay/api/pricing"}, transport.paths)
	}
}

func TestWalletMonitorCollectorPendingTokenRetryAfter(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for header, delay := range map[string]time.Duration{"3600": time.Hour, "": walletFast} {
		probe, account, transport := walletCollectorFixture(now)
		account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
		binding := walletCollectorBinding(account)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 429, retryAfter: header}
		for range 2 {
			balance, retry := probe.collectWalletOnly(ctx, account, now)
			require.Equal(test, probe.currentTime().Add(delay), retry)
			require.Equal(test, retry, walletMonitorRetryAfter(ctx, binding))
			require.Equal(test, 200, balance.HTTPStatus)
			require.Equal(test, UpstreamBillingProbeStatusOK, balance.Status)
			require.Equal(test, 17.5, balance.Data["wallet_balance"])
			require.NotContains(test, balance.Data, "recovery_ready")
		}
		_, err := probe.probeNewAPIAccount(withWalletMonitorRateOnly(ctx), account, binding, 30)
		require.Error(test, err)
		require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/"}, transport.paths)
	}
}

func TestWalletMonitorCollectorNewAPIRequiresDeclaredUnit(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, scenario := range []struct {
		settings string
		unit     string
		amount   float64
	}{
		{`,"quota_display_type":"USD"`, "USD", 2.5},
		{`,"quota_display_type":"CNY","usd_exchange_rate":7`, "CNY", 17.5},
		{`,"quota_display_type":"CUSTOM","custom_currency_symbol":"积分","custom_currency_exchange_rate":12`, "积分", 30},
		{"", "", 0},
		{`,"quota_display_type":"TOKEN"`, "", 0},
		{`,"quota_display_type":"anything"`, "", 0},
		{`,"quota_display_type":"CNY","usd_exchange_rate":0`, "", 0},
		{`,"quota_display_type":"CNY"`, "", 0},
		{`,"quota_display_type":"CUSTOM","custom_currency_exchange_rate":12`, "", 0},
		{`,"quota_display_type":"CUSTOM","custom_currency_symbol":"USD","custom_currency_exchange_rate":12`, "", 0},
		{`,"quota_display_type":"CUSTOM","custom_currency_symbol":"积分","custom_currency_exchange_rate":"bad"`, "", 0},
	} {
		probe, account, transport := walletCollectorFixture(now)
		binding := walletCollectorBinding(account)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		transport.routes["/relay/api/status"] = walletCollectorResponse{status: 200, body: `{"success":true,"data":{"quota_per_unit":500000` + scenario.settings + `}}`}
		balance, _ := probe.collectWalletOnly(ctx, account, now)
		if scenario.unit == "" {
			require.Equal(test, UpstreamBillingProbeStatusFailed, balance.Status, scenario.settings)
			require.Nil(test, balance.Data)
			require.False(test, walletMonitorHasSample(ctx, binding))
			require.Equal(test, []string{"GET /relay/api/status"}, transport.paths)
			continue
		}
		require.Equal(test, scenario.unit, balance.Data["unit"])
		require.Equal(test, scenario.amount, balance.Data["wallet_balance"])
		require.Equal(test, 2.5, balance.Data["raw_wallet_balance"])
	}
}

func walletCollectorPeer(now time.Time) (*Account, *NewAPIAccountBinding) {
	_, peer, _ := walletCollectorFixture(now)
	peer.ID++
	peer.Credentials["api_key"] = "sk-peer-wallet-hero"
	binding := walletCollectorBinding(peer)
	binding.TokenID = 18
	return peer, binding
}

func TestWalletMonitorCollectorActiveAndPeerKeyEvidence(test *testing.T) {
	started := time.Unix(1800000000, 0).UTC()
	for _, representativeQuota := range []int{0, 9} {
		probe, account, transport := walletCollectorFixture(started)
		binding := walletCollectorBinding(account)
		peer, peerBinding := walletCollectorPeer(started)
		if representativeQuota == 0 {
			peer.Status, peer.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
		}
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: fmt.Sprintf(`{"success":true,"data":{"items":[
			{"id":17,"key":"fake**********-key","status":1,"expired_time":1800003600,"unlimited_quota":false,"remain_quota":%d},
			{"id":18,"key":"peer**********hero","status":1,"expired_time":-1,"unlimited_quota":false,"remain_quota":%d}
		],"total":2,"page":1,"page_size":100}}`, representativeQuota, 9-representativeQuota)}
		observed, retry := probe.collectWalletOnly(ctx, account, started)
		require.True(test, retry.IsZero())
		observed.MonitorAttemptAt = probeTimePtr(started)
		observed.FreshUntil = probeTimePtr(started.Add(2 * walletFast))
		now := probe.currentTime()
		require.Contains(test, observed.Data, "expires_at")
		representativeSnapshot := &UpstreamBillingProbeSnapshot{Balance: observed, LastAttemptAt: started}
		require.Equal(test, representativeQuota == 0, UpstreamBalanceConfirmsExhaustion(representativeSnapshot, now))
		require.Equal(test, representativeQuota > 0, UpstreamBalanceAllowsRecovery(representativeSnapshot, now))
		var group sync.WaitGroup
		results := make([]*UpstreamBalanceSnapshot, 8)
		for index := range results {
			group.Add(1)
			go func() {
				defer group.Done()
				results[index] = walletMonitorPeerBalance(ctx, peer, peerBinding, observed, now)
			}()
		}
		group.Wait()
		for _, result := range results {
			require.NotNil(test, result)
			require.Equal(test, 200, result.HTTPStatus)
			require.Equal(test, started, result.LastAttemptAt)
			require.Equal(test, observed.ReceivedAt, result.ReceivedAt)
			require.Equal(test, observed.MonitorAttemptAt, result.MonitorAttemptAt)
			require.Equal(test, observed.FreshUntil, result.FreshUntil)
			require.NotSame(test, observed.ReceivedAt, result.ReceivedAt)
			require.NotSame(test, observed.MonitorAttemptAt, result.MonitorAttemptAt)
			require.NotSame(test, observed.FreshUntil, result.FreshUntil)
			require.Equal(test, 7.0, result.Data["display_exchange_rate"])
			require.Equal(test, 17.5, result.Data["wallet_balance"])
			require.NotContains(test, result.Data, "expires_at")
			peerSnapshot := &UpstreamBillingProbeSnapshot{Balance: result, LastAttemptAt: started}
			require.Equal(test, representativeQuota > 0, UpstreamBalanceConfirmsExhaustion(peerSnapshot, now))
			require.Equal(test, representativeQuota == 0, UpstreamBalanceAllowsRecovery(peerSnapshot, now))
		}
		results[0].Data["wallet_balance"] = -1.0
		require.Equal(test, 17.5, observed.Data["wallet_balance"])
		require.Equal(test, 17.5, results[1].Data["wallet_balance"])
		require.Nil(test, walletMonitorPeerBalance(ctx, account, binding, results[1], now))
		require.Equal(test, []string{"GET /relay/api/status", "GET /relay/api/user/self", "GET /relay/api/token/"}, transport.paths)
		require.Zero(test, probe.newAPIRepo.(*walletCollectorRepository).writes)
	}
}

func TestWalletMonitorCollectorPeerRejectsUnknownOrStaleEvidence(test *testing.T) {
	started := time.Unix(1800000000, 0).UTC()
	const token = `{"id":18,"key":"peer**********hero","status":1,"expired_time":-1,"unlimited_quota":true}`
	for _, scenario := range []string{"ambiguous", "foreign", "unknown", "expired", "identity", "newer", "revision", "run", "copied", "stale", "uncommitted", "modified"} {
		probe, account, transport := walletCollectorFixture(started)
		binding := walletCollectorBinding(account)
		peer, peerBinding := walletCollectorPeer(started)
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		rows, total := token, 1
		switch scenario {
		case "ambiguous":
			rows += "," + strings.Replace(token, `"id":18`, `"id":19`, 1)
			total++
		case "foreign":
			rows = strings.Replace(token, `"id":18`, `"id":19`, 1)
		case "unknown":
			rows = strings.Replace(token, `"status":1,`, "", 1)
		case "expired":
			rows = strings.Replace(token, `"expired_time":-1`, `"expired_time":1799999999`, 1)
		}
		transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 200, body: fmt.Sprintf(`{"success":true,"data":{"items":[%s],"total":%d,"page":1,"page_size":100}}`, rows, total)}
		observed, _ := probe.collectWalletOnly(ctx, account, started)
		require.Equal(test, UpstreamBillingProbeStatusOK, observed.Status)
		observed.MonitorAttemptAt = probeTimePtr(started)
		observed.FreshUntil = probeTimePtr(started.Add(2 * walletFast))
		switch scenario {
		case "identity":
			peer.Credentials["api_key"] = "sk-peer-changed-hero"
		case "newer":
			peer.UpdatedAt = started.Add(time.Millisecond)
		case "revision":
			peerBinding.Profile.Revision++
		case "run":
			ctx = withWalletMonitorRun(ctx)
		case "copied":
			clone := *observed
			observed = &clone
		case "stale":
			observed.FreshUntil = probeTimePtr(probe.currentTime())
		case "uncommitted":
			observed.MonitorAttemptAt = nil
		case "modified":
			observed.Data["display_exchange_rate"] = 3.0
		}
		require.Nil(test, walletMonitorPeerBalance(ctx, peer, peerBinding, observed, probe.currentTime()), scenario)
		require.Len(test, transport.paths, 3)
	}
}

func TestWalletMonitorCollectorRetryAfterStartsOnReceipt(test *testing.T) {
	started := time.Unix(1800000000, 0).UTC()
	for _, path := range []string{"/relay/v1/usage", "/relay/api/status", "/relay/api/user/self", "/relay/api/token/", "/relay/api/pricing"} {
		probe, account, transport := walletCollectorFixture(started)
		received := started
		probe.now = func() time.Time { return received }
		transport.routes[path] = walletCollectorResponse{status: 429, retryAfter: "300"}
		transport.check = func(request *http.Request, _ string, _ int64, _ int) {
			if request.URL.Path == path {
				received = started.Add(7 * time.Second)
			}
		}
		var binding *NewAPIAccountBinding
		if path != "/relay/v1/usage" {
			binding = walletCollectorBinding(account)
		}
		ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
		var retry time.Time
		if path == "/relay/api/pricing" {
			_, err := probe.probeNewAPIAccount(withWalletMonitorRateOnly(ctx), account, binding, 30)
			require.NoError(test, err)
			retry = walletMonitorRetryAfter(ctx, binding)
		} else {
			_, retry = probe.collectWalletOnly(ctx, account, started)
		}
		require.Equal(test, started.Add(307*time.Second), retry, path)
	}
}

func TestWalletMonitorCollectorProviderTimeout(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, path := range []string{"/relay/v1/usage", "/relay/api/status", "/relay/api/user/self", "/relay/api/token/"} {
		test.Run(path, func(test *testing.T) {
			probe, account, transport := walletCollectorFixture(now)
			transport.routes[path] = walletCollectorResponse{failure: context.DeadlineExceeded}
			plan := &walletMonitorPlan{base: walletNormal, pending: true}
			plan.Accounts, plan.Representative = []*Account{account}, account
			account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
			var binding *NewAPIAccountBinding
			if path != "/relay/v1/usage" {
				binding = walletCollectorBinding(account)
				plan.Bindings = map[int64]*NewAPIAccountBinding{account.ID: binding}
			}
			ctx := withWalletMonitorBinding(withWalletMonitorRun(test.Context()), binding)
			balance, retry := probe.collectWalletOnly(ctx, account, now)
			plan.observe(balance, retry, now, probe.currentTime())
			require.True(test, plan.pending)
			require.False(test, plan.State.Depleted)
			require.Equal(test, path == "/relay/api/token/", plan.State.Risk.Valid)
			require.False(test, UpstreamBalanceAllowsRecovery(&UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: plan.Balance}, probe.currentTime()))
			require.Nil(test, plan.Event)
			require.False(test, plan.dueAt().Before(now.Add(walletFast)))
		})
	}
}
