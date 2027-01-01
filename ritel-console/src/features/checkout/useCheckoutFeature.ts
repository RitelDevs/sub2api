import { allowsDfy } from '@/components/payment/dfyCheckout'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { paymentAPI } from '@/api/payment'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { getVisibleMethods, normalizeVisibleMethod } from '@/components/payment/paymentFlow'
import { normalizePaymentCurrency } from '@/components/payment/currency'
import { clearSubscriptionReturn, readSubscriptionReturn, saveSubscriptionReturn } from '@/views/user/paymentUx'
import { hasWechatResumeQuery, parseWechatResumeRoute, stripWechatResumeQuery } from '@/views/user/paymentWechatResume'
import type { CheckoutInfoResponse, SubscriptionPlan, SubscriptionRenewalMode } from '@/types/payment'
import { defaultChoice, isRetailRecharge, planAvailable, rechargeBounds, type PaymentChoice } from './pricing'
import type { OrderIntent } from './gateway'
import { useCheckoutOrder } from './useCheckoutOrder'
import { useBalancePurchase } from './useBalancePurchase'

type Tab = 'recharge' | 'subscription'
type Selection =
  | { step: 'recharge' }
  | { step: 'plans'; renewals?: SubscriptionPlan[] }
  | { step: 'review'; plan: SubscriptionPlan; renewalMode: SubscriptionRenewalMode }

type Notice = { kind: 'success' | 'error'; key: string }

async function fetchCheckout() {
  const { data } = await paymentAPI.getCheckoutInfo()
  const methods = getVisibleMethods(data.methods)
  if (methods.dfy_checkout && !allowsDfy(data)) delete methods.dfy_checkout
  return { ...data, plans: data.plans ?? [], methods }
}

export function useCheckoutFeature(route: RouteLocationNormalizedLoaded, router: Router) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const app = useAppStore()
  const subscriptions = useSubscriptionStore()
  const gateway = useCheckoutOrder(router)
  const credit = useBalancePurchase()
  const checkout = shallowRef<CheckoutInfoResponse>()
  const loadState = ref<'loading' | 'failed' | 'ready'>('loading')
  const selection = ref<Selection>({ step: 'recharge' })
  const choice = ref<PaymentChoice>({ method: '', subtype: '' })
  const amount = ref<number | null>(null)
  // Only the selection survives browsing plans. Returning to top-up requires a fresh coupon quote.
  const couponId = ref<number>()
  watch(() => route.query.coupon, value => {
    const id = Number(value)
    couponId.value = Number.isSafeInteger(id) && id > 0 ? id : undefined
  }, { immediate: true })
  const returnPlanId = ref<number>()
  const notice = ref<Notice>()
  let wechatOpenid = ''
  let session = new AbortController()

  const user = computed(() => auth.user)
  const activeSubscriptions = computed(() => subscriptions.ownerUserId === user.value?.id
    ? subscriptions.activeSubscriptions.filter(sub => sub.user_id === user.value?.id) : [])
  const isSimpleMode = computed(() => auth.isSimpleMode)
  const subscriptionEnabled = computed(() => resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.subscription))
  const tabs = computed(() => {
    const available: Tab[] = []
    if (!checkout.value?.balance_disabled) available.push('recharge')
    if (subscriptionEnabled.value) available.push('subscription')
    return available
  })
  const tab = computed<Tab>(() => selection.value.step === 'recharge' ? 'recharge' : 'subscription')
  const busy = computed(() => gateway.creating.value || credit.buying.value)
  const currency = computed(() => normalizePaymentCurrency(checkout.value?.methods[choice.value.method]?.currency))
  const returnPlan = computed(() => subscriptionEnabled.value
    ? checkout.value?.plans.find(plan => plan.id === returnPlanId.value && planAvailable(plan)) : undefined)
  const browsing = computed(() => loadState.value === 'ready' && !gateway.lookupOnly.value && !gateway.order.value && selection.value.step !== 'review')

  function switchTab(next: Tab) {
    selection.value = { step: next === 'recharge' ? 'recharge' : 'plans' }
    gateway.error.value = ''
    notice.value = undefined
  }
  watch(tabs, available => {
    if (!available.includes(tab.value)) switchTab(available[0] ?? 'recharge')
  })

  function browse(next: Tab) {
    if (!tabs.value.includes(next) || busy.value || gateway.order.value || credit.pending.value) return
    switchTab(next)
    const query = { ...route.query }
    query.tab = next
    delete query.group
    void router.replace({ path: route.path, query, hash: route.hash })
  }

  function clearReturn() {
    returnPlanId.value = undefined
    clearSubscriptionReturn(window.sessionStorage)
  }

  function selectPlan(plan: SubscriptionPlan, renewalMode: SubscriptionRenewalMode = 'restart') {
    if (!subscriptionEnabled.value || busy.value || !planAvailable(plan)) return
    clearReturn()
    notice.value = undefined
    gateway.error.value = ''
    const frozen = credit.restore(user.value?.id ?? 0)
    selection.value = { step: 'review', plan: frozen ?? plan, renewalMode }
  }

  function cancelPlan() {
    if (busy.value || credit.pending.value) return
    clearReturn()
    browse('subscription')
  }

  function topUp() {
    const info = checkout.value
    if (!info || info.balance_disabled || busy.value || credit.pending.value || selection.value.step !== 'review') return
    const { plan, renewalMode } = selection.value
    const method = info.methods.squarespace ? 'squarespace' : Object.keys(info.methods).find(key => key !== 'dfy_checkout') ?? ''
    const missing = plan.price - (user.value?.balance ?? 0)
    amount.value = Math.ceil(Math.max(rechargeBounds(info, method).min, missing) * 100) / 100
    choice.value = { ...choice.value, method }
    returnPlanId.value = plan.id
    saveSubscriptionReturn(window.sessionStorage, { userId: user.value?.id ?? 0, planId: plan.id, renewalMode })
    switchTab('recharge')
  }

  function resumePlan() {
    if (busy.value || !subscriptionEnabled.value) return
    const saved = readSubscriptionReturn(window.sessionStorage, user.value?.id ?? 0)
    if (returnPlan.value) {
      selection.value = { step: 'review', plan: returnPlan.value, renewalMode: saved?.renewalMode ?? 'restart' }
    } else {
      clearReturn()
      switchTab('subscription')
      notice.value = { kind: 'error', key: 'paymentRetail.balanceSubscription.changed' }
    }
  }

  function done() {
    const previous = gateway.order.value
    if (!previous) return
    gateway.finish('done')
    if (previous.orderType === 'balance') couponId.value = undefined
    if (credit.pending.value && subscriptionEnabled.value) {
      selection.value = { step: 'review', plan: credit.pending.value.plan, renewalMode: 'restart' }
    } else if (previous.orderType === 'balance' && returnPlan.value) resumePlan()
    else if (selection.value.step === 'review') switchTab('subscription')
  }

  function submit(intent: OrderIntent, refreshQuote?: () => Promise<void>) {
    if (!checkout.value || busy.value || !user.value?.id || gateway.lookupOnly.value) return
    if (intent.paymentType === 'dfy_checkout' && (choice.value.method !== intent.paymentType
      || selection.value.step !== 'recharge' || couponId.value)) return
    if (intent.orderType === 'balance' && intent.paymentType === 'wxpay' && wechatOpenid) {
      intent = { ...intent, openid: wechatOpenid }
    }
    return gateway.submit(intent, checkout.value, session.signal, refreshQuote)
  }

  async function buyWithBalance() {
    const userId = user.value?.id
    if (!userId || busy.value || !subscriptionEnabled.value || selection.value.step !== 'review') return
    const { signal } = session
    notice.value = undefined
    const result = await credit.buy(selection.value.plan, userId, signal)
    if (signal.aborted || !result || result === 'pending') return
    const success = result === 'renewed' || result === 'success'
    if (success || result === 'changed') {
      clearReturn()
      switchTab('subscription')
    }
    if (result === 'changed') {
      const info = await fetchCheckout().catch(() => null)
      if (signal.aborted) return
      if (info) checkout.value = info
    }
    notice.value = {
      kind: success ? 'success' : 'error',
      key: result === 'error' ? 'common.error' : `paymentRetail.balanceSubscription.${result}`,
    }
    if (result === 'storageUnavailable') return
    await auth.refreshUserIfCurrent(userId).catch(() => {})
    if (success && !signal.aborted) await subscriptions.fetchActiveSubscriptionsIfCurrent(userId).catch(() => {})
  }

  async function resumeWechat(info: CheckoutInfoResponse, signal: AbortSignal) {
    const resume = parseWechatResumeRoute(route.query, info.plans, amount.value ?? 0)
    if (!resume) return
    const { paymentType, orderType, orderAmount, openid, wechatResumeToken, planId, renewalMode } = resume
    choice.value = { ...choice.value, method: paymentType }
    if (orderType === 'balance' && orderAmount > 0) amount.value = orderAmount
    const plan = info.plans.find(p => p.id === planId)
    if (plan && subscriptionEnabled.value) selection.value = { step: 'review', plan, renewalMode: renewalMode ?? 'restart' }
    await router.replace({ path: route.path, query: stripWechatResumeQuery(route.query) })
    if (signal.aborted) return
    // Token continuations let the server recover the original amount. An openid
    // alone still requires a fresh retail quote and a new confirmation.
    if (!wechatResumeToken && orderType === 'balance' && isRetailRecharge(info, paymentType)) {
      wechatOpenid = openid ?? ''
      return
    }
    if (!wechatResumeToken && (!openid || orderAmount <= 0)) return
    const authFields = { paymentType, wechatResumeToken, openid, amount: wechatResumeToken ? 0 : orderAmount }
    await submit(orderType === 'subscription'
      ? { ...authFields, orderType, planId, renewalMode: renewalMode ?? 'restart' }
      : { ...authFields, orderType })
  }

  function restoreSelection(info: CheckoutInfoResponse, userId: number) {
    if (!subscriptionEnabled.value) return
    const frozen = isRetailRecharge(info, choice.value.method) && credit.restore(userId)
    if (frozen) {
      selection.value = { step: 'review', plan: frozen, renewalMode: 'restart' }
      return
    }
    const saved = readSubscriptionReturn(window.sessionStorage, userId)
    if (saved) {
      returnPlanId.value = saved.planId
      if (!returnPlan.value) clearReturn()
      else if (!gateway.order.value) return resumePlan()
    }
    if (route.query.tab === 'subscription' && selection.value.step !== 'review') showPlans(info)
  }

  function showPlans(info: CheckoutInfoResponse) {
    const groupId = Number(route.query.group)
    const matching = groupId ? info.plans.filter(plan => plan.group_id === groupId) : []
    selection.value = matching.length === 1 && planAvailable(matching[0])
      ? { step: 'review', plan: matching[0], renewalMode: 'restart' }
      : { step: 'plans', renewals: matching.length > 1 ? matching : undefined }
  }

  // Query-only navigation reuses this view. Never replay checkout restoration on a task switch.
  watch([() => route.query.tab, () => route.query.group], () => {
    if (!checkout.value || loadState.value !== 'ready' || busy.value || gateway.order.value || credit.pending.value) return
    const next = route.query.tab === 'subscription' ? 'subscription' : 'recharge'
    if (!tabs.value.includes(next)) return
    switchTab(next)
    if (next === 'subscription') showPlans(checkout.value)
  })

  async function loadCheckout(restore = true) {
    const { signal } = session
    const userId = user.value?.id
    loadState.value = 'loading'
    const info = await fetchCheckout().catch(() => null)
    if (signal.aborted) return
    if (!info || !userId) {
      loadState.value = 'failed'
      return
    }
    checkout.value = info
    choice.value = defaultChoice(info)
    try {
      if (restore && hasWechatResumeQuery(route.query)) await resumeWechat(info, signal)
      else if (restore) {
        const token = route.query.resume_token
        const saved = gateway.restore(typeof token === 'string' ? token : undefined)
        if (saved) {
          const method = normalizeVisibleMethod(saved.paymentType) || saved.paymentType
          if (info.methods[method]) choice.value.method = method
        }
      }
      if (signal.aborted) return
      if (restore) restoreSelection(info, userId)
    } catch (err) {
      if (!signal.aborted) app.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
    }
    if (signal.aborted) return
    loadState.value = 'ready'
    if (subscriptionEnabled.value) subscriptions.fetchActiveSubscriptionsIfCurrent(userId).catch(() => {})
  }

  watch([() => user.value?.id, () => auth.sessionIdentity], ([id], [oldId]) => {
    session.abort()
    session = new AbortController()
    const { signal } = session
    credit.reset()
    gateway.reset()
    amount.value = null
    couponId.value = undefined
    wechatOpenid = ''
    returnPlanId.value = undefined
    switchTab(tab.value)
    subscriptions.clear()
    if (oldId !== id || checkout.value?.methods.dfy_checkout) checkout.value = undefined
    if (loadState.value !== 'ready') {
      loadState.value = 'failed'
      return
    }
    queueMicrotask(() => {
      if (signal.aborted || !id || !auth.sessionIdentity) return
      if (!checkout.value) void loadCheckout(false)
      else if (subscriptionEnabled.value) subscriptions.fetchActiveSubscriptionsIfCurrent(id).catch(() => {})
    })
  }, { flush: 'sync' })
  onBeforeUnmount(() => session.abort())
  onMounted(() => loadCheckout())

  return {
    checkout, loadState, loadCheckout, user, activeSubscriptions, isSimpleMode, tabs, tab, browsing,
    selection, browse, choice, amount, couponId, returnPlan, selectPlan, cancelPlan, resumePlan, topUp,
    busy, notice, buyWithBalance, pending: credit.pending, submit, gateway, currency, done,
  }
}
