import { describe, expect, it, vi } from 'vitest'

import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ checkAuth: vi.fn(), isAuthenticated: false, isAdmin: false, isSimpleMode: false })
}))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ siteName: 'Sub2API', backendModeEnabled: false, cachedPublicSettings: null })
}))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('@/stores/adminCompliance', () => ({ useAdminComplianceStore: () => ({}) }))
vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() })
}))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => ({ triggerPrefetch: vi.fn() }) }))
vi.mock('@/router/title', () => ({ resolveRouteDocumentTitle: () => 'Payment result' }))

const pollOrderStatus = vi.hoisted(() => vi.fn())
vi.mock('@/stores/payment', () => ({ usePaymentStore: () => ({ pollOrderStatus }) }))
vi.mock('@/stores/lottery', () => ({ useLotteryStore: () => ({ enabled: false }) }))
vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

it('binds the result to the new order when only the query changes', async () => {
  const { default: appRouter } = await import('@/router')
  const result = appRouter.options.routes.find(route => route.name === 'PaymentResult')!
  const router = createRouter({ history: createMemoryHistory(), routes: [result] })
  let finishFirst!: (order: unknown) => void
  pollOrderStatus.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve }))
    .mockResolvedValueOnce({ id: 43, status: 'CANCELLED' })
  await router.push('/payment/result?order_id=42')
  const wrapper = mount(RouterView, { global: { plugins: [router], stubs: { OrderStatusBadge: true } } })
  try {
    await flushPromises()
    await router.push('/payment/result?order_id=43')
    await flushPromises()
    finishFirst({ id: 42, status: 'EXPIRED' })
    await flushPromises()
    expect(pollOrderStatus.mock.calls).toEqual([[42], [43]])
    expect(wrapper.text()).toContain('#43')
    expect(wrapper.text()).not.toContain('#42')
  } finally {
    wrapper.unmount()
  }
})

const statusKeys = ['success', 'subscriptionSuccess', 'processing', 'failed'] as const

describe('/payment/result 浏览器标签标题', () => {
  it('路由标题使用中性 key，而不是成功状态文案', async () => {
    const { default: router } = await import('@/router')
    const record = router.getRoutes().find(route => route.name === 'PaymentResult')

    expect(record?.path).toBe('/payment/result')
    expect(record?.meta.titleKey).toBe('payment.result.title')
    for (const key of statusKeys) {
      expect(record?.meta.titleKey).not.toBe(`payment.result.${key}`)
    }
  })

  it('各语言都提供与状态文案不同的中性标题', () => {
    for (const [locale, messages] of Object.entries({ en, zh })) {
      const title = messages.payment.result.title
      expect(typeof title, `${locale} payment.result.title`).toBe('string')
      expect(title.trim().length, `${locale} payment.result.title`).toBeGreaterThan(0)
      for (const key of statusKeys) {
        expect(title, `${locale} payment.result.title`).not.toBe(messages.payment.result[key])
      }
    }
  })
})
