package repository

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"time"

	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	dbaccount "github.com/Wei-Shaw/sub2api/ent/account"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

const walletMonitorStatePrefix = "wallet_monitor_state_v1:"

var walletMonitorScopePattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (repo *accountRepository) ListWalletMonitorAccounts(ctx context.Context) ([]*service.Account, error) {
	rows, err := repo.client.Account.Query().Where(
		dbaccount.DeletedAtIsNil(), dbaccount.PlatformEQ(service.PlatformOpenAI), dbaccount.TypeEQ(service.AccountTypeAPIKey),
		func(selector *entsql.Selector) {
			selector.Where(entsql.ExprP(`extra @> '{"upstream_billing_probe_enabled":true}'::jsonb`))
		},
	).Order(dbent.Asc(dbaccount.FieldID)).All(ctx)
	if err != nil {
		return nil, err
	}
	accounts, err := repo.accountsToService(ctx, rows)
	if err != nil {
		return nil, err
	}
	result := make([]*service.Account, len(accounts))
	for index := range accounts {
		result[index] = &accounts[index]
	}
	return result, nil
}

func decodeWalletMonitorState(raw string) (service.WalletMonitorState, error) {
	var state service.WalletMonitorState
	if json.Unmarshal([]byte(raw), &state) != nil || state.Version < 1 || state.ObservedAt.IsZero() {
		return service.WalletMonitorState{}, errors.New("invalid stored wallet monitor state")
	}
	return state, nil
}

func (repo *accountRepository) LoadWalletMonitorStates(ctx context.Context, scopes []string) (map[string]service.WalletMonitorState, error) {
	states := make(map[string]service.WalletMonitorState, len(scopes))
	if len(scopes) == 0 {
		return states, nil
	}
	keys := make([]string, len(scopes))
	for index, scope := range scopes {
		if !walletMonitorScopePattern.MatchString(scope) {
			return nil, errors.New("invalid wallet monitor scope")
		}
		keys[index] = walletMonitorStatePrefix + scope
	}
	rows, err := repo.sql.QueryContext(ctx, `SELECT key, value FROM settings WHERE key = ANY($1)`, pq.Array(keys))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var key, raw string
		if err := rows.Scan(&key, &raw); err != nil {
			return nil, err
		}
		state, err := decodeWalletMonitorState(raw)
		if err != nil {
			return nil, err
		}
		states[strings.TrimPrefix(key, walletMonitorStatePrefix)] = state
	}
	return states, rows.Err()
}

func saveWalletMonitorState(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) (bool, error) {
	key := walletMonitorStatePrefix + change.Scope
	value, err := json.Marshal(change.State)
	if err != nil {
		return false, err
	}
	var result sql.Result
	if change.PreviousVersion == 0 {
		if change.State.Risk.Recorded != nil {
			return false, nil
		}
		result, err = tx.ExecContext(ctx, `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, key, string(value))
	} else {
		var raw string
		err = tx.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=$1 FOR UPDATE`, key).Scan(&raw)
		if errors.Is(err, sql.ErrNoRows) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		current, decodeErr := decodeWalletMonitorState(raw)
		if decodeErr != nil || current.Version != change.PreviousVersion || !change.State.ObservedAt.After(current.ObservedAt) ||
			!reflect.DeepEqual(current.Risk.Recorded, change.State.Risk.Recorded) {
			return false, decodeErr
		}
		result, err = tx.ExecContext(ctx, `UPDATE settings SET value=$2, updated_at=clock_timestamp() WHERE key=$1`, key, string(value))
	}
	if err != nil {
		return false, err
	}
	affected, err := result.RowsAffected()
	return affected == 1, err
}

func lockWalletMonitorMembers(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) error {
	representative := change.Representative
	site, err := service.CanonicalNewAPISite(representative.GetCredential("base_url"))
	if err != nil {
		return service.ErrUpstreamBillingProbeIdentityChanged
	}
	newAPI := representative.Extra[service.UpstreamBillingProviderExtraKey] == "new_api"
	var profile service.NewAPISiteAuthorization
	if newAPI {
		binding := change.Bindings[representative.ID]
		if binding == nil || binding.Profile.SiteURL != site || len(change.Bindings) != len(change.Accounts) {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		profile = binding.Profile
		var id int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM new_api_site_authorizations
			WHERE id=$1 AND revision=$2 AND site_url=$3 AND upstream_user_id=$4 FOR SHARE`,
			profile.ID, profile.Revision, profile.SiteURL, profile.UserID).Scan(&id); err != nil {
			return err
		}
	} else if len(change.Bindings) != 0 {
		return service.ErrUpstreamBillingProbeIdentityChanged
	}
	ordered := slices.Clone(change.Accounts)
	for _, account := range ordered {
		if account == nil || account.ID <= 0 {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
	}
	slices.SortFunc(ordered, func(left, right *service.Account) int { return cmp.Compare(left.ID, right.ID) })
	found := false
	for index, account := range ordered {
		if index > 0 && ordered[index-1].ID == account.ID {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		if account.ID == representative.ID {
			found = true
			if account != representative && (!account.UpdatedAt.Equal(representative.UpdatedAt) || service.NewAPIAccountFingerprint(account) != service.NewAPIAccountFingerprint(representative)) {
				return service.ErrUpstreamBillingProbeIdentityChanged
			}
			account = representative
		}
		memberSite, err := service.CanonicalNewAPISite(account.GetCredential("base_url"))
		provider := account.Extra[service.UpstreamBillingProviderExtraKey]
		if err != nil || memberSite != site || !service.UpstreamBalanceProtectionEnabled(account) || account.UpdatedAt.IsZero() ||
			account.UpdatedAt.After(change.State.ObservedAt) || (provider == "new_api") != newAPI {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		if !newAPI && ((provider != nil && provider != "" && provider != "sub2api") || account.Extra[service.UpstreamBillingUserIDExtraKey] != nil) {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		enrollment := change.Policy.Accounts[account.ID]
		if enrollment.Role == "retired" || enrollment.Role == "disabled" || (change.VerifiedShared && (newAPI || enrollment.VerifiedWallet == "" ||
			enrollment.VerifiedWallet != change.Policy.Accounts[representative.ID].VerifiedWallet || enrollment.AccountRevision != service.NewAPIAccountFingerprint(account))) {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		if err := matchNewAPIAccountTx(ctx, tx, account); err != nil {
			return err
		}
		extra, err := json.Marshal(account.Extra)
		if err != nil {
			return err
		}
		var matched bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM accounts WHERE id=$1 AND updated_at=$2
			AND status=$3 AND schedulable=$4 AND COALESCE(error_message,'')=$5 AND extra=$6::jsonb
			AND extra @> '{"upstream_billing_probe_enabled":true}'::jsonb)`, account.ID, account.UpdatedAt,
			account.Status, account.Schedulable, account.ErrorMessage, string(extra)).Scan(&matched); err != nil {
			return err
		}
		if !matched {
			return service.ErrUpstreamBillingProbeIdentityChanged
		}
		if newAPI {
			binding := change.Bindings[account.ID]
			if binding == nil || binding.AccountID != account.ID || binding.Profile.ID != profile.ID || binding.Profile.Revision != profile.Revision ||
				binding.Profile.SiteURL != profile.SiteURL || binding.Profile.UserID != profile.UserID || binding.Fingerprint != service.NewAPIAccountFingerprint(account) {
				return service.ErrUpstreamBillingProbeIdentityChanged
			}
			var id int64
			if err := tx.QueryRowContext(ctx, `SELECT account_id FROM new_api_account_bindings WHERE account_id=$1
				AND authorization_id=$2 AND upstream_token_id=$3 AND account_fingerprint=$4 AND token_group=$5
				AND EXISTS (SELECT 1 FROM accounts WHERE id=$1 AND extra->>'upstream_billing_site'=$6
					AND extra->'upstream_billing_user_id'=to_jsonb($7::bigint)) FOR SHARE`,
				account.ID, profile.ID, binding.TokenID, binding.Fingerprint, binding.Group, site, profile.UserID).Scan(&id); err != nil {
				return err
			}
		}
	}
	if !found {
		return service.ErrUpstreamBillingProbeIdentityChanged
	}
	return nil
}

func blockWalletMonitorMembers(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) ([]int64, error) {
	ids := make([]int64, 0, len(change.Accounts))
	var pending []int64
	for _, account := range change.Accounts {
		if account.IsShadow() || account.IsSyntheticUITest() {
			continue
		}
		if account.Status == service.StatusActive {
			ids = append(ids, account.ID)
		} else if account.ID != change.Representative.ID && service.IsUpstreamBalanceRecoveryPending(account) {
			pending = append(pending, account.ID)
		}
	}
	if len(pending) > 0 {
		if _, err := tx.ExecContext(ctx, `UPDATE accounts SET updated_at=GREATEST(clock_timestamp(), updated_at+interval '1 microsecond')
			WHERE id=ANY($1) AND status='error' AND error_message=$2 AND schedulable=TRUE
			AND (auto_pause_on_expired=FALSE OR expires_at IS NULL OR expires_at>clock_timestamp())`,
			pq.Array(pending), service.UpstreamBalanceExhaustedError); err != nil {
			return nil, err
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := tx.QueryContext(ctx, `UPDATE accounts SET status='error', error_message=$2, updated_at=clock_timestamp()
		WHERE id=ANY($1) AND deleted_at IS NULL AND type='apikey' AND platform='openai'
		AND status='active' AND COALESCE(error_message,'')='' AND schedulable=TRUE
		AND extra @> '{"upstream_billing_probe_enabled":true}'::jsonb
		AND (auto_pause_on_expired=FALSE OR expires_at IS NULL OR expires_at>clock_timestamp()) RETURNING id`,
		pq.Array(ids), service.UpstreamBalanceExhaustedError)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var changed []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		changed = append(changed, id)
	}
	return changed, rows.Err()
}

func walletMonitorWithoutToken(data map[string]any) map[string]any {
	wallet := maps.Clone(data)
	delete(wallet, "recovery_ready")
	delete(wallet, "token_quota_exhausted")
	delete(wallet, "expires_at")
	return wallet
}

func walletMonitorAddsTokenEvidence(account *service.Account, previous *service.UpstreamBalanceSnapshot, price *service.UpstreamBillingProbeSnapshot) bool {
	observed := *previous.MonitorAttemptAt
	balance := price.Balance
	if account.Extra[service.UpstreamBillingProviderExtraKey] != "new_api" || previous.Data["source"] != "new_api" ||
		!observed.After(account.UpdatedAt) || !price.LastAttemptAt.Equal(observed) || !previous.LastAttemptAt.Equal(observed) ||
		previous.ReceivedAt == nil || !previous.ReceivedAt.Equal(observed) || previous.Status != service.UpstreamBillingProbeStatusOK ||
		previous.HTTPStatus != 200 || previous.LastError != "" || balance.HTTPStatus != 200 ||
		previous.FreshUntil == nil || balance.FreshUntil == nil || !balance.FreshUntil.Equal(*previous.FreshUntil) {
		return false
	}
	now := time.Now()
	if !service.UpstreamBalanceAllowsRecovery(price, now) && !service.UpstreamBalanceConfirmsExhaustion(price, now) {
		return false
	}
	return reflect.DeepEqual(previous.Data, walletMonitorWithoutToken(balance.Data))
}

func walletMonitorPriceSnapshot(account *service.Account, previousJSON []byte, price *service.UpstreamBillingProbeSnapshot) (stored, evidence *service.UpstreamBillingProbeSnapshot) {
	if price == nil {
		return nil, nil
	}
	var previous struct {
		Balance *service.UpstreamBalanceSnapshot `json:"balance"`
	}
	if json.Unmarshal(previousJSON, &previous) != nil {
		previous.Balance = nil
	}
	prior := previous.Balance
	balance := price.Balance
	if balance == nil || balance.MonitorAttemptAt == nil {
		if prior == nil || prior.MonitorAttemptAt == nil {
			return price, price
		}
		if balance != nil && balance.LastAttemptAt.Equal(price.LastAttemptAt) &&
			(price.LastAttemptAt.After(*prior.MonitorAttemptAt) || walletMonitorAddsTokenEvidence(account, prior, price)) {
			return price, price
		}
	}
	merged := *price
	merged.Balance = prior
	return &merged, nil
}

func walletMonitorPeerEligible(change service.WalletMonitorChange, account *service.Account, peer *service.UpstreamBalanceSnapshot) bool {
	observed := change.State.ObservedAt
	risk := change.State.Risk
	if peer == nil || peer == change.Balance || account.ID == change.Representative.ID || change.Bindings[account.ID] == nil ||
		account.IsShadow() || account.IsSyntheticUITest() || change.State.Depleted || !risk.Valid || risk.Amount <= 0 || !risk.LastAt.Equal(observed) ||
		peer.MonitorAttemptAt == nil || !peer.MonitorAttemptAt.Equal(observed) || change.Balance.MonitorAttemptAt == nil || !change.Balance.MonitorAttemptAt.Equal(observed) {
		return false
	}
	wallet := *change.Balance
	wallet.Data = walletMonitorWithoutToken(wallet.Data)
	raw, valid := wallet.Data["raw_wallet_balance"].(float64)
	if !valid || raw <= 0 || wallet.Data["raw_unit"] != "USD" || wallet.Data["unit"] != risk.Unit || wallet.Data["wallet_balance"] != risk.Amount ||
		change.State.Conversion <= 0 || wallet.Data["display_exchange_rate"] != change.State.Conversion {
		return false
	}
	return walletMonitorAddsTokenEvidence(account, &wallet, &service.UpstreamBillingProbeSnapshot{LastAttemptAt: observed, Balance: peer})
}

func writeWalletMonitorBalance(ctx context.Context, tx *sql.Tx, account *service.Account, observed time.Time, balance service.UpstreamBalanceSnapshot, sharedEmpty bool) (bool, error) {
	if !balance.LastAttemptAt.Equal(observed) || (balance.MonitorAttemptAt != nil && !balance.MonitorAttemptAt.Equal(observed)) {
		return false, service.ErrUpstreamBillingProbeIdentityChanged
	}
	balance.MonitorAttemptAt = &observed
	previousJSON, err := json.Marshal(account.Extra[service.UpstreamBillingProbeExtraKey])
	if err != nil {
		return false, err
	}
	var previous struct {
		Balance *service.UpstreamBalanceSnapshot `json:"balance"`
	}
	if err := json.Unmarshal(previousJSON, &previous); err != nil {
		return false, errors.New("invalid previous wallet snapshot")
	}
	if previous.Balance != nil && !observed.After(previous.Balance.LastAttemptAt) {
		return false, service.ErrUpstreamBillingProbeIdentityChanged
	}
	if balance.Status != service.UpstreamBillingProbeStatusOK {
		balance.Data, balance.ReceivedAt, balance.FreshUntil = nil, nil, nil
		if previous.Balance != nil {
			balance.Data, balance.ReceivedAt, balance.FreshUntil = previous.Balance.Data, previous.Balance.ReceivedAt, previous.Balance.FreshUntil
		}
	} else if (balance.Data["source"] == "new_api") != (account.Extra[service.UpstreamBillingProviderExtraKey] == "new_api") {
		return false, service.ErrUpstreamBillingProbeIdentityChanged
	}
	payload, err := json.Marshal(balance)
	if err != nil {
		return false, err
	}
	if !sharedEmpty {
		snapshot := &service.UpstreamBillingProbeSnapshot{LastAttemptAt: observed, Balance: &balance}
		if err := applyUpstreamBalanceInTx(ctx, tx, account, snapshot); err != nil {
			return false, err
		}
	}
	var status string
	err = tx.QueryRowContext(ctx, `UPDATE accounts SET extra=jsonb_set(extra, '{upstream_billing_probe}',
		COALESCE(NULLIF(extra->'upstream_billing_probe','null'::jsonb),'{}'::jsonb) || jsonb_build_object('balance', $2::jsonb))
		WHERE id=$1 RETURNING status`, account.ID, string(payload)).Scan(&status)
	return !sharedEmpty && status != account.Status, err
}

func writeWalletMonitorBalances(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) ([]int64, error) {
	sharedEmpty := change.ConfirmedWalletEmpty(time.Now())
	updated, err := writeWalletMonitorBalance(ctx, tx, change.Representative, change.State.ObservedAt, *change.Balance, sharedEmpty)
	if err != nil {
		return nil, err
	}
	if sharedEmpty {
		return blockWalletMonitorMembers(ctx, tx, change)
	}
	var changed []int64
	if updated {
		changed = append(changed, change.Representative.ID)
	}
	for _, account := range change.Accounts {
		peer := change.PeerBalances[account.ID]
		if !walletMonitorPeerEligible(change, account, peer) {
			continue
		}
		updated, err := writeWalletMonitorBalance(ctx, tx, account, change.State.ObservedAt, *peer, false)
		if err != nil {
			return nil, err
		}
		if updated {
			changed = append(changed, account.ID)
		}
	}
	return changed, nil
}

func (repo *accountRepository) SaveWalletMonitor(ctx context.Context, change service.WalletMonitorChange) (bool, error) {
	db, ok := repo.sql.(*sql.DB)
	if !ok || db == nil || dbent.TxFromContext(ctx) != nil || !walletMonitorScopePattern.MatchString(change.Scope) ||
		change.Representative == nil || len(change.Accounts) == 0 || change.State.ObservedAt.IsZero() ||
		change.State.Version <= 0 || change.State.Version != change.PreviousVersion+1 {
		return false, errors.New("invalid wallet monitor update")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var raw string
	err = tx.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=$1 FOR SHARE`, service.SettingKeyUpstreamBillingProbeSettings).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !service.WalletMonitorPolicyMatches(raw, change.Policy)) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	applied, err := saveWalletMonitorState(ctx, tx, change)
	if err != nil || !applied {
		return false, err
	}
	var changed []int64
	if err = lockWalletMonitorMembers(ctx, tx, change); err == nil && change.Balance != nil {
		changed, err = writeWalletMonitorBalances(ctx, tx, change)
	}
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, service.ErrUpstreamBillingProbeIdentityChanged) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	slices.Sort(changed)
	for _, accountID := range changed {
		if err := enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountChanged, &accountID, nil, nil); err != nil {
			return false, err
		}
	}
	if err := reconcileWalletMonitorEvent(ctx, tx, change); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	if len(changed) > 0 {
		repo.syncSchedulerAccountSnapshots(ctx, changed)
	}
	return true, nil
}
