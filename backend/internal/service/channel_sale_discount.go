package service

import (
	"fmt"
	"math"
	"strings"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/shopspring/decimal"
)

// ChannelSaleDiscount is the source of truth for a discounted channel token card.
// Unit prices are USD per token before the sale. Project them exactly once on
// write: old readers, preauthorization, catalog, settlement and rollback all see
// the same effective scalar prices. No runtime multiplier is introduced.
type ChannelSaleDiscount struct {
	Multiplier         float64 `json:"multiplier"`
	InputPrice         float64 `json:"input_price"`
	OutputPrice        float64 `json:"output_price"`
	CacheReadPrice     float64 `json:"cache_read_price"`
	CacheWritePrice    float64 `json:"cache_write_price"`
	CacheWrite12hPrice float64 `json:"cache_write_12h_price"`
}

func hasChannelSale(pricing []ChannelModelPricing) bool {
	for i := range pricing {
		if pricing[i].SaleDiscount != nil {
			return true
		}
	}
	return false
}

// ValidateChannelSaleDiscount verifies the persisted projection. A missing or
// conflicting effective price must never silently fall through to catalog rates.
func ValidateChannelSaleDiscount(p *ChannelModelPricing) error {
	if p.SaleDiscount == nil {
		return nil
	}
	if p.InputPrice == nil || p.OutputPrice == nil || p.CacheReadPrice == nil || p.CacheWritePrice == nil || p.CacheWrite12hPrice == nil {
		return infraerrors.BadRequest("INVALID_CHANNEL_SALE", "missing sale price projection")
	}
	copy := *p
	return prepareChannelSaleDiscount(&copy)
}

func prepareChannelSaleDiscount(p *ChannelModelPricing) error {
	d := p.SaleDiscount
	if d == nil {
		return nil
	}
	bad := func(message string) error { return infraerrors.BadRequest("INVALID_CHANNEL_SALE", message) }
	if p.Platform != PlatformOpenAI || (p.BillingMode != "" && p.BillingMode != BillingModeToken) || len(p.Models) == 0 || len(p.Intervals) > 0 || p.CacheWrite1hPrice != nil || p.ImageInputPrice != nil || p.ImageOutputPrice != nil || p.PerRequestPrice != nil || p.ImageMinimumCharge != nil {
		return bad("sale discounts require a flat OpenAI text token card")
	}
	for _, m := range p.Models {
		if strings.TrimSpace(m) == "" || strings.Contains(m, "*") {
			return bad("sale discounts require exact model names")
		}
	}
	if !(d.Multiplier > 0 && d.Multiplier < 1) || decimal.NewFromFloat(d.Multiplier).Exponent() < -4 {
		return bad("sale multiplier must be between 0 and 1, exclusive, with up to four decimal places")
	}
	rate := decimal.NewFromFloat(d.Multiplier)
	fields := []struct {
		name      string
		original  float64
		effective **float64
	}{
		{"input_price", d.InputPrice, &p.InputPrice},
		{"output_price", d.OutputPrice, &p.OutputPrice},
		{"cache_read_price", d.CacheReadPrice, &p.CacheReadPrice},
		{"cache_write_price", d.CacheWritePrice, &p.CacheWritePrice},
		{"cache_write_12h_price", d.CacheWrite12hPrice, &p.CacheWrite12hPrice},
	}
	for _, f := range fields {
		if !(f.original > 0 && f.original < 1e8) {
			return bad(fmt.Sprintf("sale %s must be positive and fit NUMERIC(20,12)", f.name))
		}
		original := decimal.NewFromFloat(f.original)
		amount := original.Mul(rate)
		if !amount.Equal(amount.Round(12)) || !original.Equal(original.Round(12)) {
			return bad(fmt.Sprintf("original and effective %s must be exactly representable with 12 decimals", f.name))
		}
		v := amount.InexactFloat64()
		if supplied := *f.effective; supplied != nil && (*supplied != v && *supplied != math.Nextafter(v, 0) && *supplied != math.Nextafter(v, math.Inf(1))) {
			return bad(fmt.Sprintf("%s disagrees with the original price and sale multiplier", f.name))
		}
		*f.effective = &v
	}
	return nil
}
