// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { UsageLog } from '@/types'
import { customerCachePrices, customerCostSnapshot, customerCostsUnknown } from '../customerCostDetails'

function modelSale(): UsageLog {
  return {
    billing_mode: 'token', service_tier: null, free_fast_applied: false,
    rate_multiplier: .6, actual_cost: 36, total_cost: 60, cache_read_tokens: 1_000_000,
    customer_cost_details: {
      version: 2, free_fast: false, input_cost: 59.76, output_cost: 0, image_input_cost: 0, image_output_cost: 0,
      cache_creation_cost: 0, cache_read_cost: .24, total_cost: 60, multiplier: .6, actual_cost: 36,
      cache_cost_details: [{ kind: 'read', tokens: 1_000_000, unit_price: .00000024 }],
      model_sale: { multiplier: .6, original_cost: 100, discount_amount: 40, sale_cost: 60, submissions: 1 },
    },
  } as UsageLog
}

describe('model sale evidence', () => {
  it.each([null, 'priority', 'fast', 'ultrafast'])('accepts paid %s without a free-tier marker', tier => {
    const row = modelSale()
    row.service_tier = tier
    expect(customerCostSnapshot(row)).toBe(row.customer_cost_details)
    expect(customerCostsUnknown(row)).toBe(false)
    expect(customerCachePrices(row)).toEqual([{ kind: 'read', tokens: 1_000_000, unit_price: .00000024 }])
  })

  it.each([
    { multiplier: 0 }, { multiplier: 1 }, { multiplier: Number.NaN }, { original_cost: 99 },
    { sale_cost: 59 }, { discount_amount: -40 }, { discount_amount: 39 },
    { submissions: 0 }, { submissions: 2 }, { submissions: 1.5 },
  ])('keeps incomplete or conflicting Standard evidence unavailable %o', change => {
    const row = modelSale()
    Object.assign(row.customer_cost_details!.model_sale!, change)
    expect(customerCostSnapshot(row)).toBeNull()
    expect(customerCostsUnknown(row)).toBe(true)
  })

  it('accepts a final charge rounded to eight decimals without loosening the per-unit quote', () => {
    const row = modelSale()
    row.rate_multiplier = .3333
    row.actual_cost = .00000160
    row.cache_read_tokens = 0
    row.total_cost = .0000048
    row.input_tokens = 1
    const detail = row.customer_cost_details!
    Object.assign(detail, {
      input_cost: .0000048, total_cost: .0000048, cache_read_cost: 0, cache_cost_details: [],
      multiplier: .3333, actual_cost: .00000160,
      model_sale: { multiplier: .6, original_cost: .000008, discount_amount: .0000032, sale_cost: .0000048, submissions: 1 },
    })
    expect(customerCostSnapshot(row)).toBe(detail)
    detail.input_cost = .000004802
    expect(customerCostSnapshot(row)).toBeNull()
    detail.input_cost = .0000048
    detail.actual_cost = row.actual_cost = .00000161
    expect(customerCostSnapshot(row)).toBeNull()
  })

  it('accepts a free earlier turn when the final service tier is different', () => {
    const row = modelSale()
    row.service_tier = 'ultrafast'
    row.free_fast_applied = true
    row.customer_cost_details!.free_fast = true
    expect(customerCostSnapshot(row)).toBe(row.customer_cost_details)
    row.customer_cost_details!.free_ultrafast = true
    expect(customerCostSnapshot(row)).toBe(row.customer_cost_details)
    row.free_fast_applied = false
    expect(customerCostSnapshot(row)).toBeNull()
  })

  it('checks the saved amount and paid/free tier consistency before exposing a sale', () => {
    const row = modelSale()
    row.actual_cost = 99
    expect(customerCostSnapshot(row)).toBeNull()
    row.actual_cost = 36
    row.free_fast_applied = true
    row.service_tier = 'priority'
    expect(customerCostSnapshot(row)).toBeNull()
    row.customer_cost_details!.free_fast = true
    expect(customerCostSnapshot(row)).toBe(row.customer_cost_details)
  })
})
