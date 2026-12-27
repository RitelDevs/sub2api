import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALIPAY_DEEP_LINK_FALLBACK_DELAY_MS,
  ALIPAY_EMBEDDED_BROWSER_FALLBACK_DELAY_MS,
  buildAlipayDeepLink,
  createAlipayDeepLinkLauncher,
} from '../alipayDeepLink'

class FakeEventTarget {
  private readonly listeners = new Map<string, Set<EventListener>>()

  addEventListener(type: string, listener: EventListener) {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener) {
    this.listeners.get(type)?.delete(listener)
  }

  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new Event(type))
    }
  }
}

class FakeVisibilityDocument extends FakeEventTarget {
  hidden = false
}

describe('Alipay deep link', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('URL-encodes the dynamic qr_code exactly once', () => {
    const qrCode = 'https://qr.alipay.com/bax123?subject=A B&return=https%3A%2F%2Fexample.com%2Fpaid'
    const deepLink = buildAlipayDeepLink(qrCode)

    expect(deepLink).toBe(
      `alipays://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(qrCode)}`,
    )
    expect(decodeURIComponent(deepLink.split('&qrcode=')[1])).toBe(qrCode)
  })

  function launch(userAgent: string, assignLocation = vi.fn()) {
    const visibility = new FakeVisibilityDocument()
    const lifecycle = new FakeEventTarget()
    const onStateChange = vi.fn()
    createAlipayDeepLinkLauncher({
      qrCode: 'https://qr.alipay.com/dynamic-order-1',
      document: visibility,
      lifecycleTarget: lifecycle,
      userAgent,
      assignLocation,
      onStateChange,
    }).launch()
    return { visibility, lifecycle, onStateChange }
  }

  it('shows fallback after the visible-page timeout', async () => {
    const assignLocation = vi.fn()
    const { onStateChange } = launch('Mozilla/5.0 Mobile Safari', assignLocation)
    expect(assignLocation).toHaveBeenCalledWith(buildAlipayDeepLink('https://qr.alipay.com/dynamic-order-1'))
    expect(onStateChange).toHaveBeenLastCalledWith('launching')

    await vi.advanceTimersByTimeAsync(ALIPAY_DEEP_LINK_FALLBACK_DELAY_MS - 1)
    expect(onStateChange).not.toHaveBeenCalledWith('fallback')
    await vi.advanceTimersByTimeAsync(1)
    expect(onStateChange).toHaveBeenLastCalledWith('fallback')
  })

  it.each([
    'Mozilla/5.0 MicroMessenger/8.0',
    'Mozilla/5.0 MQQBrowser/13.7 Mobile',
    'Mozilla/5.0 Mobile QQ/9.0',
  ])('uses the fast fallback window in restricted browser %s', async (userAgent) => {
    const { onStateChange } = launch(userAgent)
    await vi.advanceTimersByTimeAsync(ALIPAY_EMBEDDED_BROWSER_FALLBACK_DELAY_MS)
    expect(onStateChange).toHaveBeenLastCalledWith('fallback')
  })

  it.each(['visibilitychange', 'pagehide'])('keeps fallback hidden once %s hands the page to the app', async (event) => {
    const { visibility, lifecycle, onStateChange } = launch('Mozilla/5.0 iPhone')
    if (event === 'pagehide') {
      lifecycle.dispatch(event)
    } else {
      visibility.hidden = true
      visibility.dispatch(event)
    }
    await vi.advanceTimersByTimeAsync(ALIPAY_DEEP_LINK_FALLBACK_DELAY_MS)

    expect(onStateChange).toHaveBeenLastCalledWith('backgrounded')
    expect(onStateChange).not.toHaveBeenCalledWith('fallback')
  })
})
