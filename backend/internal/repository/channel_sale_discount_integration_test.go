//go:build integration

package repository

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	dbmigrations "github.com/Wei-Shaw/sub2api/migrations"
	"github.com/stretchr/testify/require"
)

func TestChannelSaleDiscountMigrationPreservesEffectivePrices(t *testing.T) {
	ctx := context.Background()
	tx := testTx(t)
	// The temporary table shadows the real one. This reproduces a pre-migration
	// reader without locking or changing any other fixture's schema.
	_, err := tx.ExecContext(ctx, `CREATE TEMP TABLE channel_model_pricing (input_price NUMERIC(20,12));
        INSERT INTO channel_model_pricing (input_price) VALUES (0.0000048)`)
	require.NoError(t, err)
	ddl, err := dbmigrations.FS.ReadFile("437_channel_model_sale_discount.sql")
	require.NoError(t, err)
	apply := func() {
		t.Helper()
		_, err := tx.ExecContext(ctx, string(ddl))
		require.NoError(t, err)
	}
	apply()
	var legacy bool
	require.NoError(t, tx.QueryRowContext(ctx, `SELECT sale_discount IS NULL AND input_price=0.0000048 FROM channel_model_pricing`).Scan(&legacy))
	require.True(t, legacy)
	_, err = tx.ExecContext(ctx, `UPDATE channel_model_pricing SET sale_discount='{"multiplier":0.6,"input_price":0.000008}'`)
	require.NoError(t, err)
	apply()
	var preserved bool
	require.NoError(t, tx.QueryRowContext(ctx, `SELECT input_price=0.0000048 AND sale_discount='{"multiplier":0.6,"input_price":0.000008}'::jsonb FROM channel_model_pricing`).Scan(&preserved))
	require.True(t, preserved)
}

func newChannelSaleDiscountCard(channelID int64) service.ChannelModelPricing {
	input, output, read, write, write12h := 4.8e-6, 24e-6, 0.24e-6, 6e-6, 12e-6
	discount := &service.ChannelSaleDiscount{
		Multiplier: 0.6, InputPrice: 8e-6, OutputPrice: 40e-6,
		CacheReadPrice: 0.4e-6, CacheWritePrice: 10e-6, CacheWrite12hPrice: 20e-6,
	}
	return service.ChannelModelPricing{
		ChannelID: channelID, Platform: service.PlatformOpenAI, Models: []string{"gpt-6.3-astra"}, BillingMode: service.BillingModeToken,
		InputPrice: &input, OutputPrice: &output, CacheReadPrice: &read, CacheWritePrice: &write, CacheWrite12hPrice: &write12h,
		SaleDiscount: discount,
	}
}

func TestChannelSaleDiscountPersistence(t *testing.T) {
	ctx := context.Background()
	channel := &service.Channel{}
	repo := newReasoningPricingIntegrationChannel(t, channel)
	card := newChannelSaleDiscountCard(channel.ID)
	discount := card.SaleDiscount
	check := func(want *service.ChannelSaleDiscount) {
		t.Helper()
		loaded, err := repo.GetByID(ctx, channel.ID)
		require.NoError(t, err)
		batch, err := repo.batchLoadModelPricing(ctx, []int64{channel.ID})
		require.NoError(t, err)
		for _, cards := range [][]service.ChannelModelPricing{loaded.ModelPricing, batch[channel.ID]} {
			require.Len(t, cards, 1)
			require.Equal(t, want, cards[0].SaleDiscount)
			require.Equal(t, card.InputPrice, cards[0].InputPrice)
			require.Equal(t, card.OutputPrice, cards[0].OutputPrice)
			require.Equal(t, card.CacheReadPrice, cards[0].CacheReadPrice)
			require.Equal(t, card.CacheWritePrice, cards[0].CacheWritePrice)
			require.Equal(t, card.CacheWrite12hPrice, cards[0].CacheWrite12hPrice)
		}
	}
	require.NoError(t, repo.CreateModelPricing(ctx, &card))
	check(discount)
	card.SaleDiscount = nil
	require.NoError(t, repo.UpdateModelPricing(ctx, &card))
	check(nil)
	var cleared bool
	require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT sale_discount IS NULL FROM channel_model_pricing WHERE id=$1`, card.ID).Scan(&cleared))
	require.True(t, cleared)
	_, err := integrationDB.ExecContext(ctx, `UPDATE channel_model_pricing SET sale_discount='null'::jsonb WHERE id=$1`, card.ID)
	require.NoError(t, err)
	check(nil)
	// A partial standalone update cannot leave an active discount over an
	// existing interval that would override its flat price.
	_, err = integrationDB.ExecContext(ctx, `INSERT INTO channel_pricing_intervals(pricing_id,min_tokens,tier_label,input_price) VALUES($1,0,'',0.000005)`, card.ID)
	require.NoError(t, err)
	card.SaleDiscount = discount
	require.ErrorContains(t, repo.UpdateModelPricing(ctx, &card), "sale discount")
	check(nil)
	_, err = integrationDB.ExecContext(ctx, `DELETE FROM channel_pricing_intervals WHERE pricing_id=$1`, card.ID)
	require.NoError(t, err)
	require.NoError(t, repo.UpdateModelPricing(ctx, &card))
	check(discount)
	require.NoError(t, repo.ReplaceModelPricing(ctx, channel.ID, []service.ChannelModelPricing{card}))
	check(discount)

	// A mismatched effective price and original price must never survive a replacement.
	invalid := card
	invalid.InputPrice = &discount.InputPrice
	require.ErrorContains(t, repo.ReplaceModelPricing(ctx, channel.ID, []service.ChannelModelPricing{invalid}), "sale discount")
	check(discount)
	for _, malformed := range []string{`{}`, `{"multiplier":"0.6"}`, `{"multiplier":0.3}`} {
		_, err := integrationDB.ExecContext(ctx, `UPDATE channel_model_pricing SET sale_discount=$1::jsonb WHERE channel_id=$2`, malformed, channel.ID)
		require.NoError(t, err)
		_, err = repo.GetByID(ctx, channel.ID)
		require.ErrorContains(t, err, "sale discount")
		_, err = repo.batchLoadModelPricing(ctx, []int64{channel.ID})
		require.ErrorContains(t, err, "sale discount")
	}
}

func TestChannelSaleDiscountConversionRejectsStaleUpdate(t *testing.T) {
	ctx := context.Background()
	var groupID int64
	require.NoError(t, integrationDB.QueryRowContext(ctx, `INSERT INTO groups(name,platform) VALUES($1,'openai') RETURNING id`, t.Name()).Scan(&groupID))
	t.Cleanup(func() {
		_, err := integrationDB.ExecContext(ctx, `DELETE FROM groups WHERE id=$1`, groupID)
		require.NoError(t, err)
	})
	old := newChannelSaleDiscountCard(0)
	campaign := old.SaleDiscount
	old.SaleDiscount = nil
	channel := &service.Channel{
		GroupIDs: []int64{groupID}, ModelPricing: []service.ChannelModelPricing{old},
		ModelMapping: map[string]map[string]string{"openai": {"gpt-6-astra": "gpt-6.3-astra"}},
	}
	repo := newReasoningPricingIntegrationChannel(t, channel)
	bindingID := func() int64 {
		t.Helper()
		var id int64
		require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT id FROM channel_groups WHERE channel_id=$1 AND group_id=$2`, channel.ID, groupID).Scan(&id))
		return id
	}
	originalBinding := bindingID()
	svc := service.NewChannelService(repo, nil, nil, nil, nil)
	previous := svc.GetChannelModelPricing(ctx, groupID, "gpt-6.3-astra")
	require.NotNil(t, previous)
	require.Nil(t, previous.SaleDiscount)
	convert, err := repo.GetByID(ctx, channel.ID)
	require.NoError(t, err)
	stale, err := repo.GetByID(ctx, channel.ID)
	require.NoError(t, err)
	require.Nil(t, convert.ModelPricing[0].SaleDiscount)
	// Submit the original prices only. The service derives the effective prices and
	// invalidates the existing cache without replacing the binding row.
	updated, err := svc.Update(ctx, channel.ID, &service.UpdateChannelInput{
		ExpectedUpdatedAt: &convert.UpdatedAt,
		ModelPricing: &[]service.ChannelModelPricing{{
			Platform: service.PlatformOpenAI, Models: old.Models, BillingMode: service.BillingModeToken, SaleDiscount: campaign,
		}},
	})
	require.NoError(t, err)
	require.Equal(t, originalBinding, bindingID())
	require.Equal(t, campaign, updated.ModelPricing[0].SaleDiscount)
	current := svc.GetChannelModelPricing(ctx, groupID, "gpt-6.3-astra")
	require.NotNil(t, current)
	require.Equal(t, campaign, current.SaleDiscount)
	require.Equal(t, previous.InputPrice, current.InputPrice)
	require.Equal(t, previous.OutputPrice, current.OutputPrice)

	stale.GroupIDs = []int64{}
	stale.Description = "stale change"
	require.ErrorIs(t, repo.Update(ctx, stale), service.ErrChannelRevisionConflict)
	got, err := repo.GetByID(ctx, channel.ID)
	require.NoError(t, err)
	require.True(t, got.UpdatedAt.After(stale.UpdatedAt))
	require.Equal(t, channel.Description, got.Description)
	require.Equal(t, channel.GroupIDs, got.GroupIDs)
	require.Equal(t, channel.ModelMapping, got.ModelMapping)
	require.Len(t, got.ModelPricing, 1)
	require.Equal(t, campaign, got.ModelPricing[0].SaleDiscount)
	// Independent scalar query mirrors readers from before the migration.
	var samePrices bool
	require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT input_price=0.0000048 AND output_price=0.000024
        AND cache_read_price=0.00000024 AND cache_write_price=0.000006 AND cache_write_12h_price=0.000012
        FROM channel_model_pricing WHERE channel_id=$1`, channel.ID).Scan(&samePrices))
	require.True(t, samePrices)
}
