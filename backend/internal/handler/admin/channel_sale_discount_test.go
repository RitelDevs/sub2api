//go:build unit

package admin

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestChannelSaleAdminRoundTrip(t *testing.T) {
	var req updateChannelRequest
	require.NoError(t, json.Unmarshal([]byte(`{"expected_updated_at":"2026-12-23T00:00:00.000123Z","model_pricing":[{"platform":"openai","models":["gpt-6.3-astra"],"billing_mode":"token","input_price":0.0000048,"output_price":0.000024,"cache_read_price":0.00000024,"cache_write_price":0.000006,"cache_write_12h_price":0.000012,"sale_discount":{"multiplier":0.6,"input_price":0.000008,"output_price":0.00004,"cache_read_price":0.0000004,"cache_write_price":0.00001,"cache_write_12h_price":0.00002}}]}`), &req))
	prices := pricingRequestToService(*req.ModelPricing, true)
	require.NoError(t, service.ValidateChannelSaleDiscount(&prices[0]))
	resp := channelToResponse(&service.Channel{UpdatedAt: *req.ExpectedUpdatedAt, ModelPricing: prices})
	require.Equal(t, "2026-12-23T00:00:00.000123Z", resp.UpdatedAt)
	require.Equal(t, 123*time.Microsecond, time.Duration(req.ExpectedUpdatedAt.Nanosecond()))
	require.Equal(t, .6, resp.ModelPricing[0].SaleDiscount.Multiplier)
	require.Equal(t, 8e-6, resp.ModelPricing[0].SaleDiscount.InputPrice)
	require.Equal(t, 4.8e-6, *resp.ModelPricing[0].InputPrice)
	data, err := json.Marshal(pricingToResponse(&service.ChannelModelPricing{}))
	require.NoError(t, err)
	require.Contains(t, string(data), `"sale_discount":null`)
}
