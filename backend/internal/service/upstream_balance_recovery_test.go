//go:build unit

package service

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type balanceFailureRepo struct {
	rateLimitAccountRepoStub
	balanceCalls   int
	balanceApplied bool
	balanceErr     error
}

func (r *balanceFailureRepo) SetUpstreamBalanceError(context.Context, *Account) (bool, error) {
	r.balanceCalls++
	return r.balanceApplied, r.balanceErr
}

func TestUpstreamBalance403NotifiesOnlyAppliedWrites(t *testing.T) {
	for _, tc := range []struct {
		name    string
		applied bool
		err     error
		blocks  int
	}{
		{name: "fresh 403 committed", applied: true, blocks: 1},
		{name: "stale identity or ineligible state"},
		{name: "write or commit failed", err: errors.New("write failed")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &balanceFailureRepo{balanceApplied: tc.applied, balanceErr: tc.err}
			blocker := &runtimeBlockRecorder{}
			s := &RateLimitService{accountRepo: repo, runtimeBlocker: blocker}
			a := &Account{ID: 1, Type: AccountTypeAPIKey, Platform: PlatformAnthropic,
				Credentials: map[string]any{"base_url": "https://relay.example"}}

			require.True(t, s.HandleUpstreamError(context.Background(), a, http.StatusForbidden, nil,
				[]byte(`{"error":{"code":"insufficient_balance"}}`)))
			require.Equal(t, 1, repo.balanceCalls)
			require.Zero(t, repo.setErrorCalls, "a skipped observation must not fall through to a permanent error")
			require.Len(t, blocker.accounts, tc.blocks)
			require.Empty(t, blocker.clearedIDs)
			if tc.blocks > 0 {
				require.Same(t, a, blocker.accounts[0])
				require.True(t, blocker.until[0].IsZero())
				require.Equal(t, "upstream_balance_exhausted", blocker.reasons[0])
			}
		})
	}
}

func TestUpstreamBalance403Classification(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		balance    bool
	}{
		{"Chinese wallet", `{"error":{"message":"用户额度不足，请充值"}}`, true},
		{"English wallet", `{"error":{"message":"insufficient user quota"}}`, true},
		{"balance code", `{"error":{"code":"insufficient_balance"}}`, true},
		{"permission", `{"error":{"message":"permission denied"}}`, false},
		{"weekly quota", `{"error":{"message":"weekly user quota exceeded"}}`, false},
		{"model quota", `{"error":{"message":"insufficient user quota for model"}}`, false},
		{"request echo", `{"request":{"prompt":"insufficient balance"},"error":{"message":"bad request"}}`, false},
		{"HTML", `<html>insufficient balance</html>`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &balanceFailureRepo{}
			s := &RateLimitService{accountRepo: repo}
			a := &Account{ID: 1, Type: AccountTypeAPIKey, Platform: PlatformAnthropic, Credentials: map[string]any{"base_url": "https://relay.example"}}
			s.HandleUpstreamError(context.Background(), a, http.StatusForbidden, nil, []byte(tc.body))
			if tc.balance {
				require.Equal(t, 1, repo.balanceCalls)
				require.Zero(t, repo.setErrorCalls)
			} else {
				require.Zero(t, repo.balanceCalls)
			}
		})
	}
	for _, kind := range []string{AccountTypeOAuth, AccountTypeAPIKey} {
		repo := &balanceFailureRepo{}
		s := &RateLimitService{accountRepo: repo}
		a := &Account{Type: kind, Platform: PlatformOpenAI, Credentials: map[string]any{"base_url": "https://api.openai.com"}}
		require.False(t, s.handleUpstreamBalance403(context.Background(), a, []byte(`{"error":{"code":"insufficient_balance"}}`)))
		require.Zero(t, repo.balanceCalls)
	}
	repo := &balanceFailureRepo{balanceErr: errors.New("write failed")}
	s := &RateLimitService{accountRepo: repo}
	a := &Account{Type: AccountTypeAPIKey, Credentials: map[string]any{"base_url": "https://relay.example"}}
	require.True(t, s.handleUpstreamBalance403(context.Background(), a, []byte(`{"error":{"code":"insufficient_balance"}}`)))
	require.Zero(t, repo.setErrorCalls, "storage failure must not replace the recoverable state with a permanent error")
}

func TestUpstreamBalanceRecoveryEvidence(t *testing.T) {
	now := time.Now().UTC()
	for _, tc := range []struct {
		name   string
		change func(*UpstreamBillingProbeSnapshot)
		want   bool
	}{
		{"fresh wallet", func(s *UpstreamBillingProbeSnapshot) {}, true},
		{"rate endpoint unavailable", func(s *UpstreamBillingProbeSnapshot) { s.Status = "unsupported" }, true},
		{"missing balance", func(s *UpstreamBillingProbeSnapshot) { s.Balance = nil }, false},
		{"retained failed balance", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Status = "failed" }, false},
		{"old success", func(s *UpstreamBillingProbeSnapshot) { s.LastAttemptAt = now.Add(time.Minute) }, false},
		{"expired", func(s *UpstreamBillingProbeSnapshot) { s.Balance.FreshUntil = probeTimePtr(now) }, false},
		{"invalid key", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["is_valid"] = false }, false},
		{"disabled key", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["key_status"] = "disabled" }, false},
		{"expired upstream key", func(s *UpstreamBillingProbeSnapshot) {
			s.Balance.Data["expires_at"] = now.Add(-time.Minute).Format(time.RFC3339)
		}, false},
		{"depleted quota window", func(s *UpstreamBillingProbeSnapshot) {
			s.Balance.Data["windows"] = []map[string]any{{"limit": 10.0, "used": 10.0}}
		}, false},
		{"available quota window", func(s *UpstreamBillingProbeSnapshot) {
			s.Balance.Data["windows"] = []map[string]any{{"limit": 10.0, "used": 3.0}}
		}, true},
		{"zero wallet", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["wallet_balance"] = 0.0 }, false},
		{"negative wallet", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["wallet_balance"] = -1.0 }, false},
		{"depleted key", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["remaining"] = 0.0 }, false},
		{"missing remaining", func(s *UpstreamBillingProbeSnapshot) { delete(s.Balance.Data, "remaining") }, false},
		{"NaN", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["remaining"] = math.NaN() }, false},
		{"infinity", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["remaining"] = math.Inf(1) }, false},
		{"newapi unverified token", func(s *UpstreamBillingProbeSnapshot) { s.Balance.Data["source"] = "new_api" }, false},
		{"newapi verified token", func(s *UpstreamBillingProbeSnapshot) {
			s.Balance.Data["source"] = "new_api"
			s.Balance.Data["recovery_ready"] = true
		}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := &UpstreamBillingProbeSnapshot{Status: "ok", LastAttemptAt: now, Balance: &UpstreamBalanceSnapshot{
				Status: "ok", ReceivedAt: probeTimePtr(now), LastAttemptAt: now, FreshUntil: probeTimePtr(now.Add(time.Hour)),
				Data: map[string]any{"is_valid": true, "remaining": 10.0, "wallet_balance": 10.0},
			}}
			tc.change(s)
			require.Equal(t, tc.want, UpstreamBalanceAllowsRecovery(s, now))
		})
	}
}

func TestUpstreamBalanceRecoveryRunnerIncludesOnlySystemBlockedAccounts(t *testing.T) {
	accounts := map[int64]*Account{}
	for id := int64(1); id <= 4; id++ {
		accounts[id] = &Account{ID: id, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusError,
			Schedulable: true, ErrorMessage: UpstreamBalanceExhaustedError,
			Credentials: map[string]any{"api_key": "fixture-key", "base_url": "https://relay.example"},
			Extra:       map[string]any{UpstreamBillingProbeEnabledExtraKey: true}}
	}
	accounts[2].Schedulable = false
	accounts[3].ErrorMessage = "Access forbidden (403): permission denied"
	accounts[4].Extra[UpstreamBillingProbeEnabledExtraKey] = false
	repo := &upstreamBillingProbeAccountRepo{accounts: accounts}
	upstream := &upstreamBillingProbeHTTPStub{}
	settings := &upstreamBillingProbeSettingRepo{values: map[string]string{SettingKeyUpstreamBillingProbeSettings: `{"enabled":true,"interval_minutes":30}`}}
	s := newUpstreamBillingProbeTestService(repo, upstream, settings)
	require.NoError(t, s.RunDue(context.Background()))
	require.Equal(t, int64(1), upstream.calls.Load())
	require.Equal(t, int64(1), upstream.balanceCalls.Load())
}

func TestNewAPIBalanceRecoveryRequiresUsableToken(t *testing.T) {
	now := time.Now().UTC()
	active, disabled := 1, 2
	never, expired := int64(-1), now.Add(-time.Minute).Unix()
	unlimited, limited := true, false
	quota := 20.0
	for _, tc := range []struct {
		name  string
		token NewAPIToken
		want  bool
	}{
		{"usable", NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &unlimited}, true},
		{"limited positive", NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &limited, RemainQuota: &quota}, true},
		{"missing", NewAPIToken{}, false},
		{"disabled", NewAPIToken{Status: &disabled, ExpiredTime: &never, UnlimitedQuota: &unlimited}, false},
		{"expired", NewAPIToken{Status: &active, ExpiredTime: &expired, UnlimitedQuota: &unlimited}, false},
		{"missing quota", NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &limited}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			snap := newAPISnapshot(&Account{}, tc.token, &newAPIData{wallet: 10}, 30, now)
			require.Equal(t, tc.want, UpstreamBalanceAllowsRecovery(snap, now))
		})
	}
}

func TestUpstreamBalanceProtectionProbeEvidence(t *testing.T) {
	now := time.Date(2026, 12, 19, 20, 0, 0, 0, time.UTC)
	for _, scenario := range []struct {
		name string
		body string
		want upstreamBalanceState
	}{
		{"wallet empty", `{"mode":"unrestricted","isValid":true,"balance":0,"remaining":0}`, upstreamBalanceDepleted},
		{"wallet overdrawn", `{"mode":"unrestricted","isValid":true,"balance":-1,"remaining":-1}`, upstreamBalanceDepleted},
		{"wallet low but funded", `{"isValid":true,"balance":0.01,"remaining":0.01}`, upstreamBalanceFunded},
		{"key quota empty", `{"mode":"quota_limited","isValid":true,"status":"quota_exhausted","quota":{"limit":10,"used":10,"remaining":0}}`, upstreamBalanceDepleted},
		{"key quota funded", `{"mode":"quota_limited","isValid":true,"status":"active","quota":{"limit":10,"used":9,"remaining":1}}`, upstreamBalanceFunded},
		{"quota contradiction", `{"mode":"quota_limited","isValid":true,"remaining":0,"quota":{"limit":10,"used":9,"remaining":1}}`, upstreamBalanceUnknown},
		{"inconsistent quota usage", `{"mode":"quota_limited","isValid":true,"remaining":1,"quota":{"limit":10,"used":10}}`, upstreamBalanceUnknown},
		{"window only", `{"mode":"quota_limited","isValid":true,"remaining":0,"rate_limits":[{"window":"5h","limit":1,"used":1}]}`, upstreamBalanceUnknown},
		{"wallet topped up but window blocked", `{"isValid":true,"balance":1,"remaining":1,"rate_limits":[{"window":"7d","limit":1,"used":1}]}`, upstreamBalanceUnknown},
		{"subscription exhausted", `{"isValid":true,"remaining":0,"subscription":{"daily_usage_usd":3,"daily_limit_usd":3}}`, upstreamBalanceUnknown},
		{"subscription unlimited", `{"isValid":true,"remaining":-1,"subscription":{}}`, upstreamBalanceUnknown},
		{"missing wallet", `{"isValid":true,"remaining":0}`, upstreamBalanceUnknown},
		{"unidentified positive", `{"isValid":true,"remaining":1}`, upstreamBalanceUnknown},
		{"missing remaining", `{"isValid":true,"balance":0}`, upstreamBalanceUnknown},
		{"explicit disagreement", `{"isValid":true,"balance":0,"remaining":1}`, upstreamBalanceUnknown},
		{"disabled", `{"isValid":true,"status":"disabled","balance":0,"remaining":0}`, upstreamBalanceUnknown},
		{"invalid", `{"isValid":false,"balance":0,"remaining":0}`, upstreamBalanceUnknown},
		{"bad expiry", `{"isValid":true,"balance":2,"remaining":2,"expires_at":"invalid"}`, upstreamBalanceUnknown},
		{"error envelope", `{"error":{"code":"unsupported"},"isValid":true,"balance":0,"remaining":0}`, upstreamBalanceUnknown},
		{"duplicate member", `{"isValid":true,"balance":1,"balance":0,"remaining":0}`, upstreamBalanceUnknown},
		{"unknown mode", `{"isValid":true,"mode":"other","balance":2,"remaining":2}`, upstreamBalanceUnknown},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			response := upstreamBillingProbeHTTPResult{statusCode: http.StatusOK, body: []byte(scenario.body)}
			snapshot := &UpstreamBillingProbeSnapshot{
				Status: UpstreamBillingProbeStatusUnsupported, LastAttemptAt: now,
				Balance: upstreamBalanceSnapshotFromResult(response, nil, 30, now),
			}
			require.Equal(t, scenario.want, upstreamBalanceEvidence(snapshot, now))
			encoded, err := json.Marshal(snapshot)
			require.NoError(t, err)
			var persisted UpstreamBillingProbeSnapshot
			require.NoError(t, json.Unmarshal(encoded, &persisted))
			require.Equal(t, scenario.want == upstreamBalanceDepleted, UpstreamBalanceConfirmsExhaustion(&persisted, now))
			require.Equal(t, scenario.want == upstreamBalanceFunded, UpstreamBalanceAllowsRecovery(&persisted, now))
		})
	}
}

type walletProtectionRepo struct {
	balanceFailureRepo
	cooldownCalls int
}

func (repo *walletProtectionRepo) SetOpenAIWalletCooldownIfMatch(context.Context, *Account, time.Time) (bool, error) {
	repo.cooldownCalls++
	return repo.balanceApplied, repo.balanceErr
}

func TestOpenAIWalletProtectionDispatch(test *testing.T) {
	for _, enabled := range []bool{true, false} {
		for _, scenario := range []struct {
			name    string
			applied bool
			err     error
		}{
			{"committed", true, nil},
			{"conflict", false, nil},
			{"failed", false, errors.New("offline failure")},
		} {
			test.Run(scenario.name, func(test *testing.T) {
				repo := &walletProtectionRepo{balanceFailureRepo: balanceFailureRepo{balanceApplied: scenario.applied, balanceErr: scenario.err}}
				gateway := &OpenAIGatewayService{rateLimitService: &RateLimitService{accountRepo: repo}}
				gateway.rateLimitService.runtimeBlocker = gateway
				account := &Account{ID: 326, Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
					Credentials: map[string]any{"base_url": "https://fixture.invalid/v1", "pool_mode": true},
					Extra:       map[string]any{UpstreamBillingProbeEnabledExtraKey: enabled}}
				require.Equal(test, enabled, UpstreamBalanceProtectionEnabled(account))
				body := []byte(`{"error":{"message":"Insufficient user balance"}}`)
				require.True(test, gateway.handleOpenAIAccountUpstreamError(context.Background(), account, 403, nil, body))
				require.Equal(test, 1, repo.cooldownCalls+repo.balanceCalls)
				require.Equal(test, enabled, repo.balanceCalls == 1)
				require.Equal(test, scenario.applied, gateway.peekOpenAIAccountRuntimeBlock(account).blocked)
				require.Zero(test, repo.setErrorCalls)
			})
		}
	}
}

func TestUpstreamBalanceProtectionUnknownEvidence(t *testing.T) {
	now := time.Date(2026, 12, 19, 20, 0, 0, 0, time.UTC)
	for _, scenario := range []struct {
		name   string
		change func(*UpstreamBillingProbeSnapshot)
	}{
		{"missing balance", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance = nil }},
		{"expired", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance.FreshUntil = probeTimePtr(now) }},
		{"future", func(snapshot *UpstreamBillingProbeSnapshot) {
			snapshot.LastAttemptAt = now.Add(time.Minute)
			snapshot.Balance.LastAttemptAt = snapshot.LastAttemptAt
			snapshot.Balance.ReceivedAt = probeTimePtr(snapshot.LastAttemptAt)
		}},
		{"skipped usage probe", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.LastAttemptAt = now.Add(time.Second) }},
		{"failed with retained data", func(snapshot *UpstreamBillingProbeSnapshot) {
			snapshot.Balance = upstreamBalanceSnapshotFromResult(upstreamBillingProbeHTTPResult{failure: "request_failed"}, snapshot.Balance, 30, now)
		}},
		{"unsupported", func(snapshot *UpstreamBillingProbeSnapshot) {
			snapshot.Balance.Status = UpstreamBillingProbeStatusUnsupported
		}},
		{"non-success HTTP", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance.HTTPStatus = http.StatusForbidden }},
		{"nonfinite", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance.Data["wallet_balance"] = math.NaN() }},
		{"unknown source", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance.Data["source"] = "custom" }},
		{"unlimited", func(snapshot *UpstreamBillingProbeSnapshot) { snapshot.Balance.Data["unlimited"] = true }},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			for _, amount := range []float64{0, 1} {
				snapshot := &UpstreamBillingProbeSnapshot{LastAttemptAt: now, Balance: &UpstreamBalanceSnapshot{
					Status: UpstreamBillingProbeStatusOK, LastAttemptAt: now, ReceivedAt: probeTimePtr(now), FreshUntil: probeTimePtr(now.Add(time.Hour)),
					Data: map[string]any{"is_valid": true, "wallet_balance": amount, "remaining": amount},
				}}
				scenario.change(snapshot)
				require.False(t, UpstreamBalanceConfirmsExhaustion(snapshot, now))
				require.False(t, UpstreamBalanceAllowsRecovery(snapshot, now))
			}
		})
	}
}

func TestUpstreamBalanceProtectionNewAPI(t *testing.T) {
	now := time.Date(2026, 12, 19, 20, 0, 0, 0, time.UTC)
	active, disabled := 1, 2
	never, soon := int64(-1), now.Add(time.Minute).Unix()
	unlimited, limited := true, false
	zero, positive := 0.0, 1.0
	for _, scenario := range []struct {
		name   string
		wallet float64
		token  NewAPIToken
		want   upstreamBalanceState
	}{
		{"wallet exhausted", 0, NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &unlimited}, upstreamBalanceDepleted},
		{"token exhausted", 1, NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &limited, RemainQuota: &zero}, upstreamBalanceDepleted},
		{"unlimited token ignores unused quota field", 1, NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &unlimited, RemainQuota: &zero}, upstreamBalanceFunded},
		{"unknown token", 0, NewAPIToken{}, upstreamBalanceUnknown},
		{"disabled token", 0, NewAPIToken{Status: &disabled, ExpiredTime: &never, UnlimitedQuota: &limited, RemainQuota: &zero}, upstreamBalanceUnknown},
		{"missing finite quota", 1, NewAPIToken{Status: &active, ExpiredTime: &never, UnlimitedQuota: &limited}, upstreamBalanceUnknown},
		{"token expired after collection", 1, NewAPIToken{Status: &active, ExpiredTime: &soon, UnlimitedQuota: &limited, RemainQuota: &positive}, upstreamBalanceUnknown},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			snapshot := newAPISnapshot(&Account{}, scenario.token, &newAPIData{wallet: scenario.wallet}, 30, now)
			require.Equal(t, scenario.want, upstreamBalanceEvidence(snapshot, now.Add(time.Minute)))
		})
	}
}
