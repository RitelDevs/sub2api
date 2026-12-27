import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import Toast from '../Toast.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('@/api/admin/system', () => ({}))
vi.mock('@/api/auth', () => ({}))

enableAutoUnmount(afterEach)
afterEach(() => { vi.useRealTimers() })

function render() {
  const pinia = createPinia()
  mount(Toast, { global: { plugins: [pinia], stubs: { Icon: true, BrandShape: true } } })
  const stack = document.body.querySelector<HTMLElement>(':scope > .console-toast-stack')!
  return { stack, store: useAppStore(pinia) }
}

describe('global notifications', () => {
  it('keeps viewport scrolling and click-through space outside the bounded cards', async () => {
    const { stack, store } = render()
    expect(stack.getAttribute('aria-live')).toBe('polite')
    expect(stack.getAttribute('popover')).toBe('manual')
    expect([...stack.classList]).toEqual(expect.arrayContaining(['fixed', 'inset-0', 'overflow-y-auto', 'pointer-events-none']))
    expect(stack.classList.contains('max-w-md')).toBe(false)
    store.showToast('error', 'x'.repeat(1500))
    store.showToast('success', '已保存')
    await nextTick()
    const cards = stack.querySelectorAll('.console-toast-card')
    expect(cards).toHaveLength(2)
    expect([...cards[0].classList]).toEqual(expect.arrayContaining(['max-w-md', 'pointer-events-auto']))
    expect(cards[0].querySelector('.overflow-y-auto')?.textContent).toContain('x'.repeat(1500))
    cards[0].querySelector('button')!.click()
    await nextTick()
    expect(stack.querySelectorAll('.console-toast-card')).toHaveLength(1)
    expect(stack.textContent).toContain('已保存')
  })

  it('expires only the timed card and keeps the live region mounted', async () => {
    vi.useFakeTimers()
    const { stack, store } = render()
    store.showToast('warning', '临时通知', 2000)
    store.showToast('info', '持续通知')
    await nextTick()
    expect(stack.querySelector<HTMLElement>('.toast-progress')?.style.animationDuration).toBe('2000ms')
    await vi.advanceTimersByTimeAsync(2000)
    expect(stack.textContent).not.toContain('临时通知')
    expect(stack.textContent).toContain('持续通知')
    store.clearAllToasts()
    await nextTick()
    expect(stack.isConnected).toBe(true)
    expect(stack.querySelector('.console-toast-card')).toBeNull()
  })
})
