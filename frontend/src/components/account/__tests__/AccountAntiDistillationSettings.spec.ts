import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccountAntiDistillationSettings from '../AccountAntiDistillationSettings.vue'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/api/admin', () => ({ adminAPI: { accounts: { getAntiDistillation: mocks.get, saveAntiDistillation: mocks.save } } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.showSuccess }) }))
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

describe('AccountAntiDistillationSettings', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue({ enabled: false, pause_minutes: 5 })
    mocks.save.mockReset().mockImplementation(async (_id, config) => config)
    mocks.showSuccess.mockReset()
  })

  it('keeps controls locked until retry succeeds and preserves the draft after a failed save', async () => {
    mocks.get.mockRejectedValueOnce(new Error('unavailable'))
    mocks.save.mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = mount(AccountAntiDistillationSettings, { props: { accountId: 41, active: false } })
    expect(mocks.get).not.toHaveBeenCalled()
    await wrapper.setProps({ active: true })
    await flushPromises()
    const toggle = wrapper.get<HTMLButtonElement>('[data-testid="anti-distillation-toggle"]')
    expect(toggle.element.disabled).toBe(true)
    await wrapper.get('[data-testid="anti-distillation-retry"]').trigger('click')
    await flushPromises()
    await toggle.trigger('click')
    const minutes = wrapper.get<HTMLInputElement>('[data-testid="anti-distillation-minutes"]')
    const save = wrapper.get<HTMLButtonElement>('[data-testid="anti-distillation-save"]')
    for (const invalid of ['1.5', '1441']) {
      await minutes.setValue(invalid)
      await minutes.trigger('keydown.enter')
      expect(save.element.disabled).toBe(true)
    }
    expect(mocks.save).not.toHaveBeenCalled()
    await minutes.setValue('1440')
    await minutes.trigger('keydown.enter')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('saveFailed')
    expect(minutes.element.value).toBe('1440')
    await save.trigger('click')
    await flushPromises()
    expect(mocks.save).toHaveBeenLastCalledWith(41, { enabled: true, pause_minutes: 1440 })
    expect(mocks.showSuccess).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('ignores saves that return after switching accounts or closing the editor', async () => {
    const wrapper = mount(AccountAntiDistillationSettings, { props: { accountId: 41 } })
    await flushPromises()
    const save = wrapper.get<HTMLButtonElement>('[data-testid="anti-distillation-save"]')
    const toggle = wrapper.get<HTMLButtonElement>('[data-testid="anti-distillation-toggle"]')
    for (const change of [{ accountId: 42 }, { active: false }]) {
      let finish!: () => void
      mocks.save.mockImplementationOnce((_id, draft) => new Promise(resolve => { finish = () => resolve(draft) }))
      await toggle.trigger('click')
      await save.trigger('click')
      expect(save.element.disabled).toBe(true)
      await wrapper.setProps(change)
      await flushPromises()
      expect(save.element.disabled).toBe(change.active === false)
      finish()
      await flushPromises()
      expect(toggle.attributes('aria-checked')).toBe('false')
      expect(mocks.showSuccess).not.toHaveBeenCalled()
    }
    wrapper.unmount()
  })

  it('loads, validates and saves settings with read-back values', async () => {
    const wrapper = mount(AccountAntiDistillationSettings, {
      props: { accountId: 41, userId: 7 },
      global: { plugins: [createPinia()] },
    })
    await flushPromises()
    expect(mocks.get).toHaveBeenCalledWith(41)
    await wrapper.get('[data-testid="anti-distillation-toggle"]').trigger('click')
    await wrapper.get('[data-testid="anti-distillation-minutes"]').setValue('12')
    mocks.save.mockResolvedValueOnce({ enabled: true, pause_minutes: 17 })
    await wrapper.get('[data-testid="anti-distillation-save"]').trigger('click')
    await flushPromises()
    expect(mocks.save).toHaveBeenCalledWith(41, { enabled: true, pause_minutes: 12 })
    expect(wrapper.get<HTMLInputElement>('[data-testid="anti-distillation-minutes"]').element.value).toBe('17')
    expect(mocks.showSuccess).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('rejects invalid duration and reloads when account changes', async () => {
    const wrapper = mount(AccountAntiDistillationSettings, {
      props: { accountId: 41 },
      global: { plugins: [createPinia()] },
    })
    await flushPromises()
    await wrapper.get('[data-testid="anti-distillation-toggle"]').trigger('click')
    await wrapper.get('[data-testid="anti-distillation-minutes"]').setValue('0')
    expect(wrapper.get<HTMLButtonElement>('[data-testid="anti-distillation-save"]').element.disabled).toBe(true)
    await wrapper.setProps({ accountId: 42 })
    await flushPromises()
    expect(mocks.get).toHaveBeenCalledWith(42)
    wrapper.unmount()
  })
})
