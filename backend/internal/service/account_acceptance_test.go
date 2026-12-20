package service

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type acceptanceWSFixture struct {
	openAIWSClientConn
	account *Account
	frame   map[string]any
	closed  bool
}

func (fixture *acceptanceWSFixture) Dial(_ context.Context, endpoint string, _ http.Header, _ string) (openAIWSClientConn, int, http.Header, error) {
	if endpoint != "wss://echo.invalid/v1/responses" {
		return nil, 0, nil, fmt.Errorf("wrong endpoint")
	}
	return fixture, 101, nil, nil
}
func (fixture *acceptanceWSFixture) GetByID(_ context.Context, _ int64) (*Account, error) {
	return fixture.account, nil
}
func (fixture *acceptanceWSFixture) WriteJSON(_ context.Context, value any) error {
	fixture.frame = value.(map[string]any)
	return nil
}
func (fixture *acceptanceWSFixture) ReadMessage(_ context.Context) ([]byte, error) {
	return []byte(`{"type":"response.completed","response":{"id":"resp_local","model":"gpt-6.3-astra","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"OK"}]}]}}`), nil
}
func (fixture *acceptanceWSFixture) Close() error { fixture.closed = true; return nil }

type acceptanceWSRepo struct {
	AccountRepository
	fixture *acceptanceWSFixture
}

func (repo acceptanceWSRepo) GetByID(ctx context.Context, id int64) (*Account, error) {
	return repo.fixture.GetByID(ctx, id)
}

func TestAcceptanceProtocolAndReferencePrice(t *testing.T) {
	cfg := &config.Config{}
	cfg.Gateway.OpenAIWS.Enabled = true
	cfg.Gateway.OpenAIWS.APIKeyEnabled = true
	cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2 = true
	account := &Account{ID: 11111, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Concurrency: 2, Credentials: map[string]any{"base_url": "https://echo.invalid", "api_key": "synthetic"}, Extra: map[string]any{"openai_responses_supported": true, "openai_apikey_responses_websockets_v2_enabled": true}}
	fixture := &acceptanceWSFixture{account: account}
	scope := AcceptanceScope{Model: "gpt-6.3-astra", Protocol: "ws", Suite: "basic"}
	prices := &PricingService{pricingData: map[string]*LiteLLMModelPricing{scope.Model: {InputCostPerToken: 0.000002, OutputCostPerToken: 0.00001}}}
	gateway := &OpenAIGatewayService{cfg: cfg, billingService: &BillingService{pricingService: prices}, openaiWSPassthroughDialer: fixture}
	tests := &AccountTestService{cfg: cfg, accountRepo: acceptanceWSRepo{fixture: fixture}, openaiGatewayService: gateway}
	runner := NewAccountAcceptance(&sql.DB{}, tests, "synthetic")
	require.Empty(t, runner.blocked(account, scope))
	price := runner.estimate(scope)
	require.Equal(t, "USD 0–0.018432", price)
	revision := runner.revision(account, scope)
	changed, sent := runner.probe(context.Background(), account, scope, revision, "CNY 0–0.018432")
	require.Equal(t, "changed", changed)
	require.Zero(t, sent)
	require.Nil(t, fixture.frame)
	status, count := runner.probe(context.Background(), account, scope, revision, price)
	require.Equal(t, "verified", status)
	require.Equal(t, 1, count)
	require.True(t, fixture.closed)
	require.Equal(t, "response.create", fixture.frame["type"])
	require.Equal(t, false, fixture.frame["store"])
	httpScope := scope
	httpScope.Protocol = "sse"
	httpVersion := runner.revision(account, httpScope)
	account.Extra["openai_apikey_responses_websockets_v2_enabled"] = false
	require.NotEqual(t, revision, runner.revision(account, scope))
	require.Equal(t, httpVersion, runner.revision(account, httpScope))
	account.Name = "renamed"
	account.Schedulable = true
	require.Equal(t, httpVersion, runner.revision(account, httpScope))
	account.Credentials["api_key"] = "changed-synthetic"
	require.NotEqual(t, httpVersion, runner.revision(account, httpScope))
}

func TestAcceptanceProtocolCatalogCurrency(t *testing.T) {
	cards, _, err := parseCatalogSource("custom", []byte(`{
		"glm-5.3":{"input_cost_per_token":1.18e-6,"output_cost_per_token":4.12e-6,"litellm_provider":"zai","mode":"chat"},
		"reseller/glm-5.3":{"input_cost_per_token":2e-6,"output_cost_per_token":1e-5,"litellm_provider":"openai","mode":"chat"}
	}`))
	require.NoError(t, err)
	prices := NewPricingService(nil, nil)
	state := catalogState{Revision: 1, Active: catalogLayers{Base: catalogCards{}, Synced: cards}, Pending: catalogCards{"future": cards["glm-5.3"]}}
	prices.installPriceCatalog(&state)
	gateway := &OpenAIGatewayService{billingService: &BillingService{pricingService: prices}}
	runner := NewAccountAcceptance(&sql.DB{}, &AccountTestService{openaiGatewayService: gateway}, "synthetic")
	for model, expected := range map[string]string{"glm-5.3": "CNY 0–0.061440", "reseller/glm-5.3": "USD 0–0.018432", "future": "unknown"} {
		require.Equal(t, expected, runner.estimate(AcceptanceScope{Model: model, Suite: "basic"}), model)
	}
}
