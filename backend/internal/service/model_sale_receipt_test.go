//go:build unit

package service

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// Use the live sale's historical scalar prices for both paths. The new
// metadata must never change settlement or apply another factor of 0.6.
func runModelSaleQuote(t *testing.T, sale bool, configure func(*OpenAIRecordUsageInput)) (*UsageLog, *UsageBillingCommand) {
	t.Helper()
	logs := &openAIRecordUsageLogRepoStub{inserted: true}
	bills := &openAIRecordUsageBillingRepoStub{result: &UsageBillingApplyResult{Applied: false}}
	svc := newOpenAIRecordUsageServiceWithBillingRepoForTest(logs, bills, nil, nil, nil)
	groupID := int64(12)
	in, out, rd, short, long := 4.8e-6, 24e-6, .24e-6, 6e-6, 12e-6
	const model = "gpt-6.3-astra"
	p := ChannelModelPricing{Models: []string{model}, Platform: PlatformOpenAI, BillingMode: BillingModeToken,
		InputPrice: &in, OutputPrice: &out, CacheReadPrice: &rd, CacheWritePrice: &short, CacheWrite12hPrice: &long}
	if sale {
		p.SaleDiscount = &ChannelSaleDiscount{Multiplier: .6, InputPrice: 8e-6, OutputPrice: 40e-6, CacheReadPrice: .4e-6, CacheWritePrice: 10e-6, CacheWrite12hPrice: 20e-6}
		require.NoError(t, ValidateChannelSaleDiscount(&p))
	}
	svc.channelService = &ChannelService{}
	ch := Channel{ID: 3, GroupIDs: []int64{groupID}, Status: StatusActive, ModelPricing: []ChannelModelPricing{p}}
	svc.channelService.cache.Store(populateChannelCache([]Channel{ch}, map[int64]string{groupID: PlatformOpenAI}))
	svc.resolver = NewModelPricingResolver(svc.channelService, svc.billingService)
	key := &APIKey{ID: 14, GroupID: &groupID, Quota: 100, Group: &Group{ID: groupID, Platform: PlatformOpenAI, Hydrated: true,
		Status: StatusActive, RateMultiplier: .6, LongContextPricingEnabled: true}}
	result := &OpenAIForwardResult{RequestID: "model-sale", Duration: time.Second, Model: model, UpstreamModel: model,
		Usage: OpenAIUsage{InputTokens: 17000, OutputTokens: 2000, CacheReadInputTokens: 5000,
			CacheCreationInputTokens: 2000, CacheCreation30mInputTokens: 1000, CacheCreation12hInputTokens: 1000}}
	input := &OpenAIRecordUsageInput{Result: result, APIKey: key, User: &User{ID: 22},
		Account: &Account{ID: 23, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, APIKeyService: &openAIRecordUsageAPIKeyQuotaStub{}}
	configure(input)
	require.NoError(t, svc.RecordUsage(t.Context(), input))
	require.NotNil(t, logs.lastLog)
	require.NotNil(t, bills.lastCmd)
	return logs.lastLog, bills.lastCmd
}

func TestModelSaleReceiptPreservesCharges(t *testing.T) {
	// A single Standard submission at the original rates costs
	// $0.080 + $0.080 + $0.002 + $0.010 + $0.020 = $0.192.
	for _, tc := range []struct {
		name, tier                    string
		free, subscription            bool
		retries                       int
		original, sold, total, actual float64
	}{
		{"standard", "", false, false, 0, .192, .1152, .1152, .06912},
		{"paid-priority", "priority", false, false, 0, .384, .2304, .2304, .13824},
		{"free-fast", "priority", true, false, 0, .192, .1152, .2304, .06912},
		{"free-fast-subscription-retry", "priority", true, true, 1, .192, .1152, .4608, .13824},
		{"standard-retry", "", false, false, 2, .192, .1152, .3456, .20736},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setup := func(input *OpenAIRecordUsageInput) {
				if tc.tier != "" {
					input.Result.ServiceTier = &tc.tier
				}
				input.APIKey.Group.FreeOpenAIFast = tc.free
				input.Result.HeaderTimeoutRetries = tc.retries
				if tc.subscription {
					input.APIKey.Group.SubscriptionType = SubscriptionTypeSubscription
					input.Subscription = &UserSubscription{ID: 81}
				}
			}
			old, oldCmd := runModelSaleQuote(t, false, setup)
			log, cmd := runModelSaleQuote(t, true, setup)
			require.NotEmpty(t, cmd.RequestFingerprint)
			require.Equal(t, oldCmd.RequestFingerprint, cmd.RequestFingerprint)
			require.Equal(t, old.TotalCost, log.TotalCost)
			require.Equal(t, old.ActualCost, log.ActualCost)
			require.Equal(t, old.AccountStatsCost, log.AccountStatsCost)
			require.Equal(t, old.RateMultiplier, log.RateMultiplier)
			require.InDelta(t, tc.total, log.TotalCost, 1e-12)
			require.InDelta(t, tc.actual, cmd.APIKeyQuotaCost, 1e-12)
			if tc.subscription {
				require.InDelta(t, tc.actual, cmd.SubscriptionCost, 1e-12)
			} else {
				require.InDelta(t, tc.actual, cmd.BalanceCost, 1e-12)
			}
			d := log.CustomerCostDetails
			require.NotNil(t, d)
			require.Equal(t, tc.free, d.FreeFast)
			require.InDelta(t, tc.sold, d.TotalCost, 1e-12)
			require.InDelta(t, tc.actual, d.ActualCost, 1e-12)
			require.InDelta(t, .6*float64(tc.retries+1), d.Multiplier, 1e-12)
			require.Len(t, d.CacheCostDetails, 3)
			raw, err := json.Marshal(d)
			require.NoError(t, err)
			require.Contains(t, string(raw), `"model_sale":`)
			var saved CustomerCostDetails
			require.NoError(t, json.Unmarshal(raw, &saved))
			s := saved.ModelSale
			require.NotNil(t, s)
			require.Equal(t, tc.retries+1, s.Submissions)
			require.Equal(t, .6, s.Multiplier)
			require.InDelta(t, tc.original, s.OriginalCost, 1e-12)
			require.InDelta(t, tc.original-tc.sold, s.DiscountAmount, 1e-12)
			require.InDelta(t, tc.sold, s.SaleCost, 1e-12)
			if tc.free {
				saved.ModelSale = nil
				require.Equal(t, old.CustomerCostDetails, &saved)
			} else {
				require.Nil(t, old.CustomerCostDetails)
			}
		})
	}
}

func TestModelSaleReceiptScopes(t *testing.T) {
	for name, setup := range map[string]func(*OpenAIRecordUsageInput){
		"standalone search": func(i *OpenAIRecordUsageInput) { i.Result.WebSearchCalls = 1 },
		"mixed tool":        func(i *OpenAIRecordUsageInput) { i.Result.SearchCount = 1 },
		"image tokens":      func(i *OpenAIRecordUsageInput) { i.Result.Usage.ImageInputTokens = 50 },
		"group overrides channel": func(i *OpenAIRecordUsageInput) {
			in := 4.8e-6
			i.APIKey.Group.ModelPricing = []ChannelModelPricing{{Platform: PlatformOpenAI, BillingMode: BillingModeToken, Models: []string{i.Result.Model}, InputPrice: &in}}
		},
		"other model": func(i *OpenAIRecordUsageInput) {
			i.Result.Model = "gpt-6.2-sol"
			i.Result.UpstreamModel = i.Result.Model
		},
	} {
		t.Run(name, func(t *testing.T) {
			before, oldCmd := runModelSaleQuote(t, false, setup)
			after, cmd := runModelSaleQuote(t, true, setup)
			require.Equal(t, oldCmd.RequestFingerprint, cmd.RequestFingerprint)
			require.Equal(t, before.CustomerCostDetails, after.CustomerCostDetails)
			require.Nil(t, after.CustomerCostDetails)
		})
	}
}

func TestModelSaleReceiptCombinedCache(t *testing.T) {
	log, _ := runModelSaleQuote(t, true, func(i *OpenAIRecordUsageInput) {
		// Two independently priced turns with the same read/write prices.
		turn := OpenAIUsage{InputTokens: 8500, OutputTokens: 1000, CacheReadInputTokens: 2500, CacheCreationInputTokens: 1000,
			CacheCreation30mInputTokens: 500, CacheCreation12hInputTokens: 500}
		i.Result.TurnUsages = []OpenAIUsage{turn, turn}
	})
	d := log.CustomerCostDetails
	require.NotNil(t, d)
	require.NotNil(t, d.ModelSale)
	require.InDelta(t, .192, d.ModelSale.OriginalCost, 1e-12)
	require.Equal(t, 2, d.Version)
	require.Len(t, d.CacheCostDetails, 3)
	byKind := make(map[string]int)
	for _, detail := range d.CacheCostDetails {
		byKind[detail.Kind] = detail.Tokens
	}
	require.Equal(t, map[string]int{"write_30m": 1000, "write_12h": 1000, "read": 5000}, byKind)
}
