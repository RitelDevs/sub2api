<template>
  <AppLayout>
    <template #actions>
      <RouterLink v-if="showOrders && !authStore.isSimpleMode" class="btn btn-secondary" to="/billing?tab=redeem" data-testid="billing-tab-redeem">{{ t('billing.redeemAction') }}</RouterLink>
    </template>
    <div class="open-page" data-testid="billing-page">
      <p v-if="authStore.isSimpleMode" class="card card-body" role="status">{{ t('billing.simpleMode') }}</p>
      <template v-else>
        <CheckoutBalance :balance="user?.balance">
          <template #badge>
            <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.customerBilling" :user-id="user?.id" />
          </template>
          <template #metrics>
            <dl class="metrics">
              <div>
                <dt>{{ t('billing.todayCost') }}</dt>
                <dd><RouterLink to="/usage" data-testid="billing-today">{{ Number.isFinite(stats?.today_actual_cost) ? formatMoney(stats?.today_actual_cost, 'USD', 4) : '—' }}</RouterLink></dd>
              </div>
              <template v-if="user?.frozen_balance">
                <div><dt>{{ t('billing.frozen') }}</dt><dd data-testid="billing-frozen">{{ formatMoney(user.frozen_balance) }}</dd></div>
                <div><dt>{{ t('billing.total') }}</dt><dd data-testid="billing-total">{{ Number.isFinite(user.balance) ? formatMoney(user.balance + user.frozen_balance) : '—' }}</dd></div>
              </template>
            </dl>
          </template>
          <BillingActions />
        </CheckoutBalance>
        <div v-if="summaryError" class="billing-alert">
          <p role="alert">{{ t(summaryError) }}</p><button type="button" class="btn btn-md btn-secondary" :disabled="summaryLoading" @click="refreshSummary(true)">{{ t('common.tryAgain') }}</button>
        </div>
        <div v-if="balanceError" class="billing-alert">
          <p role="alert">{{ t(hasBalance ? 'billing.balanceError' : 'billing.balanceMissing') }}</p><button type="button" class="btn btn-md btn-secondary" :disabled="refreshing" @click="refreshBalance(true)">{{ t('common.retry') }}</button>
        </div>
        <UserOrdersView v-if="showOrders" :key="`orders-${user?.id}`" embedded />
        <RedeemView v-else :key="`redeem-${user?.id}`" embedded />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useCustomerSummary } from '@/composables/useCustomerSummary'
import { useProfileBalance } from '@/composables/useProfileBalance'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import BillingActions from '@/features/checkout/BillingActions.vue'
import CheckoutBalance from '@/features/checkout/CheckoutBalance.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { formatMoney } from '@/utils/consoleDisplay'
import RedeemView from './RedeemView.vue'

// Only legacy order bookmarks need the order table and its dialogs.
const UserOrdersView = defineAsyncComponent(() => import('./UserOrdersView.vue'))
const { t } = useI18n()
const route = useRoute()
const authStore = useAuthStore()
const appStore = useAppStore()
const user = computed(() => authStore.user)
const showOrders = computed(() => route.query.tab === 'orders' && appStore.cachedPublicSettings?.payment_enabled === true)
const { stats, loading: summaryLoading, error: summaryError, refresh: refreshSummary } = useCustomerSummary()
const { refreshing, failed: balanceError, hasBalance, refresh: refreshProfile } = useProfileBalance()
async function refreshBalance(force = false) {
  if (refreshing.value || !user.value || authStore.isSimpleMode) return
  await refreshProfile(force)
  await refreshSummary(force)
}
onMounted(() => refreshBalance())
</script>

<style scoped>
.metrics { display: flex; flex-wrap: wrap; gap: 12px 28px; }
.metrics dd { font-weight: 700; font-variant-numeric: tabular-nums; }
.metrics dd a { text-decoration: underline; text-underline-offset: 4px; }
.billing-alert { display: flex; min-height: 60px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 14px 10px 24px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
@media (max-width: 639px) {
  .metrics { margin-inline-start: auto; gap: 8px 16px; font-size: .875rem; }
  .metrics:has(div + div) { flex-basis: 100%; justify-content: space-between; }
}
</style>
