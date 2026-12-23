package service

import (
	"math"
	"slices"
)

// CustomerCostDetails is display-only, immutable request-time evidence. Costs
// are customer-tier components before the customer rate; upstream UsageLog monetary
// fields and the billing command remain authoritative and unchanged.
type CustomerCostDetails struct {
	ModelSale                    *ModelSaleReceipt         `json:"model_sale,omitempty"`
	ProbePenalty                 *ProbePenaltyReceipt      `json:"probe_penalty,omitempty"`
	ImageMinimumCharge           float64                   `json:"image_minimum_charge,omitempty"`
	ImageMinimumChargeAdjustment float64                   `json:"image_minimum_charge_adjustment,omitempty"`
	CacheCostDetails             []CustomerCacheCostDetail `json:"cache_cost_details,omitempty"`
	Version                      int                       `json:"version"`
	FreeFast                     bool                      `json:"free_fast"`
	FreeUltrafast                bool                      `json:"free_ultrafast,omitempty"`
	InputCost                    float64                   `json:"input_cost"`
	OutputCost                   float64                   `json:"output_cost"`
	ImageInputCost               float64                   `json:"image_input_cost"`
	ImageOutputCost              float64                   `json:"image_output_cost"`
	CacheCreationCost            float64                   `json:"cache_creation_cost"`
	CacheReadCost                float64                   `json:"cache_read_cost"`
	TotalCost                    float64                   `json:"total_cost"`
	ActualCost                   float64                   `json:"actual_cost"`
	Multiplier                   float64                   `json:"multiplier"`
}

// ModelSaleReceipt is a single submission at the tier billed to the customer.
// Header-timeout submissions are counted separately in the parent multiplier.
// It describes the channel card, not the independent public-price quota view.
type ModelSaleReceipt struct {
	Multiplier     float64 `json:"multiplier"`
	OriginalCost   float64 `json:"original_cost"`
	DiscountAmount float64 `json:"discount_amount"`
	SaleCost       float64 `json:"sale_cost"`
	Submissions    int     `json:"submissions"`
}

func (cost *CostBreakdown) modelSaleReceipt(retries int) *ModelSaleReceipt {
	if cost == nil || cost.saleDiscount == nil || cost.TotalCost <= 0 || retries < 0 || retries == math.MaxInt {
		return nil
	}
	m := cost.saleDiscount.Multiplier
	if !(m > 0 && m < 1) {
		return nil
	}
	// Validation requires the same exact factor on all five persisted rates.
	// This preserves the applied tier, time, reasoning and context multipliers.
	original := cost.TotalCost / m
	if !(original > cost.TotalCost) || math.IsInf(original, 0) {
		return nil
	}
	return &ModelSaleReceipt{Multiplier: m, OriginalCost: original, DiscountAmount: original - cost.TotalCost,
		SaleCost: cost.TotalCost, Submissions: retries + 1}
}

func newFreeFastCustomerCostDetails(cost *CostBreakdown, multiplier float64) *CustomerCostDetails {
	detail := newCustomerTokenCostDetails(cost, multiplier)
	if detail != nil {
		detail.FreeFast = true
	}
	return detail
}

// Capture the calculation that actually supplied the customer charge. Never
// reconstruct a Standard quote from Priority totals or current group settings.
// Non-token/additive tool charges have no complete token breakdown here, so
// leave their display evidence unknown instead of allocating those fees to tokens.
func newCustomerTokenCostDetails(cost *CostBreakdown, multiplier float64) *CustomerCostDetails {
	if cost == nil || (cost.BillingMode != "" && cost.BillingMode != string(BillingModeToken)) {
		return nil
	}
	sum := cost.InputCost + cost.OutputCost + cost.ImageInputCost + cost.ImageOutputCost + cost.CacheCreationCost + cost.CacheReadCost
	for _, value := range []float64{cost.InputCost, cost.OutputCost, cost.ImageInputCost, cost.ImageOutputCost, cost.CacheCreationCost, cost.CacheReadCost, cost.TotalCost, cost.ActualCost, multiplier} {
		if math.IsNaN(value) || math.IsInf(value, 0) || value < 0 {
			return nil
		}
	}
	if math.Abs(sum-cost.TotalCost) > 1e-12*math.Max(1, cost.TotalCost) {
		return nil
	}
	// The gateway supplies its resolved personal/group/peak rate and the
	// Standard quote's model surcharge. Reasoning and context are already
	// applied to the component prices. Keep the rate even for zero quotes.
	if math.Abs(sum*multiplier-cost.ActualCost) > 1e-12*math.Max(1, cost.ActualCost) {
		return nil
	}
	version := 1
	if cost.customerCacheCosts != nil {
		version = 2
	}
	return &CustomerCostDetails{Version: version,
		CacheCostDetails: slices.Clone(cost.customerCacheCosts),
		InputCost:        cost.InputCost, OutputCost: cost.OutputCost,
		ImageInputCost: cost.ImageInputCost, ImageOutputCost: cost.ImageOutputCost,
		CacheCreationCost: cost.CacheCreationCost, CacheReadCost: cost.CacheReadCost,
		TotalCost: cost.TotalCost, ActualCost: cost.ActualCost, Multiplier: multiplier,
	}
}

// V2 supports one unit price per cache kind. Merge identical buckets across
// turns, retaining only the V1 aggregates when a tier changed the unit price.
func (d *CustomerCostDetails) mergeTurnCacheCosts() {
	merged := d.CacheCostDetails[:0]
	for _, line := range d.CacheCostDetails {
		i := slices.IndexFunc(merged, func(prev CustomerCacheCostDetail) bool { return prev.Kind == line.Kind })
		if i < 0 {
			merged = append(merged, line)
		} else if merged[i].UnitPrice == line.UnitPrice {
			merged[i].Tokens += line.Tokens
		} else {
			d.Version = 1
			d.CacheCostDetails = nil
			return
		}
	}
	d.CacheCostDetails = merged
}
