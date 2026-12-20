package service

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"time"

	"github.com/google/uuid"
)

type AccountAcceptance struct {
	db    *sql.DB
	tests *AccountTestService
	salt  []byte
}

func NewAccountAcceptance(db *sql.DB, tests *AccountTestService, salt string) *AccountAcceptance {
	return &AccountAcceptance{db: db, tests: tests, salt: []byte(salt)}
}

type AcceptanceScope struct {
	Model    string `json:"model"`
	Protocol string `json:"protocol"`
	Suite    string `json:"suite"`
}

type AcceptancePlan struct {
	AcceptanceScope
	ID       string    `json:"id"`
	Requests int       `json:"requests"`
	Estimate string    `json:"estimate"`
	Expires  time.Time `json:"expires"`
}

type AcceptanceRun struct {
	Suite    string    `json:"suite"`
	Outcome  string    `json:"outcome"`
	Requests int       `json:"requests"`
	At       time.Time `json:"at"`
	Stale    bool      `json:"stale"`
}

type AcceptanceEvidence struct {
	Models     []string        `json:"models"`
	Mapped     string          `json:"mapped"`
	Declared   bool            `json:"declared"`
	Levels     []string        `json:"levels"`
	Blocked    string          `json:"blocked"`
	Usage      int             `json:"usage"`
	Complete   int             `json:"complete"`
	Tools      int             `json:"tools"`
	XHigh      int             `json:"xhigh"`
	Disabled   int             `json:"disabled"`
	Persistent int             `json:"persistent"`
	Peak       int64           `json:"peak"`
	Latest     *time.Time      `json:"latest"`
	History    []AcceptanceRun `json:"history"`
}

var acceptanceModel = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$`)
var ErrAcceptanceScope = errors.New("invalid acceptance scope")
var ErrAcceptanceChanged = errors.New("expired, changed or already consumed acceptance plan")

func (scope AcceptanceScope) valid() bool {
	return acceptanceModel.MatchString(scope.Model) && slices.Contains([]string{"http", "sse", "ws"}, scope.Protocol) &&
		slices.Contains([]string{"quick", "basic", "xhigh", "tool"}, scope.Suite)
}

func (scope AcceptanceScope) count() int {
	if scope.Suite == "quick" || scope.Suite == "tool" {
		return 2
	}
	return 1
}

func (runner *AccountAcceptance) load(ctx context.Context, id int64) (*Account, error) {
	if runner == nil || runner.tests == nil || runner.db == nil || len(runner.salt) == 0 || id <= 0 {
		return nil, ErrAcceptanceScope
	}
	account, err := runner.tests.accountRepo.GetByID(ctx, id)
	if err != nil || account == nil || account.ID != id || !account.IsOpenAIApiKey() {
		return nil, ErrAcceptanceScope
	}
	return account, nil
}

func (runner *AccountAcceptance) blocked(account *Account, scope AcceptanceScope) string {
	if account.GetMappedModel(scope.Model) != scope.Model {
		return "mapped"
	}
	if !account.IsModelSupported(scope.Model) || account.IsExcelBPSEnabled() || account.IsSIWCEnabled() || account.HasManagedOpenAIConnections() || account.OpenAIRequestProxyEnabled() || account.IsShadow() || account.IsMultiProtocolAPIKey() || account.GetOpenAIApiKey() == "" || account.ValidateInitialProxy() != nil || (account.ProxyID != nil && account.Proxy == nil) {
		return "configuration"
	}
	if resolveUpstreamProtocol(account, APIProtocolResponses, scope.Model, nil) != APIProtocolResponses {
		return "protocol"
	}
	if scope.Protocol == "ws" && (runner.tests.openaiGatewayService == nil || runner.tests.openaiGatewayService.getOpenAIWSProtocolResolver().Resolve(account).Transport != OpenAIUpstreamTransportResponsesWebsocketV2) {
		return "ws_off"
	}
	return ""
}

func (runner *AccountAcceptance) revision(account *Account, scope AcceptanceScope) string {
	parts := []any{"acceptance-v1", account.ID, account.GetOpenAIBaseURL(), account.GetOpenAIApiKey(), account.GetHeaderOverrides(), account.GetOpenAIUserAgent(), account.ProxyID, account.GetMappedModel(scope.Model), account.IsModelSupported(scope.Model), scope.Model, scope.Protocol, runner.blocked(account, scope), account.Extra["openai_responses_mode"], account.Extra["openai_responses_supported"]}
	if account.Proxy != nil {
		parts = append(parts, account.Proxy.URL())
	}
	if scope.Protocol == "ws" {
		parts = append(parts, account.Extra["openai_apikey_responses_websockets_v2_mode"], account.IsOpenAIResponsesWebSocketV2Enabled())
	}
	mac := hmac.New(sha256.New, runner.salt)
	if json.NewEncoder(mac).Encode(parts) != nil {
		return ""
	}
	return hex.EncodeToString(mac.Sum(nil))
}

func (runner *AccountAcceptance) estimate(scope AcceptanceScope) string {
	gateway := runner.tests.openaiGatewayService
	if gateway == nil || gateway.billingService == nil {
		return "unknown"
	}
	price := gateway.billingService.pricingService.GetIdentifiedModelPricing(scope.Model)
	if price == nil || price.TokenPricingAbsent || price.InputCostPerToken <= 0 || price.OutputCostPerToken <= 0 {
		return "unknown"
	}
	upper := float64(scope.count()) * (4096*price.InputCostPerToken + acceptanceMaxOutput*price.OutputCostPerToken)
	if math.IsInf(upper, 0) || math.IsNaN(upper) {
		return "unknown"
	}
	currency := "USD"
	if price.domesticLedgerModel != "" {
		currency = "CNY"
	}
	return fmt.Sprintf("%s 0–%.6f", currency, math.Ceil(upper*1e6)/1e6)
}

func (runner *AccountAcceptance) View(ctx context.Context, id int64, scope AcceptanceScope) (AcceptanceEvidence, error) {
	view := AcceptanceEvidence{Models: []string{}, Levels: []string{}, History: []AcceptanceRun{}}
	account, err := runner.load(ctx, id)
	if err != nil {
		return view, err
	}
	addModel := func(name string) {
		if acceptanceModel.MatchString(name) {
			view.Models = append(view.Models, name)
		}
	}
	for name := range account.GetModelMapping() {
		addModel(name)
	}
	if catalog := account.GetUpstreamModelMetadataSnapshot(); catalog != nil {
		for name := range catalog.Models {
			addModel(name)
		}
		if entry, ok := catalog.Models[scope.Model]; ok {
			view.Declared = true
			for _, level := range entry.SupportedReasoningLevels {
				if slices.Contains([]string{"none", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"}, level) {
					view.Levels = append(view.Levels, level)
				}
			}
		}
	}
	slices.Sort(view.Models)
	view.Models = slices.Compact(view.Models)
	if scope.Model == "" {
		return view, nil
	}
	if !scope.valid() {
		return view, ErrAcceptanceScope
	}
	view.Mapped = account.GetMappedModel(scope.Model)
	if !acceptanceModel.MatchString(view.Mapped) {
		return view, ErrAcceptanceScope
	}
	view.Blocked = runner.blocked(account, scope)
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	typ := map[string]int{"http": 1, "sse": 2, "ws": 3}[scope.Protocol]
	err = runner.db.QueryRowContext(ctx, acceptanceNaturalSQL, id, scope.Model, typ).Scan(&view.Usage, &view.Complete, &view.Tools, &view.XHigh, &view.Disabled, &view.Persistent, &view.Peak, &view.Latest)
	if err != nil {
		return view, err
	}
	rows, err := runner.db.QueryContext(ctx, `SELECT suite,outcome,requests,claimed_at,revision<>$4 FROM account_acceptance_runs
 WHERE account_id=$1 AND model=$2 AND protocol=$3 AND claimed_at IS NOT NULL ORDER BY claimed_at DESC LIMIT 20`, id, scope.Model, scope.Protocol, runner.revision(account, scope))
	if err != nil {
		return view, err
	}
	defer rows.Close()
	for rows.Next() {
		var run AcceptanceRun
		if err = rows.Scan(&run.Suite, &run.Outcome, &run.Requests, &run.At, &run.Stale); err != nil {
			return view, err
		}
		view.History = append(view.History, run)
	}
	return view, rows.Err()
}

const acceptanceNaturalSQL = `WITH recent AS MATERIALIZED (
 SELECT id,api_key_id,request_id,created_at,input_tokens+cache_read_tokens AS tokens,requested_reasoning_effort AS req,reasoning_effort AS eff
 FROM usage_logs WHERE account_id=$1 AND created_at>=now()-interval '24 hours' AND requested_model=$2 AND upstream_model=$2
 AND upstream_response_model=$2 AND NOT upstream_model_mismatch AND request_type=$3 AND openai_ws_mode=($3=3)
 AND stream=($3<>1) AND inbound_endpoint='/v1/responses' AND upstream_endpoint=inbound_endpoint
 AND (($3=3 AND request_id LIKE 'resp%') OR ($3<>3 AND request_id LIKE 'client:%'))
 ORDER BY created_at DESC,id DESC LIMIT 500), checked AS (
 SELECT recent.*, timing.detail #>> '{operation,content_kind}' AS kind,
 $3<>3 AND timing.detail #>> '{operation,final_outcome}'='completed' AND timing.detail #>> '{operation,delivery}'='terminal_written'
 AND timing.detail #>> '{operation,evidence_status}'='observed' AND ($3=1 OR timing.detail->>'terminal_flushed'='response.completed') AS good
 FROM recent LEFT JOIN LATERAL (SELECT (array_agg(detail))[1] AS detail FROM
 (SELECT detail FROM request_timing_details WHERE usage_log_id=recent.id LIMIT 2) sample HAVING count(*)=1) timing ON TRUE
 WHERE (SELECT count(*) FROM usage_billing_quotes q WHERE q.api_key_id=recent.api_key_id AND q.request_id=recent.request_id)=1
 AND (SELECT count(*) FROM usage_logs u WHERE u.api_key_id=recent.api_key_id AND u.request_id=recent.request_id)=1)
 SELECT count(*),count(*) FILTER(WHERE good),count(*) FILTER(WHERE good AND kind='tool'),
 count(*) FILTER(WHERE good AND req='xhigh' AND eff=req),count(*) FILTER(WHERE good AND req='disabled'),
 count(*) FILTER(WHERE good AND req='persistent'),coalesce(max(tokens) FILTER(WHERE good),0),max(created_at) FROM checked`

func (runner *AccountAcceptance) Preview(ctx context.Context, id, actor int64, scope AcceptanceScope) (AcceptancePlan, error) {
	plan := AcceptancePlan{AcceptanceScope: scope, ID: uuid.NewString(), Requests: scope.count()}
	if actor <= 0 || !scope.valid() {
		return plan, ErrAcceptanceScope
	}
	account, err := runner.load(ctx, id)
	if err != nil {
		return plan, err
	}
	if runner.blocked(account, scope) != "" {
		return plan, ErrAcceptanceScope
	}
	plan.Estimate = runner.estimate(scope)
	revision := runner.revision(account, scope)
	if revision == "" {
		return plan, ErrAcceptanceScope
	}
	_, err = runner.db.ExecContext(ctx, `DELETE FROM account_acceptance_runs WHERE account_id=$1 AND claimed_at IS NULL AND created_at<now()-interval '5 minutes'`, id)
	if err != nil {
		return plan, err
	}
	err = runner.db.QueryRowContext(ctx, `INSERT INTO account_acceptance_runs(id,account_id,actor_id,model,protocol,suite,revision,estimate)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING created_at+interval '5 minutes'`, plan.ID, id, actor, scope.Model, scope.Protocol, scope.Suite, revision, plan.Estimate).Scan(&plan.Expires)
	return plan, err
}

func (runner *AccountAcceptance) Confirm(ctx context.Context, id, actor int64, scope AcceptanceScope, planID string, confirmed bool) (AcceptanceRun, error) {
	var result AcceptanceRun
	if _, err := uuid.Parse(planID); err != nil || !confirmed || !scope.valid() || actor <= 0 {
		return result, ErrAcceptanceScope
	}
	account, err := runner.load(ctx, id)
	if err != nil {
		return result, err
	}
	revision := runner.revision(account, scope)
	if revision == "" || runner.blocked(account, scope) != "" {
		return result, ErrAcceptanceChanged
	}
	estimate := runner.estimate(scope)
	err = runner.db.QueryRowContext(ctx, `UPDATE account_acceptance_runs SET claimed_at=now(),outcome='unknown'
 WHERE id=$1 AND account_id=$2 AND actor_id=$3 AND model=$4 AND protocol=$5 AND suite=$6 AND revision=$7 AND estimate=$8
 AND claimed_at IS NULL AND created_at>now()-interval '5 minutes' RETURNING claimed_at`, planID, id, actor, scope.Model, scope.Protocol, scope.Suite, revision, estimate).Scan(&result.At)
	if errors.Is(err, sql.ErrNoRows) {
		return result, ErrAcceptanceChanged
	}
	if err != nil {
		return result, err
	}
	result.Suite = scope.Suite
	bounded, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	result.Outcome, result.Requests = runner.probe(bounded, account, scope, revision, estimate)
	save, done := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer done()
	_, err = runner.db.ExecContext(save, `UPDATE account_acceptance_runs SET outcome=$2,requests=$3,finished_at=now() WHERE id=$1`, planID, result.Outcome, result.Requests)
	return result, err
}
