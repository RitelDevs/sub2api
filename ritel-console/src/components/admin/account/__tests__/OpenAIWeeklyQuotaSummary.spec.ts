import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OpenAIWeeklyQuotaSummary from '../OpenAIWeeklyQuotaSummary.vue'
import en from '@/i18n/locales/en/admin/accounts'
import zh from '@/i18n/locales/zh/admin/accounts'
import hk from '@/i18n/locales/zh-Hant-HK/admin/accounts'
import common from '@/i18n/locales/en/common'

enableAutoUnmount(afterEach)
const client = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: client }))

function summary(limit = 925.5, remaining = 181) {
  return { data: {
    generated_at: '2026-12-23T15:00:00Z', total_remaining: remaining, total_weekly_limit: limit,
    included_accounts: 1, excluded: {},
    tiers: [
      { plan: 'test_tier', label: 'Test plan', weekly_limit: limit, remaining, account_count: 1 },
      { plan: 'another', label: 'Unused', weekly_limit: 40, remaining: 0, account_count: 0 }
    ]
  } }
}

async function open(canConfigure = true, locale = 'en') {
  const messages = { en: { ...common, admin: en }, zh: { ...common, admin: zh }, 'zh-Hant-HK': { ...common, admin: hk } }
  const wrapper = mount(OpenAIWeeklyQuotaSummary, {
    props: { canConfigure },
    global: { plugins: [createI18n({ legacy: false, locale, messages })] }
  })
  await flushPromises()
  await wrapper.get('.weekly-quota-toggle').trigger('click')
  return wrapper
}

beforeEach(() => {
  vi.resetAllMocks()
  client.get.mockResolvedValue(summary())
  client.put.mockImplementation(async (_, data) => ({ data }))
})

describe('weekly quota estimates', () => {
  it.each(['en', 'zh', 'zh-Hant-HK'])('updates one plan and reloads the server totals in %s', async locale => {
    const w = await open(true, locale)
    expect(w.findAll('.weekly-quota-edit')).toHaveLength(2)
    await w.get('.weekly-quota-edit').trigger('click')
    expect(w.get('label').text()).toContain('Test plan')
    expect(w.get<HTMLInputElement>('input').element.value).toBe('925.5')
    expect(w.get('[type="submit"]').attributes('disabled')).toBeDefined()
    client.get.mockResolvedValueOnce(summary(897.13, 98.75))
    await w.get('input').setValue('897.13')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(client.put).toHaveBeenCalledTimes(1)
    expect(client.put).toHaveBeenCalledWith('/admin/settings/openai-weekly-quota', { plan: 'test_tier', weekly_limit: 897.13 })
    expect(client.get).toHaveBeenCalledTimes(2)
    expect(client.get).toHaveBeenLastCalledWith('/admin/accounts/openai-weekly-quota', { signal: expect.any(AbortSignal) })
    expect(w.get('.weekly-quota-value').text()).toBe('98.75')
    expect(w.get('tbody').text()).toContain('897.13')
    expect(w.get('[role="status"]').text()).toContain('Test plan')
    expect(w.find('form').exists()).toBe(false)
  })

  it('shows read-only estimates to observers and drops drafts when permissions change', async () => {
    const w = await open(false)
    expect(w.get('tbody').text()).toContain('925.5')
    expect(w.find('.weekly-quota-edit').exists()).toBe(false)
    await w.setProps({ canConfigure: true })
    await w.get('.weekly-quota-edit').trigger('click')
    await w.setProps({ canConfigure: false })
    expect(w.find('input').exists()).toBe(false)
    expect(client.put).not.toHaveBeenCalled()
  })

  it('rejects invalid amounts, supports cents and lets the admin cancel', async () => {
    const w = await open()
    await w.get('.weekly-quota-edit').trigger('click')
    for (const bad of ['', '0', '-1', '1.001', '1e2', '1000000.01', 'Infinity']) {
      await w.get('input').setValue(bad)
      expect(w.get('[type="submit"]').attributes('disabled')).toBeDefined()
      expect(w.get('[role="alert"]').text()).toContain('positive')
      await w.get('form').trigger('submit')
    }
    for (const good of ['0.01', '1000000.00']) {
      await w.get('input').setValue(good)
      expect(w.get('[type="submit"]').attributes('disabled')).toBeUndefined()
    }
    await w.get('form button[type="button"]').trigger('click')
    expect(w.find('input').exists()).toBe(false)
    expect(client.put).not.toHaveBeenCalled()
  })

  it('preserves a draft through usage updates but prevents overwriting a refreshed estimate', async () => {
    const w = await open()
    await w.get('.weekly-quota-edit').trigger('click')
    await w.get('input').setValue('321')
    client.get.mockResolvedValueOnce(summary(925.5, 12))
    await w.setProps({ accountStateKey: 'new snapshot' })
    await flushPromises()
    expect(w.get<HTMLInputElement>('input').element.value).toBe('321')
    expect(w.get('[type="submit"]').attributes('disabled')).toBeUndefined()
    client.get.mockResolvedValueOnce(summary(765))
    await w.setProps({ refreshToken: 1 })
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toContain('changed')
    await w.get('form').trigger('submit')
    expect(client.put).not.toHaveBeenCalled()
    await w.get('form').trigger('keydown.esc')
    await w.get('.weekly-quota-edit').trigger('click')
    expect(w.get<HTMLInputElement>('input').element.value).toBe('765')
  })

  it('does not resubmit or show success when a failed write cannot be confirmed', async () => {
    const w = await open()
    await w.get('.weekly-quota-edit').trigger('click')
    await w.get('input').setValue('291')
    client.put.mockRejectedValueOnce(new Error('private'))
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(client.get).toHaveBeenCalledTimes(2)
    expect(client.put).toHaveBeenCalledTimes(1)
    expect(w.get('[role="alert"]').text()).toContain('Could not confirm')
    expect(w.text()).not.toContain('private')
    expect(w.find('[role="status"]').exists()).toBe(false)
    expect(w.get<HTMLInputElement>('input').element.value).toBe('291')
  })

  it('holds off duplicate submits and refreshes while saving and blocks edits after a readback failure', async () => {
    const w = await open()
    await w.get('.weekly-quota-edit').trigger('click')
    await w.get('input').setValue('291')
    let finish!: () => void
    client.put.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ data: { plan: 'test_tier', weekly_limit: 291 } })
    }))
    await w.get('form').trigger('submit')
    await w.get('form').trigger('submit')
    await w.setProps({ refreshToken: 1 })
    expect(client.put).toHaveBeenCalledTimes(1)
    expect(client.get).toHaveBeenCalledTimes(1)
    expect(w.get('[type="submit"]').text()).toContain('Saving')
    client.get.mockRejectedValueOnce(new Error('unavailable'))
    finish()
    await flushPromises()
    expect(w.get('[type="submit"]').attributes('disabled')).toBeDefined()
    expect(w.find('[role="status"]').exists()).toBe(false)
    await w.get(`[aria-label="${en.accounts.weeklyQuota.refresh}"]`).trigger('click')
    await flushPromises()
    expect(w.get('[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
