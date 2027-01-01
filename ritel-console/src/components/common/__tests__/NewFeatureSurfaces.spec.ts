import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, type Component } from 'vue'
import NewFeatureBadge from '../NewFeatureBadge.vue'
import AccountPerformanceCell from '@/components/account/AccountPerformanceCell.vue'
import AutoConfigHistory from '@/components/admin/operations/AutoConfigHistory.vue'
import OAuthDegradationCard from '@/components/admin/operations/OAuthDegradationCard.vue'
import ApiKeyModelPolicyDialog from '@/components/admin/user/ApiKeyModelPolicyDialog.vue'
import UserApiKeysModal from '@/components/admin/user/UserApiKeysModal.vue'
import BinanceUIDRateSettings from '@/components/payment/BinanceUIDRateSettings.vue'
import PaymentProviderDialog from '@/components/payment/PaymentProviderDialog.vue'
import PaymentProviderList from '@/components/payment/PaymentProviderList.vue'
import ProviderCard from '@/components/payment/ProviderCard.vue'
import { NEW_FEATURE_NOTICES as N } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import type { AdminUser, ApiKey, User } from '@/types'
import type { ProviderInstance } from '@/types/payment'
import { defaultOAuthDegradationConfig } from '@/utils/oauthDegradation'
import KeysView from '@/views/user/KeysView.vue'

const { login, listKeys } = vi.hoisted(() => ({ login: vi.fn(), listKeys: vi.fn() }))
vi.mock('@/api', async () => ({
  authAPI: { login, logout: vi.fn(), getPublicSettings: vi.fn().mockResolvedValue({}) },
  isTotp2FARequired: (await vi.importActual<typeof import('@/api/auth')>('@/api/auth')).isTotp2FARequired,
  passkeyAPI: {},
  keysAPI: { list: listKeys, getConcurrency: vi.fn().mockResolvedValue({ items: [] }) },
  usageAPI: { getDashboardApiKeysUsage: vi.fn().mockResolvedValue({ stats: {} }) },
  userGroupsAPI: { getAvailable: vi.fn().mockResolvedValue([]), getUserGroupRates: vi.fn().mockResolvedValue({}) },
}))
vi.mock('@/api/admin', () => ({ adminAPI: {
  users: { getUserApiKeys: listKeys }, groups: { getAll: vi.fn().mockResolvedValue([]) },
} }))
vi.mock('@/api/admin/autoConfig', () => ({ getAutoConfigEvents: vi.fn().mockResolvedValue({ items: [], has_more: false }) }))
vi.mock('vue-router', async original => ({
  ...await original<typeof import('vue-router')>(),
  useRoute: () => ({ path: '/keys', query: { view: 'table' } }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn(), fetchPublicSettings: vi.fn().mockResolvedValue({}) }) }))
vi.mock('@/stores/onboarding', () => ({ useOnboardingStore: () => ({ isCurrentStep: () => false }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }),
}))

const admin = { id: 41, role: 'admin', email: 'admin@example.test' } as User
const key = {
  id: 17, user_id: 41, name: 'Fixture key', key: 'sk-notice-fixture-only', status: 'active',
  group_id: null, group_ids: [], created_at: '2026-11-04', quota: 0, quota_used: 0,
  rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0,
} as unknown as ApiKey
const badge = '[data-testid="new-feature-badge"]'
const stubs = {
  AppLayout: { template: '<div><slot /></div>' },
  TablePageLayout: { template: '<div><slot name="table" /></div>' },
  KeyWorkspaceTable: { props: ['data'], template: '<div><div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div></div>' },
  BaseDialog: { props: { show: { type: Boolean, default: true } }, template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
  VueDraggable: { template: '<div><slot /></div>' },
  RouterLink: true, UserKeyRiskNotices: true, ModelWhitelistSelector: true, ConfirmDialog: true,
  EmptyState: true, Select: true, ToggleSwitch: true, Pagination: true, Icon: true, UseKeyModal: true,
  BulkEditKeysModal: true, EndpointPopover: true, GroupBadge: true, GroupOptionItem: true,
}

let pinia: Pinia
enableAutoUnmount(afterEach)
beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().$patch({ user: { ...admin }, token: 'fixture-token' })
  listKeys.mockResolvedValue({ items: [key], total: 1, page: 1, page_size: 20, pages: 1 })
  login.mockResolvedValue({ access_token: 'fixture-token', token_type: 'Bearer', user: admin })
})

const render = (component: Component, props: Record<string, unknown> = {}) =>
  mount(component, { props, global: { plugins: [pinia], stubs } })
const shownIds = (wrapper: VueWrapper) => [...new Set(wrapper.findAllComponents(NewFeatureBadge)
  .filter(item => item.find(badge).exists())
  .map(item => item.props('noticeId')))].sort()

const provider = (providerKey: string): ProviderInstance => ({
  id: 1, name: 'Fixture provider', provider_key: providerKey, config: {}, supported_types: [providerKey],
  enabled: true, payment_mode: '', refund_enabled: false, allow_user_refund: false, limits: '', sort_order: 0,
})
const card = (providerKey: string) => (userId: number | null) =>
  render(ProviderCard, { userId, provider: provider(providerKey), enabled: true, availableTypes: [] })
const providerList = (providers: ProviderInstance[]) => (userId: number | null) => render(PaymentProviderList, {
  userId, providers, loading: false, canCreate: true,
  enabledPaymentTypes: ['binance_pay'], allPaymentTypes: [], redirectLabel: '',
})
const providerDialog = (providerKey: string) => async (userId: number | null) => {
  const options = [{ value: providerKey, label: providerKey }]
  const wrapper = render(PaymentProviderDialog, {
    userId, show: true, saving: false, editing: null, redirectLabel: '',
    allKeyOptions: options, enabledKeyOptions: options, allPaymentTypes: options,
  })
  ;(wrapper.vm as unknown as { reset: (key: string) => void }).reset(providerKey)
  await flushPromises()
  return wrapper
}
async function keysPage() {
  const view = render(KeysView)
  await flushPromises()
  await view.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
  return view
}
const keyEditor = async () => (await keysPage()).findComponent({ name: 'KeyEditor' }) as VueWrapper
const userKeysModal = async () => {
  const wrapper = render(UserApiKeysModal, { show: false, user: { id: 99, email: 'customer@example.test' } as AdminUser })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

const keyNotices = [N.apiKeyModelPolicy, N.apiKeyLongContext, N.apiKeyContextTokenLimit, N.apiKeyAccountAllowlist]
const providerExclusive: string[] = [N.binanceUIDPayment, N.binanceUIDPaymentProxy, N.okxUIDPayment, N.bepusdtPayment, N.dfyCheckout]

type Surface = [
  name: string,
  notices: string[],
  open: (userId: number | null) => VueWrapper | Promise<VueWrapper>,
  hiddenFor?: 'no user' | 'ordinary user',
]
const surfaces: Surface[] = [
  ['account performance cell', [N.accountAverageCache, N.accountUpstreamHTTPErrorRate],
    userId => render(AccountPerformanceCell, { noticeUserId: userId }), 'no user'],
  ['Airwallex card', [N.paymentProviderFees], card('airwallex'), 'no user'],
  ['Binance card', [N.paymentProviderFees, N.binanceUIDPayment], card('binance_pay'), 'no user'],
  ['OKX card', [N.paymentProviderFees, N.okxUIDPayment], card('okx_pay'), 'no user'],
  ['BEpusdt card', [N.paymentProviderFees, N.bepusdtPayment], card('bepusdt'), 'no user'],
  ['provider list header', [N.paymentProviderFees], providerList([]), 'no user'],
  ['provider list card', [N.paymentProviderFees, N.binanceUIDPayment], providerList([provider('binance_pay')]), 'no user'],
  ['Airwallex dialog', [N.paymentProviderFees], providerDialog('airwallex'), 'no user'],
  ['Binance dialog', [N.paymentProviderFees, N.binanceUIDPayment, N.binanceUIDPaymentProxy], providerDialog('binance_pay'), 'no user'],
  ['OKX dialog', [N.paymentProviderFees, N.okxUIDPayment], providerDialog('okx_pay'), 'no user'],
  ['BEpusdt dialog', [N.paymentProviderFees, N.bepusdtPayment], providerDialog('bepusdt'), 'no user'],
  ['UID rate settings', [N.okxUIDPayment],
    userId => render(BinanceUIDRateSettings, { userId, noticeId: N.okxUIDPayment }), 'no user'],
  ['key editor', keyNotices, keyEditor, 'ordinary user'],
  ['admin user-keys modal', keyNotices, userKeysModal, 'ordinary user'],
  ['key model policy dialog', [N.apiKeyLongContext, N.apiKeyContextTokenLimit, N.apiKeyAccountAllowlist],
    () => render(ApiKeyModelPolicyDialog, { show: true, apiKey: key }), 'ordinary user'],
  ['OAuth degradation card',
    [N.oauthDegradationActions, N.oauthDegradationCandyRetest, N.oauthDegradation429, N.oauth429IndependentTests],
    userId => render(OAuthDegradationCard, { userId, modelValue: defaultOAuthDegradationConfig() }), 'no user'],
  ['auto-config history', [N.oauth429IndependentTests], () => render(AutoConfigHistory, { refreshKey: 0 })],
]

describe('new-feature dot', () => {
  it('is dismissed once for every copy and for that user only, without activating its surroundings', async () => {
    const activated = vi.fn()
    const dot = (noticeId: string, userId = 41) => h(NewFeatureBadge, { noticeId, userId })
    const page = () => render({ render: () => h('div', { onClick: activated }, [dot('a'), dot('a'), dot('b')]) })
    const first = page()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    first.get(badge).element.dispatchEvent(click)
    await flushPromises()
    expect(click.defaultPrevented).toBe(true)
    expect(activated).not.toHaveBeenCalled()
    expect(first.findAll(badge)).toHaveLength(1)

    pinia = createPinia()
    expect(shownIds(page())).toEqual(['b'])
    const reused = render(NewFeatureBadge, { noticeId: 'a', userId: 41 })
    for (const [props, visible] of [
      [{ userId: null }, false], [{ userId: 42 }, true], [{ userId: 41 }, false], [{ noticeId: 'future' }, true],
    ] as const) {
      await reused.setProps(props)
      expect(reused.find(badge).exists()).toBe(visible)
    }
  })

  it('shares the hosted checkout notice across the card and editor without reviving older notices', async () => {
    useNewFeatureNoticeStore().dismiss(admin.id, N.paymentProviderFees)
    const instance = card('dfy_checkout')(admin.id)
    const editor = await providerDialog('dfy_checkout')(admin.id)
    expect(shownIds(instance)).toEqual([N.dfyCheckout])
    expect(shownIds(editor)).toEqual([N.dfyCheckout])
    await editor.get(badge).trigger('click')
    expect(shownIds(instance)).toEqual([])
    pinia = createPinia()
    expect(shownIds(card('dfy_checkout')(admin.id))).toEqual([])
    expect(shownIds(card('binance_pay')(admin.id))).toEqual([N.binanceUIDPayment])
  })

  it.each(surfaces)('on the %s shows and dismisses its notices for the viewer only', async (_name, notices, open, hiddenFor) => {
    if (hiddenFor) {
      if (hiddenFor === 'ordinary user') useAuthStore().$patch({ user: { role: 'user' } })
      expect((await open(hiddenFor === 'no user' ? null : admin.id)).findAll(badge)).toHaveLength(0)
      useAuthStore().$patch({ user: { role: 'admin' } })
    }
    const wrapper = await open(admin.id)
    const shown = shownIds(wrapper)
    expect(shown).toEqual(expect.arrayContaining(notices))
    expect(shown.filter(id => providerExclusive.includes(id) && !notices.includes(id))).toEqual([])

    for (const dot of wrapper.findAll(badge)) await dot.trigger('click')
    expect(wrapper.findAll(badge)).toHaveLength(0)
    const store = useNewFeatureNoticeStore()
    expect(notices.filter(id => !store.isDismissed(admin.id, id))).toEqual([])
  })

  it.each(['gelv', 'squarespace'])('announces no fee feature for signed-quote provider %s', async providerKey => {
    expect(card(providerKey)(41).findAll(badge)).toHaveLength(0)
    expect((await providerDialog(providerKey)(41)).findAll(badge)).toHaveLength(0)
  })
})

it('closes the key editor on logout and keeps dismissed dots dismissed after signing in again', async () => {
  const auth = useAuthStore()
  const view = await keysPage()
  await view.get('[data-test="edit-key-model-policy"]').trigger('click')
  for (const dot of view.findAll(badge)) await dot.trigger('click')
  expect(view.find('#key-form').exists()).toBe(true)
  expect(view.findComponent(ApiKeyModelPolicyDialog).exists()).toBe(true)

  await auth.logout()
  await flushPromises()
  expect(view.find('#key-form').exists()).toBe(false)
  expect(view.findComponent(ApiKeyModelPolicyDialog).exists()).toBe(false)

  await auth.login({ email: admin.email, password: 'fixture-password' })
  await flushPromises()
  expect(auth.user?.id).toBe(admin.id)
  expect(view.find('#key-form').exists()).toBe(false)
  await view.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
  const editor = view.findComponent({ name: 'KeyEditor' }) as VueWrapper
  expect(editor.findAllComponents(NewFeatureBadge).length).toBeGreaterThan(0)
  expect(editor.findAll(badge)).toHaveLength(0)
  await auth.logout()
})
