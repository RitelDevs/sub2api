import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import LocaleSwitcher from '../LocaleSwitcher.vue'

const { setLocale } = vi.hoisted(() => ({ setLocale: vi.fn() }))

vi.mock('@/i18n', () => ({
  setLocale,
  availableLocales: [
    { code: 'en', name: 'English', flag: '🇺🇸' },
    { code: 'zh-Hant-HK', name: '繁體中文（香港）', flag: '🇭🇰' },
    { code: 'zh', name: '简体中文', flag: '🇨🇳' }
  ]
}))

vi.mock('vue-i18n', () => ({ useI18n: () => ({
  locale: { value: 'zh' },
  t: (key: string) => key === 'common.retry' ? '重试' : '加载中'
}) }))

const reload = vi.fn()
enableAutoUnmount(afterEach)

const mountSwitcher = () =>
  mount(LocaleSwitcher, { attachTo: document.body, global: { stubs: { Icon: true } } })

const choose = async (wrapper: ReturnType<typeof mountSwitcher>, name: string) => {
  await wrapper.get('button').trigger('click')
  const option = wrapper.findAll('button').find((button) => button.text().includes(name))
  await option!.trigger('click')
  await flushPromises()
}

describe('LocaleSwitcher', () => {
  beforeEach(() => {
    setLocale.mockReset().mockResolvedValue(true)
    reload.mockReset()
    vi.stubGlobal('location', { ...window.location, reload })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // 分组名称等内容由后端按请求语言返回，已加载的数据要靠整页刷新换成新语言
  it('reloads the page after switching to another language', async () => {
    const wrapper = mountSwitcher()

    await choose(wrapper, 'English')

    expect(setLocale).toHaveBeenCalledWith('en', expect.any(AbortSignal))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(setLocale.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0])
  })

  it('offers Hong Kong Traditional Chinese and reloads after selecting it', async () => {
    const wrapper = mountSwitcher()
    await choose(wrapper, '繁體中文（香港）')
    expect(setLocale).toHaveBeenCalledWith('zh-Hant-HK', expect.any(AbortSignal))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does nothing when the current language is chosen again', async () => {
    const wrapper = mountSwitcher()

    await choose(wrapper, '简体中文')

    expect(setLocale).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('keeps a failed choice open, focuses retry for keyboard users and retries the same language', async () => {
    setLocale.mockRejectedValueOnce(new Error('Failed to import /assets/private-module.js'))
    const wrapper = mountSwitcher()
    const trigger = wrapper.get('button')
    trigger.element.focus()
    await trigger.trigger('click')
    await flushPromises()
    const english = wrapper.findAll('button')[1]
    expect(document.activeElement).toBe(english.element)
    await english.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('加载')
    expect(wrapper.text()).not.toContain('private-module')
    expect(reload).not.toHaveBeenCalled()
    const retry = wrapper.findAll('button').find(button => button.text().includes('重试'))!
    expect(document.activeElement).toBe(retry.element)
    await retry.trigger('click')
    await flushPromises()
    expect(setLocale.mock.calls.map(([code]) => code)).toEqual(['en', 'en'])
    expect(reload).toHaveBeenCalledTimes(1)
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('shows an offline error without a reload and allows a cached choice while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    setLocale.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountSwitcher()
    await choose(wrapper, 'English')
    expect(wrapper.get('[role=alert]').text()).toContain('联网')
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('true')
    await wrapper.findAll('button')[2].trigger('click')
    await flushPromises()
    expect(setLocale.mock.calls.map(([code]) => code)).toEqual(['en', 'zh-Hant-HK'])
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    expect(reload).not.toHaveBeenCalled()
  })

  it('suppresses repeated activation and keeps Escape and focus working during a slow request', async () => {
    let reject!: (error: Error) => void
    setLocale.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
    const wrapper = mountSwitcher()
    await choose(wrapper, 'English')
    const trigger = wrapper.get('button')
    const option = wrapper.findAll('button')[1]
    await option.trigger('click')
    expect(setLocale).toHaveBeenCalledTimes(1)
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await option.trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(trigger.element)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    expect(setLocale.mock.calls[0][1].aborted).toBe(true)
    expect(wrapper.findAll('button')[1].attributes('aria-disabled')).toBe('false')
    reject(new Error('stale request'))
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('cancels an unfinished choice when leaving the page and never reloads the next view', async () => {
    let finish!: (accepted: boolean) => void
    setLocale.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountSwitcher()
    await choose(wrapper, 'English')
    const signal = setLocale.mock.calls[0][1]
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    finish(true)
    await flushPromises()
    expect(reload).not.toHaveBeenCalled()
  })
})
