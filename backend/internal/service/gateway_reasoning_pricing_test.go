//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestRecordUsage_ReasoningPricingUsesForwardedEffort(t *testing.T) {
	for _, platform := range []string{PlatformAnthropic, PlatformOpenAI} {
		t.Run(platform, func(t *testing.T) {
			usageRepo := &openAIRecordUsageLogRepoStub{inserted: true}
			userRepo := &openAIRecordUsageUserRepoStub{}
			subRepo := &openAIRecordUsageSubRepoStub{}
			groupID := int64(77)
			inputPrice, outputPrice := 0.001, 0.002
			requested, forwarded := "max", "high"
			model := "gpt-5.4"
			if platform == PlatformAnthropic {
				model = "claude-fable-5-1"
			}
			apiKey := &APIKey{
				ID: 10, GroupID: &groupID,
				Group: &Group{
					ID: groupID, Platform: platform, Status: StatusActive, Hydrated: true, RateMultiplier: 0.5,
					ModelPricing: []ChannelModelPricing{{
						Models: []string{model}, BillingMode: BillingModeToken,
						InputPrice: &inputPrice, OutputPrice: &outputPrice,
						ReasoningEffortMultipliers: map[string]float64{"high": 1.5, "max": 3},
					}},
				},
			}
			account := &Account{ID: 30, Platform: platform, Type: AccountTypeAPIKey}
			user := &User{ID: 20}
			if platform == PlatformAnthropic {
				svc := newGatewayRecordUsageServiceForTest(usageRepo, userRepo, subRepo)
				svc.resolver = NewModelPricingResolver(nil, svc.billingService)
				require.NoError(t, svc.RecordUsage(context.Background(), &RecordUsageInput{
					Result: &ForwardResult{
						RequestID: "reasoning_pricing", Model: model, Duration: time.Second,
						Usage:           ClaudeUsage{InputTokens: 100, OutputTokens: 50},
						ReasoningEffort: &forwarded, RequestedReasoningEffort: &requested,
					},
					APIKey: apiKey, User: user, Account: account,
				}))
			} else {
				svc := newOpenAIRecordUsageServiceForTest(usageRepo, userRepo, subRepo, nil)
				svc.resolver = NewModelPricingResolver(nil, svc.billingService)
				require.NoError(t, svc.RecordUsage(context.Background(), &OpenAIRecordUsageInput{
					Result: &OpenAIForwardResult{
						RequestID: "reasoning_pricing", Model: model, Duration: time.Second,
						Usage:           OpenAIUsage{InputTokens: 100, OutputTokens: 50},
						ReasoningEffort: &forwarded, RequestedReasoningEffort: &requested,
					},
					APIKey: apiKey, User: user, Account: account,
				}))
			}
			require.NotNil(t, usageRepo.lastLog)
			require.InDelta(t, 0.3, usageRepo.lastLog.TotalCost, 1e-12)
			require.InDelta(t, 0.15, usageRepo.lastLog.ActualCost, 1e-12)
			require.Equal(t, forwarded, *usageRepo.lastLog.ReasoningEffort)
			require.Equal(t, requested, *usageRepo.lastLog.RequestedReasoningEffort)
			require.InDelta(t, 0.15, userRepo.lastAmount, 1e-12)
		})
	}
}

func TestClaude56MaxGroupBilling(t *testing.T) {
	for _, tc := range []struct {
		model                                 string
		input, output, write5m, write1h, read float64
	}{
		{"claude-opus-5-6", 4e-6, 20e-6, 5e-6, 8e-6, 0.2e-6},
		{"claude-sonnet-5-6", 2e-6, 10e-6, 2.5e-6, 4e-6, 0.1e-6},
	} {
		t.Run(tc.model, func(t *testing.T) {
			usageRepo := &openAIRecordUsageLogRepoStub{inserted: true}
			userRepo := &openAIRecordUsageUserRepoStub{}
			svc := newGatewayRecordUsageServiceForTest(usageRepo, userRepo, &openAIRecordUsageSubRepoStub{})
			svc.resolver = NewModelPricingResolver(nil, svc.billingService)
			groupID := int64(18)
			key := &APIKey{ID: 10, GroupID: &groupID, Group: &Group{
				ID: groupID, Platform: PlatformAnthropic, Status: StatusActive, Hydrated: true, RateMultiplier: 1.65,
				LongContextPricingEnabled: true,
				ModelPricing: []ChannelModelPricing{{
					Platform: PlatformAnthropic, Models: []string{tc.model}, BillingMode: BillingModeToken,
					InputPrice: &tc.input, OutputPrice: &tc.output, CacheWritePrice: &tc.write5m,
					CacheWrite1hPrice: &tc.write1h, CacheReadPrice: &tc.read,
				}},
			}}
			effort := "max"
			require.NoError(t, svc.RecordUsage(context.Background(), &RecordUsageInput{
				Result: &ForwardResult{
					RequestID: "claude56_group_fixture", Model: tc.model, UpstreamModel: tc.model, Duration: time.Second,
					Usage: ClaudeUsage{InputTokens: 9, OutputTokens: 3, CacheReadInputTokens: 2,
						CacheCreationInputTokens: 11, CacheCreation5mTokens: 4, CacheCreation1hTokens: 7},
					ReasoningEffort: &effort, RequestedReasoningEffort: &effort,
				},
				APIKey: key, User: &User{ID: 20}, Account: &Account{ID: 30, Platform: PlatformAnthropic, Type: AccountTypeAPIKey},
			}))
			log := usageRepo.lastLog
			require.NotNil(t, log)
			require.Equal(t, effort, *log.ReasoningEffort)
			require.InDelta(t, 4*tc.write5m+7*tc.write1h, log.CacheCreationCost, 1e-12)
			base := 9*tc.input + 3*tc.output + 2*tc.read + 4*tc.write5m + 7*tc.write1h
			require.InDelta(t, base, log.TotalCost, 1e-12)
			require.InDelta(t, base*1.65, log.ActualCost, 1e-12)
		})
	}
}
