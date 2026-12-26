import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enableAutoUnmount, mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const apiMocks = vi.hoisted(() => ({
  showError: vi.fn(),
  getPlatformQuotas: vi.fn(),
  updatePlatformQuotas: vi.fn(),
  resetPlatformQuotaWindow: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    users: {
      getPlatformQuotas: apiMocks.getPlatformQuotas,
      updatePlatformQuotas: apiMocks.updatePlatformQuotas,
      resetPlatformQuotaWindow: apiMocks.resetPlatformQuotaWindow,
    },
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError: apiMocks.showError,
    showSuccess: vi.fn(),
  }),
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, string>) => {
        if (params) {
          return key.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '')
        }
        return key
      },
    }),
  }
})

vi.mock('@/components/common/BaseDialog.vue', () => ({
  default: {
    name: 'BaseDialog',
    props: ['show', 'title', 'width'],
    template: '<div v-if="show"><slot /><slot name="footer" /></div>',
  },
}))

import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'

enableAutoUnmount(afterEach)

import UserPlatformQuotaModal from '../UserPlatformQuotaModal.vue'
import { QUOTA_PLATFORMS } from '@/api/admin/settings'
import type { PlatformQuotaUpdateItem, UserSubscription } from '@/types'

function makeUser(overrides: { subscriptions?: UserSubscription[] } = {}) {
  return { id: 99, email: 'u@example.com', ...overrides } as any
}

/** 挂载并触发 show：false → true，确保 watch 被激活 */
async function mountAndOpen(extraProps: Record<string, unknown> = {}) {
  const w = mount(UserPlatformQuotaModal, {
    props: { show: false, user: makeUser(), ...extraProps },
  })
  await w.setProps({ show: true })
  await flushPromises()
  return w
}

type Modal = Awaited<ReturnType<typeof mountAndOpen>>
const button = (w: Modal, key: string) => w.findAll('button').find(b => b.text() === `admin.users.platformQuota.${key}`)!
const resetButtons = (w: Modal) => w.findAll('button').filter(b => b.text() === '↻')
async function save(w: Modal) {
  await button(w, 'save').trigger('click')
  await flushPromises()
}
const anthropicQuota = (daily: number | null, weekly: number | null, monthly: number | null) => ({
  platform_quotas: [{
    platform: 'anthropic', daily_limit_usd: daily, weekly_limit_usd: weekly, monthly_limit_usd: monthly,
    daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0,
  }],
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  apiMocks.getPlatformQuotas.mockResolvedValue({ platform_quotas: [] })
  apiMocks.updatePlatformQuotas.mockResolvedValue({ platform_quotas: [] })
  apiMocks.resetPlatformQuotaWindow.mockResolvedValue({ platform_quotas: [] })
})

describe('UserPlatformQuotaModal', () => {
  it('does not let a failed read overwrite existing limits with empty values', async () => {
    apiMocks.getPlatformQuotas.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await mountAndOpen()
    const saveButton = button(wrapper, 'save')
    expect(saveButton.attributes('disabled')).toBeDefined()
    await saveButton.trigger('click')
    expect(apiMocks.updatePlatformQuotas).not.toHaveBeenCalled()
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(apiMocks.getPlatformQuotas).toHaveBeenCalledTimes(2)
    expect(saveButton.attributes('disabled')).toBeUndefined()
  })

  it('does not apply a completed reset to a replacement user', async () => {
    let finish!: (value: { platform_quotas: unknown[] }) => void
    apiMocks.resetPlatformQuotaWindow.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = await mountAndOpen()
    const vm = wrapper.vm as any
    const reset = vm.onReset('anthropic', 'daily')
    await flushPromises()
    const confirmation = wrapper.getComponent(ConfirmationPrompt).props('confirmation')
    confirmation.settle(true)
    confirmation.settle(true)
    await flushPromises()
    expect(apiMocks.resetPlatformQuotaWindow).toHaveBeenCalledTimes(1)
    expect(apiMocks.resetPlatformQuotaWindow).toHaveBeenCalledWith(99, 'anthropic', 'daily')
    await wrapper.setProps({ user: { ...makeUser(), id: 100 } })
    await flushPromises()
    finish({ platform_quotas: [{ platform: 'anthropic', daily_limit_usd: 12345 }] })
    await reset
    await flushPromises()
    expect(wrapper.findAll('input[type=number]').some(input => (input.element as HTMLInputElement).value === '12345')).toBe(false)
    expect(confirmation.busy.value).toBe(false)
  })

  it.each(['close', 'replace-user'])('cancels a pending quota reset when the parent context changes: %s', async (change) => {
    const wrapper = await mountAndOpen()
    const vm = wrapper.vm as any
    const reset = vm.onReset('anthropic', 'daily')
    await flushPromises()
    const confirmation = wrapper.getComponent(ConfirmationPrompt).props('confirmation')
    expect(confirmation.show.value).toBe(true)
    if (change === 'close') await wrapper.setProps({ show: false })
    else await wrapper.setProps({ user: { ...makeUser(), id: 100 } })
    confirmation.settle(true)
    await reset
    expect(apiMocks.resetPlatformQuotaWindow).not.toHaveBeenCalled()
    expect(confirmation.show.value).toBe(false)
  })

  it.each([0, 4, 14, 17])('does not turn a negative limit in input %s into unlimited', async (index) => {
    const w = await mountAndOpen()
    await w.findAll('input[type=number]')[index].setValue('-1')
    await save(w)
    expect(apiMocks.updatePlatformQuotas).not.toHaveBeenCalled()
    expect(apiMocks.showError).toHaveBeenCalledWith('admin.users.platformQuota.invalidNumber')
    expect(w.emitted('success')).toBeUndefined()
  })

  it.each([['0', 0], ['', null]])('preserves the meaning of a limit entered as %j', async (input, expected) => {
    const w = await mountAndOpen()
    await w.findAll('input[type=number]')[0].setValue(input)
    await save(w)
    expect(apiMocks.updatePlatformQuotas).toHaveBeenCalledTimes(1)
    expect(apiMocks.updatePlatformQuotas.mock.calls[0][1][0].daily_limit_usd).toBe(expected)
  })

  it('空数据渲染全平台（对齐后端 AllowedQuotaPlatforms）行', async () => {
    const w = await mountAndOpen()
    expect(apiMocks.getPlatformQuotas).toHaveBeenCalledWith(99)
    const rows = w.findAll('tbody tr')
    expect(rows.map(row => row.find('td').text())).toEqual([...QUOTA_PLATFORMS])
    for (const row of rows) {
      const inputs = row.findAll('input[type=number]')
      expect(inputs).toHaveLength(3)
      expect(inputs.map(input => input.element.value)).toEqual(['', '', ''])
    }
  })

  const addedPlatforms = ['kimi', 'zhipu', 'deepseek', 'minimax', 'opencode_go', 'typesafe', 'command_code', 'cline', 'mistral', 'qwen', 'mimo', 'doubao', 'hunyuan'] as const

  it.each(addedPlatforms)(
    'saves edits to %s without erasing existing platform limits', async (platform) => {
      const existing: PlatformQuotaUpdateItem[] = [
        { platform: 'openai', daily_limit_usd: 10, weekly_limit_usd: 20, monthly_limit_usd: 100 },
        ...addedPlatforms.map(p => ({
          platform: p, daily_limit_usd: 0, weekly_limit_usd: null, monthly_limit_usd: 50,
        })),
      ]
      apiMocks.getPlatformQuotas.mockResolvedValueOnce({ platform_quotas: existing })
      const w = await mountAndOpen()
      const row = w.findAll('tbody tr').find(r => r.find('td').text() === platform)!
      const inputs = row.findAll('input[type=number]')
      expect(inputs.map(input => input.element.value)).toEqual(['0', '', '50'])
      await inputs[1].setValue('12.5')
      await save(w)
      const expected = existing.map(item => item.platform === platform
        ? { ...item, weekly_limit_usd: 12.5 }
        : item)
      expect(apiMocks.updatePlatformQuotas).toHaveBeenCalledTimes(1)
      expect(apiMocks.updatePlatformQuotas).toHaveBeenCalledWith(99, expect.arrayContaining(expected))
      expect(apiMocks.updatePlatformQuotas.mock.calls[0][1]).toHaveLength(QUOTA_PLATFORMS.length)
      expect(w.emitted('success')).toHaveLength(1)
    },
  )

  it.each([
    ['ollama_cloud', { daily_limit_usd: 3, weekly_limit_usd: 30, monthly_limit_usd: 300 },
      { daily_usage_usd: 0.5, weekly_usage_usd: 2, monthly_usage_usd: 10 }],
    ['some_future_platform', { daily_limit_usd: 7, weekly_limit_usd: null, monthly_limit_usd: 9 },
      { daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0 }],
  ])('预置 %s 配额后不做修改直接保存，payload 仍包含该配额（整体替换不丢行）', async (platform, limits, usage) => {
    apiMocks.getPlatformQuotas.mockResolvedValueOnce({ platform_quotas: [{ platform, ...limits, ...usage }] })
    const w = await mountAndOpen()
    expect(w.html()).toContain(platform)
    await save(w)
    expect(apiMocks.updatePlatformQuotas).toHaveBeenCalledTimes(1)
    const [, payload] = apiMocks.updatePlatformQuotas.mock.calls[0]
    expect(payload.find((p: any) => p.platform === platform)).toEqual({ platform, ...limits })
  })

  it('全部清空把所有 limit 置 null（确认通过）', async () => {
    apiMocks.getPlatformQuotas.mockResolvedValueOnce(anthropicQuota(10, 50, 100))
    const w = await mountAndOpen()
    await button(w, 'clearAll').trigger('click')
    await w.getComponent(ConfirmationPrompt).get('.btn-danger').trigger('click')
    await flushPromises()
    for (const inp of w.findAll('input[type=number]')) {
      expect((inp.element as HTMLInputElement).value).toBe('')
    }
  })

  it('全部清空 confirm 取消则保持原值', async () => {
    apiMocks.getPlatformQuotas.mockResolvedValueOnce(anthropicQuota(10, 50, 100))
    const w = await mountAndOpen()
    await button(w, 'clearAll').trigger('click')
    await w.getComponent(ConfirmationPrompt).get('.btn-secondary').trigger('click')
    await flushPromises()
    // anthropic daily 应保持 10（未被清空）
    expect((w.findAll('input[type=number]')[0].element as HTMLInputElement).value).toBe('10')
  })

  // 只有已保存限额的平台在后端有配额记录，重置按钮才可用
  const anthropicConfigured = anthropicQuota(10, null, null)

  it('未配置限额的平台重置按钮禁用并提示不可用', async () => {
    const w = await mountAndOpen()
    const resetBtns = resetButtons(w)
    expect(resetBtns.length).toBe(QUOTA_PLATFORMS.length * 3) // 全平台 × 3 窗口
    for (const b of resetBtns) {
      expect((b.element as HTMLButtonElement).disabled).toBe(true)
      expect(b.attributes('title')).toBe('admin.users.platformQuota.reset.unavailable')
    }
  })

  it('已保存限额的平台重置按钮可用，其余仍禁用', async () => {
    apiMocks.getPlatformQuotas.mockResolvedValue(anthropicConfigured)
    const w = await mountAndOpen()
    const enabled = resetButtons(w).filter((b) => !(b.element as HTMLButtonElement).disabled)
    expect(enabled.length).toBe(3) // anthropic 的 daily/weekly/monthly
    expect(enabled[0].attributes('title')).toBe('admin.users.platformQuota.reset.button')
  })

  it.each([
    ['取消则不调用', '.btn-secondary', []],
    ['确认则调用', '.btn-danger', [[99, 'anthropic', 'daily']]],
  ])('重置按钮 confirm %s API', async (_choice, choice, calls) => {
    apiMocks.getPlatformQuotas.mockResolvedValue(anthropicConfigured)
    const w = await mountAndOpen()
    await resetButtons(w)[0].trigger('click') // 第一个是 anthropic.daily
    await w.getComponent(ConfirmationPrompt).get(choice).trigger('click')
    await flushPromises()
    expect(apiMocks.resetPlatformQuotaWindow.mock.calls).toEqual(calls)
  })

  it.each([
    ['an active subscription', [{ status: 'active', expires_at: null }], true],
    ['only expired subscriptions', [{ status: 'expired', expires_at: '2025-12-31T00:00:00Z' }], false],
    ['an empty subscription list', [], false],
  ])('warns about subscriptions according to %s', async (_case, subscriptions, warns) => {
    const w = mount(UserPlatformQuotaModal, {
      props: { show: true, user: makeUser({ subscriptions: subscriptions as UserSubscription[] }) },
    })
    await flushPromises()
    expect(w.html().includes('admin.users.platformQuota.subscriptionWarning')).toBe(warns)
  })
})
