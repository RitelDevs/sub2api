<template>
  <AppLayout>
    <div class="open-page" data-testid="billing-page">
      <p v-if="authStore.isSimpleMode" class="card card-body" role="status">{{ t('billing.simpleMode') }}</p>
      <template v-else>
        <section class="wallet" :aria-label="t('billing.management')">
          <span class="wallet-shape" aria-hidden="true" />
          <div class="min-w-0">
            <p class="font-semibold">{{ t('billing.balance') }}</p>
            <p class="wallet-amount ritel-number-display" data-testid="billing-balance">{{ balance }}</p>
          </div>
          <dl>
            <div><dt>{{ t('billing.todayCost') }}</dt><dd><RouterLink to="/usage" data-testid="billing-today">{{ formatMoney(stats?.today_actual_cost, 4) }}</RouterLink></dd></div>
            <template v-if="authStore.user?.frozen_balance">
              <div><dt>{{ t('billing.frozen') }}</dt><dd data-testid="billing-frozen">{{ frozenBalance }}</dd></div>
              <div><dt>{{ t('billing.total') }}</dt><dd data-testid="billing-total">{{ totalBalance }}</dd></div>
            </template>
          </dl>
          <nav :aria-label="t('billing.actions')">
            <RouterLink v-if="canRecharge" class="btn btn-primary btn-lg" to="/purchase?tab=recharge" data-testid="billing-recharge">{{ t('billing.recharge') }}</RouterLink>
            <RouterLink class="btn btn-lg wallet-second" to="/billing?tab=redeem" data-testid="billing-redeem">{{ t('billing.redeemAction') }}</RouterLink>
            <template v-if="subscriptionsEnabled">
              <RouterLink v-if="paymentEnabled" class="btn btn-lg wallet-second" to="/purchase?tab=subscription" data-testid="billing-buy-subscription">{{ t('billing.buySubscription') }}</RouterLink>
              <RouterLink class="btn btn-lg wallet-second" to="/subscriptions" data-testid="billing-subscriptions">{{ t('billing.subscriptions') }}</RouterLink>
            </template>
          </nav>
        </section>
        <div v-if="summaryError" class="billing-alert">
          <p role="alert">{{ t(summaryError) }}</p><button type="button" class="btn btn-sm btn-secondary" :disabled="summaryLoading" @click="refreshSummary(true)">{{ t('common.tryAgain') }}</button>
        </div>
        <div v-if="balanceError" class="billing-alert">
          <p role="alert">{{ t(hasBalance ? 'billing.balanceError' : 'billing.balanceMissing') }}</p><button type="button" class="btn btn-sm btn-secondary" :disabled="refreshing" @click="refreshBalance(true)">{{ t('common.retry') }}</button>
        </div>
        <div class="flex items-center gap-3">
          <nav v-if="tabs.length > 1" class="button-group self-start billing-tabs" :aria-label="t('billing.records')">
            <RouterLink v-for="tab in tabs" :key="tab.key" :to="{ path: '/billing', query: { tab: tab.key } }" :aria-current="activeTab === tab.key ? 'page' : undefined" :data-testid="`billing-tab-${tab.key}`">{{ tab.label }}</RouterLink>
          </nav>
          <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.customerBilling" :user-id="authStore.user?.id" />
        </div>
        <UserOrdersView v-if="activeTab === 'orders' && paymentEnabled" :key="`orders-${authStore.user?.id}`" embedded />
        <RedeemView v-else :key="`redeem-${authStore.user?.id}`" embedded />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useCustomerSummary } from '@/composables/useCustomerSummary'
import { useProfileBalance } from '@/composables/useProfileBalance'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'

const UserOrdersView = defineAsyncComponent(() => import('./UserOrdersView.vue'))
const RedeemView = defineAsyncComponent(() => import('./RedeemView.vue'))
const { t } = useI18n()
const route = useRoute()
const authStore = useAuthStore()
const appStore = useAppStore()
const { stats, loading: summaryLoading, error: summaryError, refresh: refreshSummary } = useCustomerSummary()
const paymentEnabled = computed(() => appStore.cachedPublicSettings?.payment_enabled === true)
const subscriptionsEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const canRecharge = computed(() => paymentEnabled.value && appStore.cachedPublicSettings?.payment_balance_disabled !== true)
function formatMoney(value: number | undefined, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const fixed = value.toFixed(digits)
  return `$${fixed.replace(/\B(?=(\d{3})+\.)/g, ',')}`
}
const balance = computed(() => formatMoney(authStore.user?.balance))
const frozenBalance = computed(() => formatMoney(authStore.user ? authStore.user.frozen_balance ?? 0 : undefined))
const totalBalance = computed(() => formatMoney(authStore.user ? authStore.user.balance + (authStore.user.frozen_balance ?? 0) : undefined))
const tabs = computed(() => [
  ...(paymentEnabled.value ? [{ key: 'orders', label: t('billing.orders') }] : []),
  { key: 'redeem', label: t('billing.redeem') },
])
const activeTab = computed(() => route.query.tab === 'redeem' || !paymentEnabled.value ? 'redeem' : 'orders')
const { refreshing, failed: balanceError, hasBalance, refresh: refreshProfile } = useProfileBalance()
async function refreshBalance(force = false) {
  if (refreshing.value || !authStore.user || authStore.isSimpleMode) return
  await refreshProfile(force)
  await refreshSummary(force)
}
onMounted(() => refreshBalance())
</script>

<style scoped>
.wallet { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 24px 40px; overflow: hidden; padding: 30px 32px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); isolation: isolate; }
.wallet-shape { position: absolute; z-index: -1; top: -90px; right: -60px; width: 320px; height: 320px; background: var(--ritel-primary-mid); clip-path: var(--ritel-shape-cookie12); opacity: .55; animation: ritel-turn 60s linear infinite; }
.wallet-amount { font-size: clamp(3rem, 6.5vw, 5.5rem); line-height: 1.1; letter-spacing: -.03em; overflow-wrap: anywhere; }
.wallet dl { display: grid; gap: 6px; }
.wallet dl div { display: flex; justify-content: space-between; gap: 28px; }
.wallet dd { font-weight: 700; font-variant-numeric: tabular-nums; }
.wallet dd a:hover { text-decoration: underline; }
.wallet nav { display: flex; grid-column: 1 / -1; flex-wrap: wrap; gap: 6px; }
.wallet-second { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.billing-alert { display: flex; min-height: 60px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 14px 10px 24px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
@media (max-width: 767px) {
  .billing-tabs { width: 100%; }
  .billing-tabs > a { min-width: 0; padding: 8px 12px; white-space: normal; text-align: center; overflow-wrap: anywhere; }
  .wallet { grid-template-columns: minmax(0, 1fr); padding: 24px 22px; border-radius: 32px; }
  .wallet nav { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wallet nav .btn { min-height: 52px; padding-inline: 10px; font-size: 1rem; }
}
@media (prefers-reduced-motion: reduce) { .wallet-shape { animation: none; } }
</style>
