import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import CryptoRateSettings from '../CryptoRateSettings.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { CryptoRatePolicyView } from '@/api/admin/bepusdt'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const quotation: CryptoRatePolicyView = { crypto: 'USDT', fiat: 'CNY', source: 'binance_c2c', trade_type: 'SELL', adjustment: '-0.05', fixed_rate: '', base_rate: '6.65', effective_rate: '6.6', quoted_at: '2026-12-02T07:00:00Z' }

describe('crypto exchange rate policies', () => {
  it('shows Binance as a separate channel, quotation, adjustment and effective rate', async () => {
    const page = mount(CryptoRateSettings, { props: { policies: [quotation], busy: false } })
    expect((page.get('#crypto-rate-source').element as HTMLSelectElement).value).toBe('binance_c2c')
    expect(page.get('[data-testid="saved-rate"]').text()).toContain('6.65')
    expect(page.get('[data-testid="saved-rate"]').text()).toContain('6.6')
    await page.get('#crypto-rate-adjustment').setValue('-0.04')
    await page.get('#crypto-rate-direction').setValue('BUY')
    await page.get('form').trigger('submit')
    expect(page.emitted('save')?.[0]?.[0]).toEqual({ crypto: 'USDT', fiat: 'CNY', source: 'binance_c2c', trade_type: 'BUY', adjustment: '-0.04', fixed_rate: '' })
    page.unmount()
  })
  it('saves the C2C dual source with its selected direction and adjustment', async () => {
    const page = mount(CryptoRateSettings, { props: { policies: [], busy: false } })
    await page.get('#crypto-rate-source').setValue('c2c_dual')
    expect(page.find('#crypto-rate-direction').exists()).toBe(true)
    await page.get('#crypto-rate-adjustment').setValue('-0.05')
    await page.get('#crypto-rate-direction').setValue('SELL')
    await page.get('form').trigger('submit')
    expect(page.emitted('save')?.[0]?.[0]).toEqual({ crypto: 'USDT', fiat: 'CNY', source: 'c2c_dual', trade_type: 'SELL', adjustment: '-0.05', fixed_rate: '' })
    await page.setProps({ policies: [{ ...quotation, source: 'c2c_dual', trade_type: 'BUY' }] })
    expect(page.get('[data-testid="saved-rate"]').text()).toContain('admin.settings.payment.c2cDual')
    expect(page.get('#crypto-rate-direction').element).toHaveProperty('value', 'BUY')
    page.unmount()
  })
  it('manual locks do not carry automatic adjustments and invalid rates cannot be saved', async () => {
    const page = mount(CryptoRateSettings, { props: { policies: [quotation], busy: false } })
    await page.get('#crypto-rate-source').setValue('manual')
    expect(page.find('#crypto-rate-adjustment').exists()).toBe(false)
    await page.get('#crypto-rate-fixed').setValue('0')
    await page.get('form').trigger('submit')
    expect(page.emitted('save')).toBeUndefined()
    await page.get('#crypto-rate-fixed').setValue('6.62')
    await page.get('form').trigger('submit')
    expect(page.emitted('save')?.[0]?.[0]).toEqual({ crypto: 'USDT', fiat: 'CNY', source: 'manual', trade_type: '', adjustment: '0', fixed_rate: '6.62' })
    await page.setProps({ busy: true })
    await page.get('form').trigger('submit')
    expect(page.emitted('save')).toHaveLength(1)
    page.unmount()
  })
  it('keeps policies independent by pair and displays failed quotations', async () => {
    const page = mount(CryptoRateSettings, { props: { policies: [quotation], busy: false } })
    await page.get('#crypto-rate-fiat').setValue('USD')
    expect((page.get('#crypto-rate-source').element as HTMLSelectElement).value).toBe('coingecko')
    expect((page.get('#crypto-rate-adjustment').element as HTMLInputElement).value).toBe('0')
    expect(page.find('[data-testid="saved-rate"]').exists()).toBe(false)
    await page.get('#crypto-rate-fiat').setValue('CNY')
    await page.setProps({ policies: [{ ...quotation, effective_rate: '', error: 'quote is stale' }] })
    expect(page.get('[role="alert"]').text()).toBe('quote is stale')
    page.unmount()
  })
  it('marks the new rate controls for the admin', async () => {
    const page = mount(CryptoRateSettings, { props: { policies: [quotation], busy: false, userId: 41 }, global: { plugins: [createPinia()] } })
    const marked = () => page.findAllComponents(NewFeatureBadge).filter(badge => badge.find('[data-testid="new-feature-badge"]').exists()).map(badge => badge.props('noticeId'))
    const channels = [NEW_FEATURE_NOTICES.cryptoRateBinance, NEW_FEATURE_NOTICES.cryptoRateC2CDual]
    expect(marked()).toEqual([...channels, NEW_FEATURE_NOTICES.cryptoRateAdjustment])
    await page.get('#crypto-rate-source').setValue('manual')
    expect(marked()).toEqual([...channels, NEW_FEATURE_NOTICES.cryptoRateLock])
    page.unmount()
  })
})
