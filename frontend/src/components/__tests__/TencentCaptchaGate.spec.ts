import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TencentCaptchaGate from '@/components/TencentCaptchaGate.vue'
import { loadTencentCaptcha, resetTencentCaptchaLoaderForTest } from '@/utils/tencentCaptcha'

const locale = { value: 'zh' }

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ locale })
}))

type CaptchaResult = {
  ret: number
  ticket?: string | null
  randstr?: string | null
  errorCode?: number
}

enableAutoUnmount(afterEach)

// Mainland SDK instances get (appId, callback); international ones (container, appId, callback, options).
function installSdk() {
  const sdk = {
    instances: [] as unknown[][],
    show: vi.fn(),
    destroy: vi.fn(),
    answer(result: CaptchaResult) {
      const callback = sdk.instances.at(-1)!.find(arg => typeof arg === 'function')
      ;(callback as (result: CaptchaResult) => void)(result)
    }
  }
  window.TencentCaptcha = class {
    constructor(...received: unknown[]) {
      sdk.instances.push(received)
    }
    show = sdk.show
    destroy = sdk.destroy
  } as unknown as typeof window.TencentCaptcha
  return sdk
}

function installInternationalSdk() {
  window.TCaptchaGlobal = true
  return installSdk()
}

const mountGate = (region?: 'intl') => mount(TencentCaptchaGate, { props: { appId: '123456789', region } })
const internationalContainer = (wrapper: ReturnType<typeof mountGate>) =>
  wrapper.get('[data-testid="tencent-captcha-international-container"]')
const findScript = (name: string) => document.head.querySelector<HTMLScriptElement>(`script[src*="${name}"]`)

describe('TencentCaptchaGate', () => {
  beforeEach(() => {
    locale.value = 'zh'
    delete window.TencentCaptcha
    delete window.TCaptchaGlobal
    document.head
      .querySelectorAll('script[src*="TJCaptcha.js"], script[src*="TJNCaptcha-global.js"]')
      .forEach((node) => node.remove())
    resetTencentCaptchaLoaderForTest()
  })

  it.each([
    ['resolves proof after Tencent SDK success', { ret: 0, ticket: 'ticket-value', randstr: 'rand-value' }, { ticket: 'ticket-value', randstr: 'rand-value' }],
    ['resolves null when the user closes the popup', { ret: 2, ticket: null }, null]
  ])('%s', async (_name, result, proof) => {
    const sdk = installSdk()
    const verification = mountGate().vm.verify()
    await flushPromises()
    sdk.answer(result)

    await expect(verification).resolves.toEqual(proof)
  })

  it('rejects SDK load failures and disaster-recovery tickets', async () => {
    const loadVerification = mountGate().vm.verify()
    await flushPromises()
    const script = findScript('TJCaptcha.js')
    expect(script).not.toBeNull()
    script?.dispatchEvent(new Event('error'))
    await expect(loadVerification).rejects.toThrow('Failed to load Tencent Captcha SDK')

    const sdk = installSdk()
    const resultVerification = mountGate().vm.verify()
    await flushPromises()
    sdk.answer({ ret: 0, ticket: 'trerror_1001_123456789', randstr: '@fallback', errorCode: 1001 })

    await expect(resultVerification).rejects.toThrow('Tencent Captcha verification failed')
  })

  it('reuses one pending promise for concurrent verify calls', async () => {
    const sdk = installSdk()
    const wrapper = mountGate()

    const first = wrapper.vm.verify()
    const second = wrapper.vm.verify()
    await flushPromises()
    sdk.answer({ ret: 0, ticket: 'ticket-value', randstr: 'rand-value' })

    await expect(first).resolves.toEqual({ ticket: 'ticket-value', randstr: 'rand-value' })
    await expect(second).resolves.toEqual({ ticket: 'ticket-value', randstr: 'rand-value' })
    expect(sdk.show).toHaveBeenCalledOnce()
  })

  // 国际站新版 SDK 会先把 Robot checkbox 渲染到首参容器，点击后才弹出挑战。
  // 容器必须位于当前表单中；传 document.body 会让 checkbox 落在页面末尾并超出视口。
  it('passes a visible in-form container first for the international site', async () => {
    const sdk = installInternationalSdk()
    const wrapper = mountGate('intl')

    const verification = wrapper.vm.verify()
    await flushPromises()

    const container = internationalContainer(wrapper)
    expect(sdk.instances).toHaveLength(1)
    const [element, appId, callback, options] = sdk.instances[0]
    expect(element).toBe(container.element)
    expect(element).not.toBe(document.body)
    await vi.waitFor(() => expect(container.classes()).not.toContain('scale-[0.01]'))
    expect(appId).toBe('123456789')
    expect(typeof callback).toBe('function')
    expect(options).toMatchObject({ enableAutoCheck: false, type: 'popup' })

    sdk.answer({ ret: 0, ticket: 'ticket-value', randstr: 'rand-value' })
    await expect(verification).resolves.toEqual({
      ticket: 'ticket-value',
      randstr: 'rand-value'
    })
    expect(container.classes()).not.toContain('scale-[0.01]')
  })

  it('preloads the international checkbox on mount and reuses its proof', async () => {
    const sdk = installInternationalSdk()
    const wrapper = mountGate('intl')
    const container = internationalContainer(wrapper)

    await flushPromises()
    await vi.waitFor(() => expect(container.classes()).not.toContain('scale-[0.01]'))
    sdk.answer({ ret: 0, ticket: 'preloaded-ticket', randstr: 'preloaded-rand' })
    await flushPromises()

    await expect(wrapper.vm.verify()).resolves.toEqual({
      ticket: 'preloaded-ticket',
      randstr: 'preloaded-rand'
    })
    expect(container.classes()).not.toContain('scale-[0.01]')
  })

  it('refreshes a preloaded proof before the provider ticket expires', async () => {
    vi.useFakeTimers()
    try {
      const sdk = installInternationalSdk()
      const wrapper = mountGate('intl')

      await flushPromises()
      sdk.answer({ ret: 0, ticket: 'expired-ticket', randstr: 'expired-rand' })
      await flushPromises()
      vi.advanceTimersByTime(4 * 60 * 1000)

      const verification = wrapper.vm.verify()
      await flushPromises()
      expect(sdk.instances).toHaveLength(2)

      sdk.answer({ ret: 0, ticket: 'fresh-ticket', randstr: 'fresh-rand' })
      await expect(verification).resolves.toEqual({
        ticket: 'fresh-ticket',
        randstr: 'fresh-rand'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the three-argument form for the Chinese mainland site', async () => {
    const sdk = installSdk()
    void mountGate().vm.verify()
    await flushPromises()

    expect(sdk.instances[0][0]).toBe('123456789')
    expect(typeof sdk.instances[0][1]).toBe('function')
  })

  // 页面上已有的全局构造函数可能来自另一个站点（例如开发期 HMR 重置了模块状态）。
  // 两个站点签名不兼容，错配会抛错，因此站点不一致时必须重新加载对应脚本而不是复用。
  it.each([
    ['on a clean page', false],
    ['instead of reusing a mainland global', true]
  ])('loads the international SDK script for the international site %s', async (_name, mainlandGlobal) => {
    if (mainlandGlobal) installSdk()
    void mountGate('intl').vm.verify()
    await flushPromises()

    expect(findScript('TJNCaptcha-global.js')?.src).toBe('https://ca.turing.captcha.qcloud.com/TJNCaptcha-global.js')
  })

  it('does not inject a second SDK when the region changes in one page', async () => {
    installSdk()
    const constructor = window.TencentCaptcha
    delete window.TencentCaptcha

    const firstLoad = loadTencentCaptcha('cn')
    const firstScript = findScript('TJCaptcha.js')
    expect(firstScript).not.toBeNull()
    window.TencentCaptcha = constructor
    firstScript?.dispatchEvent(new Event('load'))
    await expect(firstLoad).resolves.toBe(constructor)

    await expect(loadTencentCaptcha('intl')).rejects.toThrow(
      'Tencent Captcha region changed; reload the page to apply it'
    )
    expect(findScript('TJNCaptcha-global.js')).toBeNull()
  })

  it('settles a pending verification when reset', async () => {
    const sdk = installSdk()
    const wrapper = mountGate()

    const verification = wrapper.vm.verify()
    await flushPromises()
    wrapper.vm.reset()

    await expect(verification).resolves.toBeNull()
    expect(sdk.destroy).toHaveBeenCalledOnce()
  })

  it('reinitializes the international checkbox after reset', async () => {
    const sdk = installInternationalSdk()
    const wrapper = mountGate('intl')

    await flushPromises()
    expect(sdk.instances).toHaveLength(1)
    wrapper.vm.reset()
    await flushPromises()

    expect(sdk.destroy).toHaveBeenCalledOnce()
    expect(sdk.instances).toHaveLength(2)
    expect(internationalContainer(wrapper).classes()).not.toContain('scale-[0.01]')
  })
})
