<template>
  <AppLayout>
    <div class="open-page payment-overview">
      <!-- Header with Day Switcher -->
      <div class="flex items-center justify-end">
        <div class="flex items-center gap-2">
          <div class="flex flex-wrap gap-1" role="group" :aria-label="t('payment.admin.days')">
            <button
              v-for="d in DAYS_OPTIONS"
              :key="d"
              type="button"
              class="payment-period px-3 py-1.5 text-sm font-medium transition-colors"
              :aria-pressed="days === d"
              @click="days = d"
            >
              {{ d }}{{ t('payment.admin.daySuffix') }}
            </button>
          </div>
          <button @click="loadDashboard" :disabled="loading" class="btn btn-secondary !w-11 !px-0" :aria-label="t('common.refresh')" :title="t('common.refresh')">
            <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
          </button>
        </div>
      </div>

      <!-- Dashboard Content -->
      <div v-if="loading" role="status" :aria-label="t('common.loading')" class="flex items-center justify-center py-12">
        <LoadingSpinner />
      </div>
      <div v-else-if="loadError" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
        <p class="min-w-0 text-sm [overflow-wrap:anywhere]">{{ loadError }}</p>
        <button class="btn btn-secondary" @click="loadDashboard">{{ t('common.retry') }}</button>
      </div>
      <template v-else-if="stats">
        <OrderStatsCards :stats="stats" />
        <DailyRevenueChart :data="stats.daily_series || []" :loading="loading" />
        <div class="open-main-aside">
          <div class="open-section">
            <AppHeading variant="subsection" as="h2" class="mb-4 text-gray-900 dark:text-white">{{ t('payment.admin.paymentDistribution') }}</AppHeading>
            <div v-if="!stats.payment_methods?.length" class="flex h-32 items-center justify-center text-sm text-gray-500 dark:text-gray-400">{{ t('payment.admin.noData') }}</div>
            <div v-else class="space-y-3">
              <div v-for="method in stats.payment_methods" :key="method.type" class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                  <span :class="['inline-block h-3 w-3 shrink-0 rounded-full', methodColor(method.type)]"></span>
                  <span class="text-sm text-gray-700 dark:text-gray-300">{{ t('payment.methods.' + method.type, method.type) }}</span>
                </div>
                <div class="ml-auto space-y-1 text-right tabular-nums">
                  <span v-for="[currency, amount] in sortedAmounts(method.amount)" :key="currency" class="block text-sm font-medium text-gray-900 dark:text-white">{{ formatMoney(currency, amount) }}</span>
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ method.count.toLocaleString() }} {{ t('payment.admin.orders') }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="open-section">
            <AppHeading variant="subsection" as="h2" class="mb-4 text-gray-900 dark:text-white">{{ t('payment.admin.topUsers') }}</AppHeading>
            <div v-if="!hasTopUsers(stats.top_users)" class="flex h-32 items-center justify-center text-sm text-gray-500 dark:text-gray-400">{{ t('payment.admin.noData') }}</div>
            <div v-else class="space-y-2">
              <div v-for="[currency, users] in sortedTopUsers(stats.top_users)" :key="currency" class="space-y-2">
                <p class="text-xs font-semibold text-gray-500 dark:text-gray-400">{{ currency }}</p>
                <div v-for="(user, idx) in users" :key="user.user_id" class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-gray-200 py-3 dark:border-dark-700">
                  <div class="flex min-w-0 items-start gap-2">
                    <span :class="['flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', rankClass(idx)]">{{ idx + 1 }}</span>
                    <span class="min-w-0 text-sm text-gray-700 [overflow-wrap:anywhere] dark:text-gray-300">{{ user.email }}</span>
                  </div>
                  <span class="text-sm font-medium tabular-nums text-gray-900 dark:text-white">{{ formatMoney(currency, user.amount) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatMoney as displayMoney } from '@/utils/consoleDisplay'

import AppHeading from '@/components/common/AppHeading.vue'
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminPaymentAPI } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { CurrencyAmounts, DashboardStats, TopUserPaymentStats } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import OrderStatsCards from '@/components/admin/payment/OrderStatsCards.vue'
import DailyRevenueChart from '@/components/admin/payment/DailyRevenueChart.vue'

const { t } = useI18n()

const DAYS_OPTIONS = [7, 30, 90] as const
const days = ref<number>(30)
const loading = ref(false)
const stats = ref<DashboardStats | null>(null)
const loadError = ref('')
let requestVersion = 0

function methodColor(type: string): string {
  const c: Record<string, string> = {
    alipay: 'bg-blue-500', wxpay: 'bg-green-500',
    alipay_direct: 'bg-blue-400', wxpay_direct: 'bg-green-400',
    stripe: 'bg-purple-500',
  }
  return c[type] || 'bg-gray-400'
}

function rankClass(idx: number): string {
  if (idx === 0) return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
  if (idx === 1) return 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
  if (idx === 2) return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
  return 'bg-gray-100 text-gray-500 dark:bg-dark-700 dark:text-gray-400'
}

function sortedAmounts(amounts: CurrencyAmounts): [string, number][] {
  return Object.entries(amounts).sort(([left], [right]) => left.localeCompare(right))
}

function sortedTopUsers(usersByCurrency: Record<string, TopUserPaymentStats[]>): [string, TopUserPaymentStats[]][] {
  return Object.entries(usersByCurrency).sort(([left], [right]) => left.localeCompare(right))
}

function hasTopUsers(usersByCurrency: Record<string, TopUserPaymentStats[]>): boolean {
  return Object.values(usersByCurrency).some(users => users.length > 0)
}

function formatMoney(currency: string, amount: number): string { return displayMoney(amount, currency) }

async function loadDashboard() {
  const version = ++requestVersion
  loading.value = true
  loadError.value = ''
  stats.value = null
  try {
    const res = await adminPaymentAPI.getDashboard(days.value)
    if (version === requestVersion) stats.value = res.data
  } catch (err: unknown) {
    if (version === requestVersion) loadError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

watch(days, () => loadDashboard())
onMounted(() => loadDashboard())
onBeforeUnmount(() => { requestVersion++ })
</script>

<style scoped>
.payment-period {
  min-height: 44px;
  border-radius: var(--ritel-radius-control);
  color: var(--ritel-muted);
}
.payment-period:hover { background: var(--theme-hover); }
.payment-period[aria-pressed="true"] {
  color: var(--theme-on-control);
  background: var(--theme-control-fill);
}
@media (max-width: 520px) {
  .payment-overview { gap: 20px; }
  .payment-period { padding-inline: 8px; }
}
</style>
