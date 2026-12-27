import { defaultPlazaCurrencySettings } from '@/utils/plazaCurrency'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PlazaGroupSection from '../PlazaGroupSection.vue'
import PlazaModelPricingTable from '../PlazaModelPricingTable.vue'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
    })
  }
})

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ cachedPublicSettings: null })
}))

function ladderModel(tiers: number): PlazaModel {
  const intervals = Array.from({ length: tiers }, (_, i) => ({
    min_tokens: i * 272000,
    max_tokens: i === tiers - 1 ? null : (i + 1) * 272000,
    tier_label: '',
    input_price: 5e-6,
    output_price: 3e-5,
    cache_write_price: null,
    cache_read_price: null,
    per_request_price: null
  }))
  return {
    name: 'gpt-5.6-sol',
    platform: 'openai',
    pricing: {
      billing_mode: 'token',
      input_price: 5e-6,
      output_price: 3e-5,
      cache_write_price: null,
      cache_read_price: null,
      image_input_price: null,
      image_output_price: null,
      per_request_price: null,
      intervals: []
    },
    official_pricing: {
      input_price: 5e-6,
      output_price: 3e-5,
      cache_write_price: null,
      cache_read_price: null,
      intervals
    }
  }
}

function group(overrides: Partial<ModelPlazaGroup> = {}): ModelPlazaGroup {
  return {
    id: 1,
    name: 'g',
    description: '',
    platform: 'openai',
    subscription_type: 'standard',
    rate_multiplier: 1,
    peak_rate_enabled: false,
    peak_start: '',
    peak_end: '',
    peak_rate_multiplier: 1,
    is_exclusive: false,
    image_rate_independent: false,
    image_rate_multiplier: 1,
    video_rate_independent: false,
    video_rate_multiplier: 1,
    long_context_pricing_enabled: true,
    models: [ladderModel(2)],
    ...overrides
  }
}

function mountSection(g: ModelPlazaGroup) {
  return mount(PlazaGroupSection, {
    props: { group: g },
    global: {
      stubs: {
        GroupBadge: true,
        Icon: true,
        PlazaModelPricingTable: true
      }
    }
  })
}

const NOTE = 'modelPlaza.detail.longContextDisabledNote'

describe('PlazaGroupSection 分组倍率', () => {
  it.each([
    { base: 1, paid: 0, displayed: '0×', struck: ['1×'] },
    { base: 1, paid: 0.8, displayed: '0.8×', struck: ['1×'] },
    { base: 1, paid: 1.5, displayed: '1.5×', struck: [] },
    { base: 0.1 + 0.2, paid: 0.3, displayed: '0.3×', struck: [] },
  ])('普通售价 $base×，实付 $paid× 时标题只为折扣划线', ({ base, paid, displayed, struck }) => {
    const wrapper = mountSection(group({ rate_multiplier: base, user_rate_multiplier: paid }))
    const header = wrapper.get('header')
    expect(header.get('strong').text()).toBe(displayed)
    expect(header.findAll('del').map(price => price.text())).toEqual(struck)
    wrapper.unmount()
  })
})

describe('PlazaGroupSection 长上下文说明', () => {
  it('passes display currency to the table without changing group rates', async () => {
    const wrapper = mountSection(group({ rate_multiplier: 0.5 }))
    const priceDisplay = { usdToCny: 7, settings: defaultPlazaCurrencySettings() }
    await wrapper.setProps({ priceDisplay })
    expect(wrapper.findComponent(PlazaModelPricingTable).props()).toMatchObject({ priceDisplay, rateMultiplier: 0.5 })
    wrapper.unmount()
  })

  it('passes video-specific rates to the pricing table', () => {
    const wrapper = mountSection(group({ video_rate_independent: true, video_rate_multiplier: 0 }))
    expect(wrapper.findComponent(PlazaModelPricingTable).props()).toMatchObject({
      videoRateIndependent: true,
      videoRateMultiplier: 0
    })
    wrapper.unmount()
  })

  it.each([
    ['分组关闭阶梯且组内有官方阶梯模型', { long_context_pricing_enabled: false }, true],
    ['分组开启阶梯', { long_context_pricing_enabled: true }, false],
    ['分组关闭但没有官方阶梯模型', { long_context_pricing_enabled: false, models: [ladderModel(1)] }, false],
    ['旧后端缺少开关字段', { long_context_pricing_enabled: undefined }, false],
  ])('%s时按预期显示说明', (_case, overrides, shown) => {
    const wrapper = mountSection(group(overrides))
    expect(wrapper.text().includes(NOTE)).toBe(shown)
  })
})

describe('PlazaGroupSection 高峰配置传递', () => {
  it('分组启用高峰时把窗口描述与倍率传给价格表', () => {
    const wrapper = mountSection(
      group({
        subscription_type: 'subscription',
        peak_rate_enabled: true,
        peak_start: '14:00',
        peak_end: '18:00',
        peak_rate_multiplier: 1.5
      })
    )
    const table = wrapper.findComponent(PlazaModelPricingTable)
    // appStore mock 无 server_utc_offset,窗口描述不带时区标注
    expect(table.props('peakWindow')).toBe('14:00-18:00 ×1.5')
    expect(table.props('peakRateMultiplier')).toBe(1.5)
  })

  it('分组未启用高峰时窗口描述为空串', () => {
    const wrapper = mountSection(group())
    expect(wrapper.findComponent(PlazaModelPricingTable).props('peakWindow')).toBe('')
  })
})
