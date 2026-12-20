package service

import (
	"bytes"
	"context"
	"encoding/json"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
)

type walletMonitorContextKey uint8

const (
	walletMonitorBindingKey walletMonitorContextKey = iota
	walletMonitorRunKey
	walletMonitorRateOnlyKey
	walletMonitorHTTPKey
)

func withWalletMonitorBinding(ctx context.Context, binding *NewAPIAccountBinding) context.Context {
	return context.WithValue(ctx, walletMonitorBindingKey, binding)
}

func withWalletMonitorRun(ctx context.Context) context.Context {
	return context.WithValue(ctx, walletMonitorRunKey, &sync.Map{})
}

func withWalletMonitorRateOnly(ctx context.Context) context.Context {
	return context.WithValue(ctx, walletMonitorRateOnlyKey, true)
}

type walletMonitorProfileKey struct {
	id, revision, userID int64
	site                 string
}

type walletMonitorSample struct {
	wallet *newAPIData
	at     time.Time
	status int
}

type walletMonitorProfile struct {
	once       sync.Once
	mu         sync.Mutex
	sample     *walletMonitorSample
	freshUntil time.Time
	notBefore  time.Time
	limited    bool

	inventoryOnce sync.Once
	inventoryAt   time.Time
	inventory     []NewAPIToken
	inventoryErr  error
	byMask        map[string]*NewAPIToken
	receipts      map[*UpstreamBalanceSnapshot]bool
}

func walletMonitorProfileID(binding *NewAPIAccountBinding) walletMonitorProfileKey {
	auth := binding.Profile
	return walletMonitorProfileKey{id: auth.ID, revision: auth.Revision, userID: auth.UserID, site: auth.SiteURL}
}

func walletMonitorProfileFor(ctx context.Context, binding *NewAPIAccountBinding) *walletMonitorProfile {
	profiles, _ := ctx.Value(walletMonitorRunKey).(*sync.Map)
	if binding == nil || profiles == nil {
		return nil
	}
	profile, _ := profiles.LoadOrStore(walletMonitorProfileID(binding), &walletMonitorProfile{})
	return profile.(*walletMonitorProfile)
}

func (profile *walletMonitorProfile) registerInventory(observed *UpstreamBalanceSnapshot, tokens []NewAPIToken) {
	profile.mu.Lock()
	defer profile.mu.Unlock()
	if profile.byMask == nil {
		profile.byMask = make(map[string]*NewAPIToken, len(tokens))
		profile.receipts = make(map[*UpstreamBalanceSnapshot]bool)
		for index := range tokens {
			mask := newAPIKey(tokens[index].Key)
			if _, duplicate := profile.byMask[mask]; duplicate {
				profile.byMask[mask] = nil
			} else {
				profile.byMask[mask] = &tokens[index]
			}
		}
	}
	profile.receipts[observed] = true
}

func (profile *walletMonitorProfile) verifiedToken(account *Account, binding *NewAPIAccountBinding, observed *UpstreamBalanceSnapshot, now time.Time) *NewAPIToken {
	if !UpstreamBalanceProtectionEnabled(account) || !upstreamBillingProbeCollectible(account) || account.ID <= 0 ||
		account.IsShadow() || account.IsSyntheticUITest() || !account.Schedulable || account.UpdatedAt.IsZero() ||
		(account.ProxyID != nil && (account.Proxy == nil || account.Proxy.ID != *account.ProxyID)) || !walletMonitorBindingMatches(account, binding) {
		return nil
	}
	key := newAPIKey(account.GetCredential("api_key"))
	mask := maskNewAPIKey(key)
	if mask == "" || key == mask {
		return nil
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	read := profile.sample
	if profile.limited || !profile.receipts[observed] || read == nil || read.wallet == nil || read.wallet.rawWallet <= 0 || read.wallet.wallet <= 0 ||
		!read.at.After(account.UpdatedAt) || profile.inventoryAt.Before(read.at) || profile.inventoryAt.After(now) ||
		observed.ReceivedAt == nil || !observed.ReceivedAt.Equal(read.at) || !observed.LastAttemptAt.Equal(read.at) {
		return nil
	}
	matched := profile.byMask[mask]
	if matched == nil || matched.ID != binding.TokenID {
		return nil
	}
	return matched
}

func walletMonitorPeerBalance(ctx context.Context, account *Account, binding *NewAPIAccountBinding, observed *UpstreamBalanceSnapshot, now time.Time) *UpstreamBalanceSnapshot {
	if ctx == nil || ctx.Err() != nil || binding == nil || observed == nil || observed.Status != UpstreamBillingProbeStatusOK ||
		observed.LastError != "" || observed.HTTPStatus != http.StatusOK || !opsFresh(observed.ReceivedAt, observed.FreshUntil, now) ||
		observed.MonitorAttemptAt == nil || !observed.MonitorAttemptAt.Equal(observed.LastAttemptAt) {
		return nil
	}
	profiles, _ := ctx.Value(walletMonitorRunKey).(*sync.Map)
	if profiles == nil {
		return nil
	}
	entry, found := profiles.Load(walletMonitorProfileID(binding))
	if !found {
		return nil
	}
	profile := entry.(*walletMonitorProfile)
	token := profile.verifiedToken(account, binding, observed, now)
	if token == nil {
		return nil
	}
	data := newAPIWalletBalanceData(profile.sample.wallet)
	for key, expected := range data {
		if observed.Data[key] != expected {
			return nil
		}
	}
	for key := range observed.Data {
		if _, known := data[key]; !known && key != "recovery_ready" && key != "token_quota_exhausted" && key != "expires_at" {
			return nil
		}
	}
	applyNewAPITokenEvidence(data, *token, now)
	result := &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, HTTPStatus: http.StatusOK, Data: data,
		LastAttemptAt: observed.LastAttemptAt, ReceivedAt: probeTimePtr(*observed.ReceivedAt),
		MonitorAttemptAt: probeTimePtr(*observed.MonitorAttemptAt), FreshUntil: probeTimePtr(*observed.FreshUntil)}
	if upstreamBalanceEvidence(&UpstreamBillingProbeSnapshot{LastAttemptAt: observed.LastAttemptAt, Balance: result}, now) == upstreamBalanceUnknown {
		return nil
	}
	return result
}

func (profile *walletMonitorProfile) blocked() bool {
	profile.mu.Lock()
	defer profile.mu.Unlock()
	return profile.limited
}

func walletMonitorHasSample(ctx context.Context, binding *NewAPIAccountBinding) bool {
	profile := walletMonitorProfileFor(ctx, binding)
	if profile == nil {
		return false
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	return !profile.limited && profile.sample != nil && profile.sample.wallet != nil
}

func walletMonitorRetryAfter(ctx context.Context, binding *NewAPIAccountBinding) time.Time {
	profile := walletMonitorProfileFor(ctx, binding)
	if profile == nil {
		return time.Time{}
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	return profile.notBefore
}

func setWalletMonitorFreshUntil(ctx context.Context, binding *NewAPIAccountBinding, until time.Time) {
	profile := walletMonitorProfileFor(ctx, binding)
	if profile == nil {
		return
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	if profile.sample != nil && profile.sample.wallet != nil && until.After(profile.sample.at) &&
		(profile.freshUntil.IsZero() || until.Before(profile.freshUntil)) {
		profile.freshUntil = until
	}
}

type walletMonitorHTTP struct {
	profile    *walletMonitorProfile
	now        time.Time
	clock      func() time.Time
	status     int
	wallet     bool
	sample     *walletMonitorSample
	freshUntil time.Time
}

func walletMonitorNotBefore(headers http.Header, now time.Time) time.Time {
	if delay := retryAfter(headers, now); delay > 0 {
		return now.Add(delay)
	}
	return time.Time{}
}

func (observation *walletMonitorHTTP) observe(status int, headers http.Header) {
	observation.status = status
	if status >= 200 && status < 300 {
		return
	}
	received := time.Now().UTC()
	if observation.clock != nil {
		received = observation.clock().UTC()
	}
	deadline := walletMonitorNotBefore(headers, received)
	if status == http.StatusTooManyRequests && deadline.IsZero() {
		deadline = received.Add(walletFast)
	}
	if status == http.StatusTooManyRequests || !deadline.IsZero() {
		profile := observation.profile
		profile.mu.Lock()
		defer profile.mu.Unlock()
		profile.limited = true
		if deadline.After(profile.notBefore) {
			profile.notBefore = deadline
		}
	}
}

func walletMonitorRateObservation(ctx context.Context, account *Account, binding *NewAPIAccountBinding, now time.Time) (*walletMonitorHTTP, error) {
	rateOnly, _ := ctx.Value(walletMonitorRateOnlyKey).(bool)
	profile := walletMonitorProfileFor(ctx, binding)
	if profile == nil {
		if !rateOnly {
			return nil, nil
		}
		profile = &walletMonitorProfile{}
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	if profile.limited {
		return nil, newAPIError("wallet_retry_pending")
	}
	if !rateOnly && profile.sample == nil {
		return nil, nil
	}
	if !rateOnly && !UpstreamBalanceProtectionEnabled(account) {
		return nil, nil
	}
	if !walletMonitorBindingMatches(account, binding) {
		return nil, ErrUpstreamBillingProbeIdentityChanged
	}
	observation := &walletMonitorHTTP{profile: profile, now: now}
	if !rateOnly && profile.sample.wallet != nil && !account.UpdatedAt.IsZero() && profile.sample.at.After(account.UpdatedAt) &&
		!profile.sample.at.After(now) && profile.freshUntil.After(now) {
		observation.sample = profile.sample
		observation.freshUntil = profile.freshUntil
	}
	return observation, nil
}

func walletMonitorFinishRate(ctx context.Context, account *Account, snapshot *UpstreamBillingProbeSnapshot) error {
	observation, _ := ctx.Value(walletMonitorHTTPKey).(*walletMonitorHTTP)
	if observation == nil || observation.wallet {
		return nil
	}
	observation.profile.mu.Lock()
	deadline := observation.profile.notBefore
	observation.profile.mu.Unlock()
	if deadline.After(snapshot.NextProbeAt) {
		snapshot.NextProbeAt = deadline
	}
	if observation.status == http.StatusTooManyRequests {
		snapshot.HTTPStatus = observation.status
	}
	balance := snapshot.Balance
	if observation.sample != nil && balance != nil && balance.Status == UpstreamBillingProbeStatusOK &&
		!observation.profile.inventoryAt.Before(observation.sample.at) &&
		(balance.Data["recovery_ready"] == true || balance.Data["token_quota_exhausted"] == true) {
		snapshot.LastAttemptAt = observation.sample.at
		balance.LastAttemptAt = observation.sample.at
		balance.ReceivedAt = probeTimePtr(observation.sample.at)
		balance.FreshUntil = probeTimePtr(observation.freshUntil)
		balance.HTTPStatus = observation.sample.status
		return nil
	}
	snapshot.Balance = nil
	if previous := opsBalanceProbeSnapshot(account.Extra); previous != nil {
		snapshot.Balance = previous.Balance
		if snapshot.Balance != nil && snapshot.Balance.MonitorAttemptAt == nil && upstreamBalanceEvidence(snapshot, observation.now) != upstreamBalanceUnknown {
			return ErrUpstreamBillingProbeIdentityChanged
		}
	}
	return nil
}

func walletMonitorObject(body []byte, keys ...string) map[string]json.RawMessage {
	var fields map[string]json.RawMessage
	if !utf8.Valid(body) || json.Unmarshal(body, &fields) != nil {
		return nil
	}
	for field := range fields {
		for _, key := range keys {
			if field != key && strings.EqualFold(field, key) {
				return nil
			}
		}
	}
	return fields
}

func walletMonitorCurrencyKnown(settings newAPIWalletSettings, unit string) bool {
	switch strings.ToUpper(strings.TrimSpace(settings.QuotaDisplayType)) {
	case "USD":
		return unit == "USD"
	case "CNY":
		return unit == "CNY"
	case "CUSTOM":
		return unit != "" && !strings.EqualFold(unit, "USD") && unit == strings.TrimSpace(settings.CustomCurrencySymbol)
	}
	return false
}

func walletMonitorMaskedInventory(data json.RawMessage, userID int64) bool {
	if len(data) == 0 {
		return false
	}
	if data[0] != '[' {
		page := walletMonitorObject(data, "items", "total", "p", "page", "page_size")
		if page["p"] != nil && page["page"] != nil && !bytes.Equal(page["p"], page["page"]) {
			return false
		}
		data = page["items"]
	}
	var entries []json.RawMessage
	if json.Unmarshal(data, &entries) != nil || entries == nil {
		return false
	}
	for _, entry := range entries {
		fields := walletMonitorObject(entry, "id", "user_id", "key", "status", "expired_time", "unlimited_quota", "remain_quota")
		var owner int64
		if fields["user_id"] != nil && (json.Unmarshal(fields["user_id"], &owner) != nil || owner != userID) {
			return false
		}
		mask := fields["key"]
		if len(mask) < 2 || mask[0] != '"' || mask[len(mask)-1] != '"' || bytes.ContainsRune(mask, '\\') {
			return false
		}
		mask = bytes.TrimPrefix(mask[1:len(mask)-1], []byte("sk-"))
		if len(mask) != 18 || !bytes.Equal(mask[4:14], []byte("**********")) || bytes.Count(mask, []byte("*")) != 10 {
			return false
		}
	}
	return true
}

func walletMonitorNewAPIEnvelope(path string, userID int64, body []byte) bool {
	if !apicompat.HasUniqueJSONMembers(body) {
		return false
	}
	fields := walletMonitorObject(body, "success", "data", "error")
	if string(fields["success"]) != "true" || (fields["error"] != nil && string(fields["error"]) != "null") {
		return false
	}
	switch path {
	case "/api/status":
		return walletMonitorObject(fields["data"], "quota_per_unit", "quota_display_type", "usd_exchange_rate", "custom_currency_exchange_rate", "custom_currency_symbol") != nil
	case "/api/user/self":
		return walletMonitorObject(fields["data"], "id", "quota") != nil
	}
	if strings.HasPrefix(path, "/api/token/?") {
		return walletMonitorMaskedInventory(fields["data"], userID)
	}
	return false
}

func walletMonitorUsageData(body []byte, now time.Time) map[string]any {
	fields := walletMonitorObject(body, "mode", "isValid", "balance", "remaining", "unit", "status", "success", "error", "quota", "subscription", "rate_limits", "expires_at", "unlimited")
	for field := range fields {
		switch strings.ToLower(field) {
		case "quota", "subscription", "rate_limits", "unlimited", "quota_limit", "quota_used", "key_status", "windows", "wallet_balance":
			return nil
		}
	}
	data, err := parseUpstreamBalanceResponse(body)
	if fields == nil || err != nil || data["is_valid"] != true || data["mode"] != "unrestricted" || data["wallet_balance"] == nil ||
		data["remaining"] != data["wallet_balance"] || (fields["status"] != nil && data["key_status"] != StatusAPIKeyActive) {
		return nil
	}
	var unit string
	if json.Unmarshal(fields["unit"], &unit) != nil || unit == "" || len(unit) > upstreamBalanceProbeMaxTokenLength ||
		unit != sanitizeUpstreamBalanceText(unit, upstreamBalanceProbeMaxTokenLength) {
		return nil
	}
	data["unit"] = unit
	if fields["expires_at"] != nil {
		expiry, _ := data["expires_at"].(string)
		until, err := time.Parse(time.RFC3339, expiry)
		if err != nil || !until.After(now) {
			return nil
		}
	}
	return data
}

func walletMonitorBindingMatches(account *Account, binding *NewAPIAccountBinding) bool {
	if binding == nil || binding.AccountID != account.ID || binding.TokenID <= 0 || binding.Profile.ID <= 0 ||
		binding.Profile.Revision <= 0 || binding.Profile.UserID <= 0 || binding.Profile.Ciphertext == "" ||
		binding.Fingerprint != NewAPIAccountFingerprint(account) || account.Extra[UpstreamBillingProviderExtraKey] != "new_api" {
		return false
	}
	site, err := CanonicalNewAPISite(account.GetCredential("base_url"))
	if err != nil || site != binding.Profile.SiteURL || account.Extra[UpstreamBillingSiteExtraKey] != site {
		return false
	}
	if userID, ok := account.Extra[UpstreamBillingUserIDExtraKey].(float64); ok && (userID >= 1<<53 || userID != math.Trunc(userID)) {
		return false
	}
	_, _, userID := accountOpsUpstreamIdentity(account)
	return userID == binding.Profile.UserID
}

func walletMonitorFailure(at time.Time, status int, reason string) *UpstreamBalanceSnapshot {
	return &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusFailed, LastAttemptAt: at, HTTPStatus: status, LastError: reason}
}

func (probe *UpstreamBillingProbeService) collectWalletOnly(ctx context.Context, account *Account, now time.Time) (*UpstreamBalanceSnapshot, time.Time) {
	binding, checked := ctx.Value(walletMonitorBindingKey).(*NewAPIAccountBinding)
	if !checked || probe == nil || ctx.Err() != nil || now.IsZero() || !UpstreamBalanceProtectionEnabled(account) ||
		account.ID <= 0 || !upstreamBillingProbeCollectible(account) || strings.TrimSpace(account.GetCredential("api_key")) == "" ||
		(account.ProxyID != nil && (account.Proxy == nil || account.Proxy.ID != *account.ProxyID)) {
		return walletMonitorFailure(now, 0, "wallet_not_authorized"), time.Time{}
	}
	if binding != nil {
		return probe.collectBoundWallet(ctx, account, binding, now)
	}
	provider := account.Extra[UpstreamBillingProviderExtraKey]
	if (provider != nil && provider != "" && provider != "sub2api") || account.Extra[UpstreamBillingUserIDExtraKey] != nil {
		return walletMonitorFailure(now, 0, "wallet_identity_changed"), time.Time{}
	}
	target, baseURL, err := probe.billingProbeTarget(account)
	if err != nil || upstreamBillingProbeTargetIsOfficialAPI(baseURL) {
		return walletMonitorFailure(now, 0, "invalid_wallet_target"), time.Time{}
	}
	for name := range account.GetHeaderOverrides() {
		switch name {
		case "authorization", "x-api-key", "api-key", "cookie", "new-api-user":
			return walletMonitorFailure(now, 0, "wallet_identity_changed"), time.Time{}
		}
	}
	result := probe.fetchUpstreamProbeBody(withoutHeaderOverrideRequestScope(ctx), account, target, upstreamBalanceProbeURL(baseURL, now), upstreamBalanceProbeMaxBodyBytes, upstreamBalanceProbeTimeout)
	if result.failure != "" || result.statusCode != http.StatusOK || ctx.Err() != nil {
		return walletMonitorFailure(now, result.statusCode, "wallet_request_failed"), walletMonitorNotBefore(result.header, probe.currentTime().UTC())
	}
	data := walletMonitorUsageData(result.body, now)
	if data == nil {
		return walletMonitorFailure(now, result.statusCode, "invalid_wallet_response"), time.Time{}
	}
	return &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, LastAttemptAt: now, ReceivedAt: probeTimePtr(now), HTTPStatus: result.statusCode, Data: data}, time.Time{}
}

func (probe *UpstreamBillingProbeService) collectBoundWallet(ctx context.Context, account *Account, binding *NewAPIAccountBinding, now time.Time) (*UpstreamBalanceSnapshot, time.Time) {
	if !probe.newAPIFixedKey || probe.newAPIEncryptor == nil || !walletMonitorBindingMatches(account, binding) {
		return walletMonitorFailure(now, 0, "wallet_identity_changed"), time.Time{}
	}
	profile := walletMonitorProfileFor(ctx, binding)
	if profile == nil {
		profile = &walletMonitorProfile{}
	}
	requestCtx, cancel := context.WithTimeout(ctx, upstreamBalanceProbeTimeout)
	defer cancel()
	var secret string
	profile.once.Do(func() {
		read := &walletMonitorSample{at: now}
		var err error
		secret, err = probe.newAPIEncryptor.Decrypt(binding.Profile.Ciphertext)
		if err == nil && strings.TrimSpace(secret) != "" {
			observation := &walletMonitorHTTP{profile: profile, now: now, clock: probe.currentTime, wallet: true}
			walletCtx := context.WithValue(requestCtx, walletMonitorHTTPKey, observation)
			wallet, err := probe.fetchNewAPIWallet(walletCtx, account, binding.Profile.SiteURL, binding.Profile.UserID, secret)
			read.status = observation.status
			if err == nil && requestCtx.Err() == nil && read.status == http.StatusOK {
				read.wallet = wallet
			}
		}
		profile.mu.Lock()
		profile.sample = read
		profile.mu.Unlock()
	})
	profile.mu.Lock()
	read, retryAt := profile.sample, profile.notBefore
	profile.mu.Unlock()
	if read.wallet == nil || ctx.Err() != nil {
		return walletMonitorFailure(read.at, read.status, "new_api_request_failed"), retryAt
	}
	balance := &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, LastAttemptAt: read.at, ReceivedAt: probeTimePtr(read.at), HTTPStatus: read.status, Data: newAPIWalletBalanceData(read.wallet)}
	if read.wallet.rawWallet <= 0 || read.wallet.wallet <= 0 ||
		account.UpdatedAt.IsZero() || !read.at.After(account.UpdatedAt) || read.at.After(now) || profile.blocked() {
		return balance, retryAt
	}
	if secret == "" {
		var err error
		secret, err = probe.newAPIEncryptor.Decrypt(binding.Profile.Ciphertext)
		if err != nil || strings.TrimSpace(secret) == "" {
			return balance, retryAt
		}
	}
	qualification := &walletMonitorHTTP{profile: profile, now: probe.currentTime().UTC(), clock: probe.currentTime}
	tokenCtx := context.WithValue(requestCtx, walletMonitorHTTPKey, qualification)
	tokens, err := probe.fetchNewAPITokens(tokenCtx, account, binding.Profile.SiteURL, binding.Profile.UserID, secret)
	if err == nil && requestCtx.Err() == nil && !profile.inventoryAt.Before(read.at) && !profile.blocked() {
		profile.registerInventory(balance, tokens)
		verifiedAt := probe.currentTime().UTC()
		if matched := profile.verifiedToken(account, binding, balance, verifiedAt); matched != nil {
			applyNewAPITokenEvidence(balance.Data, *matched, verifiedAt)
		}
	}
	profile.mu.Lock()
	defer profile.mu.Unlock()
	return balance, profile.notBefore
}
