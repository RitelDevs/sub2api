package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/nativeipv6"
	"github.com/stretchr/testify/require"
)

type astraSchedulingRepo struct {
	AccountRepository
	accounts map[int64]*Account
	writes   []bool
	fail     bool
}

func (r *astraSchedulingRepo) GetByID(_ context.Context, id int64) (*Account, error) {
	return r.accounts[id], nil
}
func (r *astraSchedulingRepo) SetSchedulable(_ context.Context, id int64, enabled bool) error {
	r.writes = append(r.writes, enabled)
	if r.fail {
		return errors.New("offline")
	}
	r.accounts[id].Schedulable = enabled
	return nil
}
func TestAstraAccountSchedulingIgnoresProbeState(t *testing.T) {
	for _, mode := range []string{"account", "model", "groups"} {
		t.Run(mode, func(t *testing.T) {
			settings := config.AstraRoutingSettings{AccountScheduling: true, SchedulingMode: mode, Revision: "one", CookiePool: config.CodexGatewayPinConfig{Enabled: true, TargetAccountIDs: []int64{300}}}
			cfg := &config.Config{}
			cfg.SetAstraRoutingLoader(func(context.Context) config.AstraRoutingSettings { return settings })
			target := &Account{ID: 300, Schedulable: true, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive}
			repo := &astraModeRepo{astraSchedulingRepo: astraSchedulingRepo{accounts: map[int64]*Account{300: target}}}
			svc := &AccountTestService{cfg: cfg, accountRepo: repo}
			for range 2 {
				svc.syncAstraAccountScheduling(t.Context())
				require.True(t, target.Schedulable)
				target.Schedulable = false
				svc.syncAstraAccountScheduling(t.Context())
				require.False(t, target.Schedulable)
				target.Schedulable = true
			}
			require.Zero(t, repo.calls)
			require.Empty(t, repo.writes)
		})
	}
}

func TestAstraSchedulingTogglePreservesRevisionAndSkipsPreparation(t *testing.T) {
	repo := &astraSettingsRepo{codexPolicyMigrationRepoStub: &codexPolicyMigrationRepoStub{values: map[string]string{}}}
	cfg := &config.Config{}
	svc := NewSettingService(repo, cfg)
	settings, err := svc.SetAstraRouting(t.Context(), config.AstraRoutingSettings{CookiePool: config.CodexGatewayPinConfig{Enabled: true, SourceAccountIDs: []int64{299}, TargetAccountIDs: []int64{300}}})
	require.NoError(t, err)
	revision := settings.Revision
	for _, enabled := range []bool{true, false} {
		settings.AccountScheduling = enabled
		settings, err = svc.SetAstraRouting(t.Context(), settings)
		require.NoError(t, err)
		require.Equal(t, revision, settings.Revision)
		require.Equal(t, enabled, cfg.AstraRouting(t.Context()).AccountScheduling)
	}
}

func TestAstraSchedulingStaleSaveAndShutdown(t *testing.T) {
	settings := config.AstraRoutingSettings{AccountScheduling: true, Revision: "one", CookiePool: config.CodexGatewayPinConfig{Enabled: true, TargetAccountIDs: []int64{300}}}
	cfg := &config.Config{}
	cfg.SetAstraRoutingLoader(func(context.Context) config.AstraRoutingSettings { return settings })
	newer := settings
	newer.AccountScheduling = false
	repo := &astraSchedulingRepo{accounts: map[int64]*Account{300: {ID: 300, Schedulable: true}}}
	svc := &AccountTestService{cfg: cfg, accountRepo: repo, settingService: &SettingService{astraRoutingCache: &newer}}
	svc.syncAstraAccountScheduling(t.Context())
	require.Empty(t, repo.writes, "off save supersedes stale work")
	stop := svc.startAstraAccountScheduling()
	stop()
	stop() // Idempotent lifecycle cleanup.
	require.Empty(t, repo.writes)
}

func (r *astraSchedulingRepo) ListByPlatform(_ context.Context, _ string) ([]Account, error) {
	var accounts []Account
	for _, a := range r.accounts {
		accounts = append(accounts, *a)
	}
	return accounts, nil
}
func TestTicketPoolSchedulingSelfWithoutCookiePool(t *testing.T) {
	for _, mode := range []string{"account", "model", "groups"} {
		for _, acquisition := range []string{"self"} {
			t.Run(mode+"/"+acquisition, func(t *testing.T) {
				gateway, _, seed := ownAstraTicketFixture(t)
				settings := config.AstraRoutingSettings{TicketPoolScheduling: true, SchedulingMode: mode, SchedulingGroupIDs: []int64{9}, Revision: "pool"}
				gateway.cfg.SetAstraRoutingLoader(func(context.Context) config.AstraRoutingSettings { return settings })
				a := ticketTestAccount(1)
				a.Status = StatusActive
				a.Schedulable = true
				repo := &poolSchedulingTestRepo{astraSchedulingRepo: astraSchedulingRepo{accounts: map[int64]*Account{1: a}}}
				gateway.accountRepo = repo
				ticket := *seed
				ticket.Acquisition = acquisition
				ticket.Identity = ticketIdentity(a)
				gateway.openaiCodexTickets.Store(openAICodexTicketKey(1, "gpt-6-astra"), &ticket)
				svc := &AccountTestService{cfg: gateway.cfg, accountRepo: repo, openaiGatewayService: gateway}
				svc.syncAstraAccountScheduling(t.Context())
				require.Equal(t, []bool{acquisition == "self"}, repo.ready)
				require.NoError(t, gateway.checkAstraSchedulingRoute(t.Context(), a))
				ticket.ExpiresAt = time.Now().Add(-time.Second)
				gateway.openaiCodexTickets.Store(openAICodexTicketKey(1, "gpt-6-astra"), &ticket)
				svc.syncAstraAccountScheduling(t.Context())
				require.Equal(t, []bool{acquisition == "self", false}, repo.ready)
				require.NoError(t, gateway.checkAstraSchedulingRoute(t.Context(), a), "expired tickets must not synthesize a route 503")
				settings.TicketPoolScheduling = false
				svc.syncAstraAccountScheduling(t.Context())
				require.Len(t, repo.ready, 2, "disabling ticket scheduling preserves account state")
				settings.TicketPoolScheduling = true
				a.Extra = map[string]any{OpenAICodexSkipHarvestExtraKey: true}
				svc.syncAstraAccountScheduling(t.Context())
				require.Len(t, repo.ready, 2, "manual skip-harvest remains outside pool control")
			})
		}
	}
}

type poolSchedulingTestRepo struct {
	astraSchedulingRepo
	ready []bool
}

func (r *poolSchedulingTestRepo) ApplyAstraScheduling(_ context.Context, _ int64, settings config.AstraRoutingSettings, ready bool) (AstraSchedulingActionResult, error) {
	r.ready = append(r.ready, ready)
	return AstraSchedulingActionResult{Changed: true, Allowed: ready, Action: settings.EffectiveSchedulingMode()}, nil
}

func TestTicketPoolSchedulingExcludesNativeIPv6(t *testing.T) {
	gateway, repo, _ := ownAstraTicketFixture(t)
	a := repo.accounts[1]
	settings := config.AstraRoutingSettings{TicketPoolScheduling: true}
	require.True(t, gateway.ticketPoolSchedulingReady(a, settings))
	a.Proxy = &Proxy{ID: 1, Protocol: nativeipv6.Scheme, Host: "2001:db8::1", Status: StatusActive}
	a.ProxyID = &a.Proxy.ID
	require.False(t, a.RequireInitialProxy())
	require.False(t, gateway.ticketPoolSchedulingIncludes(t.Context(), a, settings))
	require.False(t, gateway.ticketPoolSchedulingReady(a, settings))
}

func TestTicketPoolSchedulingExcludesMandatoryBorrow(t *testing.T) {
	gateway, _, seed := ownAstraTicketFixture(t)
	settings := config.AstraRoutingSettings{TicketPoolScheduling: true, Revision: "ordinary-pool"}
	gateway.cfg.SetAstraRoutingLoader(func(context.Context) config.AstraRoutingSettings { return settings })
	account := ticketTestAccount(1)
	account.Status = StatusActive
	account.Extra = map[string]any{GatewayBorrowModelsKey: []string{"gpt-6-astra", "gpt-6.1-sol"}}
	repo := &poolSchedulingTestRepo{astraSchedulingRepo: astraSchedulingRepo{accounts: map[int64]*Account{1: account}}}
	gateway.accountRepo = repo
	ticket := *seed
	ticket.Identity = ticketIdentity(account)
	gateway.openaiCodexTickets.Store(openAICodexTicketKey(1, "gpt-6-astra"), &ticket)
	svc := &AccountTestService{cfg: gateway.cfg, accountRepo: repo, openaiGatewayService: gateway}
	svc.syncAstraAccountScheduling(t.Context())
	require.Empty(t, repo.ready, "own transport ticket cannot re-enable a mandatory account")
	require.False(t, gateway.ticketPoolSchedulingReady(account, settings))
}

func TestTicketPoolSchedulingExcludesConfiguredStrictTargetBeforePolicySync(t *testing.T) {
	settings := config.AstraRoutingSettings{
		AutoQuality:          true,
		QualityMode:          config.GatewayBorrowAccountQualityMode,
		TicketPoolScheduling: true,
		Revision:             "pending-quality",
		CookiePool:           config.CodexGatewayPinConfig{Enabled: true, SourceAccountIDs: []int64{2}, TargetAccountIDs: []int64{1}},
	}
	gateway, repo, _ := ownAstraTicketFixture(t)
	account := repo.accounts[1]
	require.False(t, gateway.ticketPoolSchedulingIncludes(t.Context(), account, settings))
	require.False(t, gateway.ticketPoolSchedulingReady(account, settings))
	resolved, err := config.ResolveAstraDependencies(settings)
	require.NoError(t, err)
	require.Empty(t, resolved.CookiePool, "retired cookie-pool settings must be stripped")
}

func TestTicketPoolSchedulingReusesValidatedSettingsDuringWrite(t *testing.T) {
	gateway, fixture, _ := ownAstraTicketFixture(t)
	account := fixture.accounts[1]
	account.Status = StatusActive
	settings := config.AstraRoutingSettings{TicketPoolScheduling: true, Revision: "pool"}
	service := &SettingService{astraRoutingCache: &settings}
	gateway.cfg.SetAstraRoutingLoader(func(context.Context) config.AstraRoutingSettings {
		require.True(t, service.astraRoutingMu.TryLock(), "loading routing settings while holding the write lock would deadlock")
		service.astraRoutingMu.Unlock()
		return settings
	})
	repo := &poolSchedulingTestRepo{astraSchedulingRepo: astraSchedulingRepo{accounts: map[int64]*Account{account.ID: account}}}
	svc := &AccountTestService{cfg: gateway.cfg, accountRepo: repo, openaiGatewayService: gateway, settingService: service}
	svc.syncAstraAccountScheduling(t.Context())
	require.Equal(t, []bool{true}, repo.ready)
}
