//go:build unit

package service

import (
	"context"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func channelSaleFixture() ChannelModelPricing {
	return ChannelModelPricing{Platform: PlatformOpenAI, BillingMode: BillingModeToken, Models: []string{"gpt-6.3-astra"},
		SaleDiscount: &ChannelSaleDiscount{Multiplier: .6, InputPrice: 8e-6, OutputPrice: 40e-6, CacheReadPrice: .4e-6, CacheWritePrice: 10e-6, CacheWrite12hPrice: 20e-6}}
}

func TestChannelSaleProjection(t *testing.T) {
	prices := []ChannelModelPricing{channelSaleFixture()}
	require.NoError(t, validateChannelConfig(prices, nil))
	p := prices[0]
	require.Equal(t, 4.8e-6, *p.InputPrice)
	require.Equal(t, 24e-6, *p.OutputPrice)
	require.Equal(t, .24e-6, *p.CacheReadPrice)
	require.Equal(t, 6e-6, *p.CacheWritePrice)
	require.Equal(t, 12e-6, *p.CacheWrite12hPrice)
	require.NoError(t, ValidateChannelSaleDiscount(&p))
	require.NoError(t, validateChannelConfig(prices, nil))
	require.Equal(t, p, prices[0], "re-saving cannot compound the sale")
	clone := p.Clone()
	clone.SaleDiscount.Multiplier = .45
	require.Equal(t, .6, p.SaleDiscount.Multiplier)
	require.Error(t, ValidateChannelSaleDiscount(&clone))
	require.Error(t, validateAccountStatsPricingRules([]AccountStatsPricingRule{{Pricing: prices}}))
	_, err := normalizeGroupModelPricing(PlatformOpenAI, prices)
	require.Error(t, err)
}

func TestChannelSaleInvalidCards(t *testing.T) {
	for name, change := range map[string]func(*ChannelModelPricing){
		"free":               func(p *ChannelModelPricing) { p.SaleDiscount.Multiplier = 0 },
		"surcharge":          func(p *ChannelModelPricing) { p.SaleDiscount.Multiplier = 1.01 },
		"invalid":            func(p *ChannelModelPricing) { p.SaleDiscount.Multiplier = math.NaN() },
		"too precise":        func(p *ChannelModelPricing) { p.SaleDiscount.Multiplier = .60001 },
		"fractional unit":    func(p *ChannelModelPricing) { p.SaleDiscount.InputPrice = 1e-12 },
		"missing list price": func(p *ChannelModelPricing) { p.SaleDiscount.CacheWrite12hPrice = 0 },
		"infinite":           func(p *ChannelModelPricing) { p.SaleDiscount.InputPrice = math.Inf(1) },
		"stale effective":    func(p *ChannelModelPricing) { v := 8e-6; p.InputPrice = &v },
		"media":              func(p *ChannelModelPricing) { p.ImageOutputPrice = new(float64) },
		"other platform":     func(p *ChannelModelPricing) { p.Platform = PlatformAnthropic },
		"wildcard":           func(p *ChannelModelPricing) { p.Models = []string{"gpt-*"} },
		"intervals":          func(p *ChannelModelPricing) { p.Intervals = []PricingInterval{{}} },
		"per request":        func(p *ChannelModelPricing) { p.BillingMode = BillingModePerRequest },
	} {
		t.Run(name, func(t *testing.T) {
			p := channelSaleFixture()
			change(&p)
			require.Error(t, validateChannelConfig([]ChannelModelPricing{p}, nil))
		})
	}
	unprojected := channelSaleFixture()
	require.Error(t, ValidateChannelSaleDiscount(&unprojected))
}

func TestChannelSaleUpdatePreservesUnrelatedRelationsAndChecksRevision(t *testing.T) {
	version := time.Unix(1797788042, 781000000).UTC()
	prices := []ChannelModelPricing{channelSaleFixture()}
	live := &Channel{ID: 3, Name: "test", UpdatedAt: version, GroupIDs: []int64{12, 35}, ModelPricing: []ChannelModelPricing{{Platform: PlatformOpenAI, Models: []string{"gpt-6.3-astra"}}}}
	writes := 0
	repo := &mockChannelRepository{
		getByIDFn: func(context.Context, int64) (*Channel, error) { return live.Clone(), nil },
		updateFn: func(_ context.Context, p *Channel) error {
			writes++
			require.Nil(t, p.GroupIDs)
			require.Nil(t, p.AccountStatsPricingRules)
			require.Equal(t, live.UpdatedAt, p.UpdatedAt)
			if p.ModelPricing != nil {
				live.ModelPricing = p.ModelPricing
			}
			live.UpdatedAt = live.UpdatedAt.Add(time.Microsecond)
			return nil
		},
	}
	svc := newTestChannelService(repo)
	update := func(v *time.Time, pp *[]ChannelModelPricing) error {
		_, err := svc.Update(context.Background(), 3, &UpdateChannelInput{ModelPricing: pp, ExpectedUpdatedAt: v})
		return err
	}
	require.ErrorIs(t, update(nil, &prices), ErrChannelRevisionConflict)
	require.NoError(t, update(&version, &prices))
	require.Equal(t, 4.8e-6, *live.ModelPricing[0].InputPrice)
	oldEditor := []ChannelModelPricing{live.ModelPricing[0].Clone()}
	oldEditor[0].SaleDiscount = nil
	require.ErrorIs(t, update(nil, &oldEditor), ErrChannelRevisionConflict)
	require.ErrorIs(t, update(&version, &oldEditor), ErrChannelRevisionConflict)
	require.NoError(t, update(nil, nil))
	require.NotNil(t, live.ModelPricing[0].SaleDiscount)
	require.NoError(t, update(&live.UpdatedAt, &oldEditor))
	require.Nil(t, live.ModelPricing[0].SaleDiscount)
	require.Equal(t, 3, writes)
}
