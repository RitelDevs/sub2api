package service

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/errgroup"
)

const (
	walletNormal = 15 * time.Minute
	walletFast   = 5 * time.Minute
	walletCold   = 30 * time.Minute
)

type WalletMonitorPolicy struct {
	Enabled     bool                              `json:"enabled"`
	ActiveSince time.Time                         `json:"active_since,omitzero"`
	Accounts    map[int64]WalletMonitorEnrollment `json:"accounts,omitempty"`
}

type WalletMonitorEnrollment struct {
	Role            string `json:"role,omitempty"`
	VerifiedWallet  string `json:"verified_wallet,omitempty"`
	AccountRevision string `json:"account_revision,omitempty"`
}

var walletMonitorAlias = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$`)

func (policy *WalletMonitorPolicy) valid() bool {
	if policy == nil {
		return true
	}
	for id, enrollment := range policy.Accounts {
		if id <= 0 {
			return false
		}
		switch enrollment.Role {
		case "", "active", "temporary", "cold", "disabled", "retired":
		default:
			return false
		}
		if enrollment.VerifiedWallet == "" && enrollment.AccountRevision == "" {
			continue
		}
		pin, err := hex.DecodeString(enrollment.AccountRevision)
		if !walletMonitorAlias.MatchString(enrollment.VerifiedWallet) || err != nil || len(pin) != sha256.Size || hex.EncodeToString(pin) != enrollment.AccountRevision {
			return false
		}
	}
	return true
}

func WalletMonitorPolicyMatches(raw string, expected *WalletMonitorPolicy) bool {
	var current UpstreamBillingProbeSettings
	return json.Unmarshal([]byte(raw), &current) == nil && current.Enabled && sameWalletPolicy(current.WalletMonitor, expected)
}

func sameWalletPolicy(monitor, expected *WalletMonitorPolicy) bool {
	if expected == nil || !expected.Enabled || !expected.valid() || monitor == nil || !monitor.Enabled || !monitor.ActiveSince.Equal(expected.ActiveSince) || len(monitor.Accounts) != len(expected.Accounts) {
		return false
	}
	for id, wanted := range expected.Accounts {
		if enrollment, ok := monitor.Accounts[id]; !ok || enrollment != wanted {
			return false
		}
	}
	return true
}

type WalletMonitorState struct {
	Version     int64           `json:"version"`
	Risk        WalletRiskState `json:"risk"`
	ObservedAt  time.Time       `json:"observed_at"`
	NextAt      time.Time       `json:"next_at"`
	NotBefore   time.Time       `json:"not_before,omitzero"`
	Failures    int             `json:"failures,omitempty"`
	Depleted    bool            `json:"depleted,omitempty"`
	RateLimited bool            `json:"rate_limited,omitempty"`
	Conversion  float64         `json:"conversion,omitempty"`
}

type WalletMonitorChange struct {
	Scope           string
	Policy          *WalletMonitorPolicy
	PreviousVersion int64
	State           WalletMonitorState
	Accounts        []*Account
	Representative  *Account
	Bindings        map[int64]*NewAPIAccountBinding
	Balance         *UpstreamBalanceSnapshot
	PeerBalances    map[int64]*UpstreamBalanceSnapshot
	Event           *WalletRiskEvent
	VerifiedShared  bool
}

type walletMonitorRepository interface {
	ListWalletMonitorAccounts(context.Context) ([]*Account, error)
	LoadWalletMonitorStates(context.Context, []string) (map[string]WalletMonitorState, error)
	SaveWalletMonitor(context.Context, WalletMonitorChange) (bool, error)
}

type walletMonitorPlan struct {
	WalletMonitorChange
	base    time.Duration
	pending bool
	site    string
}

func (change WalletMonitorChange) ConfirmedWalletEmpty(now time.Time) bool {
	balance := change.Balance
	if balance == nil || !change.State.Depleted || !change.State.Risk.Valid || balance.Status != UpstreamBillingProbeStatusOK || balance.LastError != "" ||
		balance.HTTPStatus != 200 || !opsFresh(balance.ReceivedAt, balance.FreshUntil, now) || !balance.ReceivedAt.Equal(change.State.ObservedAt) ||
		!balance.LastAttemptAt.Equal(change.State.ObservedAt) || change.Representative == nil {
		return false
	}
	amount, unit, valid := walletAmount(balance.Data)
	if !valid || amount > 0 || amount != change.State.Risk.Amount || unit != change.State.Risk.Unit || !change.State.Risk.LastAt.Equal(change.State.ObservedAt) {
		return false
	}
	if balance.Data["source"] == "new_api" {
		raw, known := opsNumber(balance.Data["raw_wallet_balance"])
		return known && raw <= 0 && balance.Data["raw_unit"] == "USD" && len(change.Bindings) > 0 && len(change.Bindings) == len(change.Accounts)
	}
	return change.VerifiedShared && len(change.Accounts) > 1 && balance.Data["source"] == nil &&
		UpstreamBalanceConfirmsExhaustion(&UpstreamBillingProbeSnapshot{LastAttemptAt: change.State.ObservedAt, Balance: balance}, now)
}

func walletBusinessInterval(account *Account, policy *WalletMonitorPolicy, now time.Time) time.Duration {
	if policy == nil || !policy.Enabled || !UpstreamBalanceProtectionEnabled(account) || !upstreamBillingProbeCollectible(account) || account.ID <= 0 || account.IsShadow() || account.IsSyntheticUITest() {
		return 0
	}
	switch policy.Accounts[account.ID].Role {
	case "retired", "disabled":
		return 0
	case "cold":
		return walletCold
	case "active", "temporary":
		return walletNormal
	case "":
		if account.Schedulable || IsUpstreamBalanceRecoveryPending(account) || (account.RateLimitResetAt != nil && account.RateLimitResetAt.After(now)) ||
			(account.OverloadUntil != nil && account.OverloadUntil.After(now)) || (account.TempUnschedulableUntil != nil && account.TempUnschedulableUntil.After(now)) ||
			(!policy.ActiveSince.IsZero() && account.LastUsedAt != nil && !account.LastUsedAt.Before(policy.ActiveSince) && !account.LastUsedAt.After(now)) {
			return walletNormal
		}
	}
	return 0
}

func walletAmount(data map[string]any) (float64, string, bool) {
	amount, ok := opsNumber(data["wallet_balance"])
	remaining, valid := opsNumber(data["remaining"])
	unit, _ := data["unit"].(string)
	return amount, unit, ok && valid && amount == remaining && data["is_valid"] == true && data["mode"] == "unrestricted" &&
		data["unlimited"] == nil && data["quota_limit"] == nil && data["quota_used"] == nil && data["windows"] == nil &&
		unit != "" && strings.TrimSpace(unit) == unit && len(unit) <= 32
}

func walletMonitorScope(account *Account, enrollment WalletMonitorEnrollment, binding *NewAPIAccountBinding) string {
	site, err := CanonicalNewAPISite(account.GetCredential("base_url"))
	if err != nil {
		return ""
	}
	var identity string
	provider := account.Extra[UpstreamBillingProviderExtraKey]
	switch {
	case binding != nil:
		if !walletMonitorBindingMatches(account, binding) {
			return ""
		}
		identity = fmt.Sprintf("new-api:%d:%d:%s", binding.Profile.ID, binding.Profile.UserID, site)
	case (provider != nil && provider != "" && provider != "sub2api") || account.Extra[UpstreamBillingUserIDExtraKey] != nil:
		return ""
	case enrollment.VerifiedWallet != "" || enrollment.AccountRevision != "":
		if enrollment.AccountRevision != NewAPIAccountFingerprint(account) || !walletMonitorAlias.MatchString(enrollment.VerifiedWallet) {
			return ""
		}
		identity = fmt.Sprintf("verified:%q:%q", site, enrollment.VerifiedWallet)
	default:
		previous := opsBalanceProbeSnapshot(account.Extra)
		if previous == nil || previous.Balance == nil || previous.Balance.ReceivedAt == nil || previous.Balance.ReceivedAt.IsZero() || previous.Balance.Data["source"] != nil {
			return ""
		}
		if _, _, supported := walletAmount(previous.Balance.Data); !supported {
			return ""
		}
		identity = fmt.Sprintf("account:%d:%s", account.ID, NewAPIAccountFingerprint(account))
	}
	digest := sha256.Sum256([]byte(identity))
	return hex.EncodeToString(digest[:])
}

func (plan *walletMonitorPlan) interval() time.Duration {
	if plan.pending || plan.State.Depleted || plan.State.Risk.Fast() {
		return walletFast
	}
	return plan.base
}

func (plan *walletMonitorPlan) dueAt() time.Time {
	state := plan.State
	due := state.NextAt
	if earlier := state.ObservedAt.Add(plan.interval()); !state.ObservedAt.IsZero() && earlier.Before(due) {
		due = earlier
	}
	if state.NotBefore.After(due) {
		return state.NotBefore
	}
	return due
}

func (plan *walletMonitorPlan) observe(balance *UpstreamBalanceSnapshot, notBefore, started, now time.Time) {
	state := &plan.State
	prior := state.Risk
	if prior.Valid && !state.ObservedAt.IsZero() && !started.Before(state.ObservedAt.Add(2*plan.interval())) {
		prior.Valid = false
	}
	plan.PreviousVersion = state.Version
	state.Version++
	state.ObservedAt = started
	sample := WalletRiskSample{At: started}
	if balance != nil && balance.Status == UpstreamBillingProbeStatusOK && balance.LastError == "" && balance.LastAttemptAt.Equal(started) && started.After(prior.LastAt) &&
		balance.ReceivedAt != nil && balance.ReceivedAt.Equal(started) && !started.After(now) && now.Sub(started) < 2*walletFast &&
		balance.HTTPStatus == 200 && (balance.FreshUntil == nil || balance.FreshUntil.After(now)) {
		sample.Amount, sample.Unit, sample.Valid = walletAmount(balance.Data)
		if balance.Data["source"] == "new_api" && len(plan.Bindings) > 0 {
			raw, known := opsNumber(balance.Data["raw_wallet_balance"])
			rate, convertible := opsNumber(balance.Data["display_exchange_rate"])
			sample.Valid = sample.Valid && known && balance.Data["raw_unit"] == "USD" && convertible && rate > 0 &&
				(raw > 0) == (sample.Amount > 0) && (raw < 0) == (sample.Amount < 0) && (sample.Unit != "USD" || (rate == 1 && raw == sample.Amount))
			if sample.Valid {
				if rate != state.Conversion {
					prior.Valid = false
				}
				state.Conversion = rate
			}
		} else {
			sample.Valid = sample.Valid && len(plan.Bindings) == 0 && balance.Data["source"] == nil && balance.Data["raw_wallet_balance"] == nil &&
				balance.Data["recovery_ready"] == nil && balance.Data["token_quota_exhausted"] == nil
		}
	}
	state.Risk, plan.Event = AdvanceWalletRisk(prior, sample)
	state.RateLimited = notBefore.After(now) || (balance != nil && balance.HTTPStatus == 429)
	if !sample.Valid || !state.Risk.Valid {
		if balance == nil || balance.Status == UpstreamBillingProbeStatusOK {
			balance = walletMonitorFailure(started, 0, "wallet_unconfirmed")
		}
		state.Failures = min(max(0, state.Failures)+1, 16)
		delay := min(plan.interval()<<(state.Failures-1), upstreamBillingProbeMaxDelay)
		state.NotBefore = now.Add(delay)
		if notBefore.After(state.NotBefore) {
			state.NotBefore = notBefore
		}
		state.NextAt = state.NotBefore
	} else {
		state.Depleted = sample.Amount <= 0
		balance.MonitorAttemptAt = probeTimePtr(started)
		balance.FreshUntil = probeTimePtr(started.Add(2 * walletFast))
		if !state.Depleted && len(plan.Accounts) == 1 && UpstreamBalanceAllowsRecovery(&UpstreamBillingProbeSnapshot{Balance: balance, LastAttemptAt: started}, now) {
			plan.pending = false
		}
		state.Failures, state.NotBefore = 0, time.Time{}
		period := plan.interval()
		state.NextAt = started.Add(period)
		if notBefore.After(now) {
			state.NotBefore = notBefore
			if notBefore.After(state.NextAt) {
				state.NextAt = notBefore
			}
		}
		balance.FreshUntil = probeTimePtr(started.Add(2 * period))
	}
	plan.Balance = balance
}

type walletCycleKey struct{}

type walletCycle struct {
	byAccount       map[int64]*walletMonitorPlan
	mu              sync.RWMutex
	blocked         map[string]time.Time
	policy          *WalletMonitorPolicy
	blockedAccounts int
}

func (cycle *walletCycle) rateBlocked(account *Account, now time.Time) bool {
	if account == nil || !account.IsOpenAIApiKey() {
		return false
	}
	site, err := CanonicalNewAPISite(account.GetCredential("base_url"))
	cycle.mu.RLock()
	defer cycle.mu.RUnlock()
	return err == nil && cycle.blocked[site].After(now)
}

func walletPriceLimit(ctx context.Context, account *Account, snapshot *UpstreamBillingProbeSnapshot, deadline time.Time) {
	cycle, _ := ctx.Value(walletCycleKey{}).(*walletCycle)
	if cycle == nil || !account.IsOpenAIApiKey() || snapshot == nil {
		return
	}
	site, err := CanonicalNewAPISite(account.GetCredential("base_url"))
	if err != nil {
		return
	}
	if deadline.IsZero() && snapshot.HTTPStatus == 429 {
		deadline = snapshot.NextProbeAt
	}
	if !deadline.After(snapshot.LastAttemptAt) {
		return
	}
	snapshot.WalletRetryAt = probeTimePtr(deadline)
	if snapshot.NextProbeAt.Before(deadline) {
		snapshot.NextProbeAt = deadline
	}
	cycle.mu.Lock()
	defer cycle.mu.Unlock()
	if deadline.After(cycle.blocked[site]) {
		cycle.blocked[site] = deadline
	}
}

func walletPriceQueues(ctx context.Context, due []Account) [][]int64 {
	cycle, _ := ctx.Value(walletCycleKey{}).(*walletCycle)
	queues := make([][]int64, 0, len(due))
	indexes := make(map[string]int)
	for index := range due {
		account := &due[index]
		if cycle != nil && account.IsOpenAIApiKey() {
			if site, err := CanonicalNewAPISite(account.GetCredential("base_url")); err == nil {
				if position, exists := indexes[site]; exists {
					queues[position] = append(queues[position], account.ID)
					continue
				}
				indexes[site] = len(queues)
			}
		}
		queues = append(queues, []int64{account.ID})
	}
	return queues
}

func (probe *UpstreamBillingProbeService) walletPlans(ctx context.Context, accounts []*Account, policy *WalletMonitorPolicy, cycle *walletCycle, now time.Time) map[string]*walletMonitorPlan {
	plans := make(map[string]*walletMonitorPlan)
	for _, account := range accounts {
		if account == nil {
			continue
		}
		if snapshot := decodeUpstreamBillingProbeSnapshot(account.Extra); snapshot != nil {
			until := snapshot.WalletRetryAt
			if until == nil && snapshot.HTTPStatus == 429 {
				until = &snapshot.NextProbeAt
			}
			if until != nil && until.After(now) {
				if site, err := CanonicalNewAPISite(account.GetCredential("base_url")); err == nil && until.After(cycle.blocked[site]) {
					cycle.blocked[site] = *until
				}
			}
		}
		period := walletBusinessInterval(account, policy, now)
		if period == 0 {
			continue
		}
		var binding *NewAPIAccountBinding
		if probe.newAPIRepo != nil && account.Extra[UpstreamBillingProviderExtraKey] == "new_api" {
			var err error
			binding, err = probe.newAPIRepo.GetBinding(ctx, account.ID)
			if err != nil {
				continue
			}
		}
		enrollment := policy.Accounts[account.ID]
		scope := walletMonitorScope(account, enrollment, binding)
		if scope == "" {
			continue
		}
		plan := plans[scope]
		if plan == nil {
			site, _ := CanonicalNewAPISite(account.GetCredential("base_url"))
			plan = &walletMonitorPlan{base: period, site: site}
			plan.Scope, plan.Representative = scope, account
			plan.Policy = policy
			plan.VerifiedShared = enrollment.VerifiedWallet != "" && binding == nil
			plans[scope] = plan
		}
		if binding != nil {
			if plan.Bindings == nil {
				plan.Bindings = make(map[int64]*NewAPIAccountBinding)
			}
			plan.Bindings[account.ID] = binding
		}
		plan.Accounts = append(plan.Accounts, account)
		plan.base = min(plan.base, period)
		if IsUpstreamBalanceRecoveryPending(account) {
			plan.pending = true
		}
		cycle.byAccount[account.ID] = plan
	}
	return plans
}

func (probe *UpstreamBillingProbeService) runWalletPlan(ctx context.Context, repo walletMonitorRepository, plan *walletMonitorPlan, policy *WalletMonitorPolicy) error {
	select {
	case probe.probeSlots <- struct{}{}:
		defer func() { <-probe.probeSlots }()
	case <-ctx.Done():
		return ctx.Err()
	}
	started := probe.currentTime().UTC()
	for _, account := range plan.Accounts {
		current, err := probe.accountRepo.GetByID(ctx, account.ID)
		if err != nil || current == nil || current.ID != account.ID || !current.UpdatedAt.Equal(account.UpdatedAt) || walletBusinessInterval(current, policy, started) == 0 ||
			NewAPIAccountFingerprint(current) != NewAPIAccountFingerprint(account) || walletMonitorScope(current, policy.Accounts[account.ID], plan.Bindings[account.ID]) != plan.Scope {
			return ErrUpstreamBillingProbeIdentityChanged
		}
	}
	var waiting []*Account
	for _, account := range plan.Accounts {
		if IsUpstreamBalanceRecoveryPending(account) {
			waiting = append(waiting, account)
		}
	}
	if len(waiting) > 0 {
		plan.Representative = waiting[plan.State.Version%int64(len(waiting))]
	}
	binding := plan.Bindings[plan.Representative.ID]
	settings, err := probe.getSettings(ctx)
	if err != nil || !settings.Enabled || !sameWalletPolicy(settings.WalletMonitor, policy) || ctx.Err() != nil {
		return ErrUpstreamBillingProbeIdentityChanged
	}
	balance, retryAt := probe.collectWalletOnly(withWalletMonitorBinding(ctx, binding), plan.Representative, started)
	finished := probe.currentTime().UTC()
	plan.observe(balance, retryAt, started, finished)
	if binding != nil && plan.State.Risk.Valid && !plan.State.Depleted && len(plan.Accounts) > 1 {
		plan.PeerBalances = make(map[int64]*UpstreamBalanceSnapshot)
		for _, account := range plan.Accounts {
			if account.ID != plan.Representative.ID {
				if peer := walletMonitorPeerBalance(ctx, account, plan.Bindings[account.ID], plan.Balance, finished); peer != nil {
					plan.PeerBalances[account.ID] = peer
				}
			}
		}
	}
	applied, err := repo.SaveWalletMonitor(ctx, plan.WalletMonitorChange)
	if err != nil {
		return err
	}
	if !applied {
		return ErrUpstreamBillingProbeIdentityChanged
	}
	if binding != nil && plan.Balance.MonitorAttemptAt != nil && plan.Balance.FreshUntil != nil {
		setWalletMonitorFreshUntil(ctx, binding, *plan.Balance.FreshUntil)
	}
	return nil
}

func (probe *UpstreamBillingProbeService) runWalletMonitor(ctx context.Context, policy *WalletMonitorPolicy, now time.Time) (context.Context, error) {
	cycle := &walletCycle{byAccount: make(map[int64]*walletMonitorPlan), blocked: make(map[string]time.Time), policy: policy}
	ctx = context.WithValue(withWalletMonitorRun(ctx), walletCycleKey{}, cycle)
	walletCtx, cancel := context.WithTimeout(ctx, upstreamBillingProbeCycleInterval)
	defer cancel()
	repo, ok := probe.accountRepo.(walletMonitorRepository)
	if !ok {
		return ctx, ErrUpstreamBillingProbeUnavailable
	}
	accounts, err := repo.ListWalletMonitorAccounts(walletCtx)
	if err != nil {
		return ctx, err
	}
	plans := probe.walletPlans(walletCtx, accounts, policy, cycle, now)
	keys := make([]string, 0, len(plans))
	for scope := range plans {
		keys = append(keys, scope)
	}
	states, err := repo.LoadWalletMonitorStates(walletCtx, keys)
	if err != nil {
		return ctx, err
	}
	for scope, state := range states {
		if plan := plans[scope]; plan != nil {
			plan.State = state
			if state.RateLimited && state.NotBefore.After(cycle.blocked[plan.site]) {
				cycle.blocked[plan.site] = state.NotBefore
			}
		}
	}
	slices.SortFunc(keys, func(left, right string) int {
		return cmp.Or(plans[left].dueAt().Compare(plans[right].dueAt()), cmp.Compare(left, right))
	})
	bySite := make(map[string][]*walletMonitorPlan)
	remaining := upstreamBillingProbeMaxPerCycle
	for _, key := range keys {
		plan := plans[key]
		if remaining == 0 || plan.dueAt().After(now) {
			break
		}
		if !cycle.blocked[plan.site].After(now) {
			bySite[plan.site] = append(bySite[plan.site], plan)
			remaining--
		}
	}
	var workers errgroup.Group
	workers.SetLimit(upstreamBillingProbeConcurrency)
	for _, queue := range bySite {
		workers.Go(func() error {
			var failed error
			for _, plan := range queue {
				if walletCtx.Err() != nil {
					return errors.Join(failed, walletCtx.Err())
				}
				if err := probe.runWalletPlan(walletCtx, repo, plan, policy); err != nil {
					failed = errors.Join(failed, err)
					plan.Balance = nil
				}
				if plan.State.RateLimited || walletCtx.Err() != nil {
					break
				}
			}
			return failed
		})
	}
	err = workers.Wait()
	for _, plan := range plans {
		if plan.State.RateLimited && plan.State.NotBefore.After(cycle.blocked[plan.site]) {
			cycle.blocked[plan.site] = plan.State.NotBefore
		}
	}
	for _, account := range accounts {
		if cycle.rateBlocked(account, now) {
			cycle.blockedAccounts++
		}
	}
	return ctx, err
}

func walletRateContext(ctx context.Context, account *Account, binding *NewAPIAccountBinding, now time.Time) (context.Context, bool) {
	cycle, _ := ctx.Value(walletCycleKey{}).(*walletCycle)
	if cycle == nil || !account.IsOpenAIApiKey() {
		return ctx, true
	}
	if cycle.rateBlocked(account, now) || walletMonitorRetryAfter(ctx, binding).After(now) {
		return ctx, false
	}
	plan := cycle.byAccount[account.ID]
	if binding != nil && plan != nil && plan.Balance != nil && plan.Balance.MonitorAttemptAt != nil && walletMonitorHasSample(ctx, binding) {
		return ctx, true
	}
	if binding == nil && plan == nil && cycle.policy != nil {
		role := cycle.policy.Accounts[account.ID].Role
		prior := decodeUpstreamBillingProbeSnapshot(account.Extra)
		if role != "retired" && role != "disabled" && prior != nil && prior.Balance != nil && prior.Balance.ReceivedAt != nil {
			data := prior.Balance.Data
			if data["source"] == nil && data["wallet_balance"] == nil && (data["mode"] == "quota_limited" || data["quota_limit"] != nil || data["windows"] != nil || data["unlimited"] == true) {
				return ctx, true
			}
		}
	}
	return withWalletMonitorRateOnly(ctx), true
}
