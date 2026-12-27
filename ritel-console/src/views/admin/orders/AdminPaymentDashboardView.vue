<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="loadDashboard" />
    </template>

    <SegmentedControl class="mb-4" v-model="days" :options="DAYS_OPTIONS.map(value => ({ value, label: value + t('payment.admin.daySuffix') }))" :label="t('payment.admin.days')" />
    <div v-if="loading" role="status" :aria-label="t('common.loading')" class="flex items-center justify-center py-12"><LoadingSpinner /></div>
    <div v-else-if="loadError" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-surface px-6 py-5">
      <p class="min-w-0 [overflow-wrap:anywhere]">{{ loadError }}</p>
      <button type="button" class="btn btn-secondary" @click="loadDashboard">{{ t('common.retry') }}</button>
    </div>
    <div v-else-if="stats" class="space-y-3">
      <OrderStatsCards :stats="stats" />
      <DailyRevenueChart :data="stats.daily_series || []" />

      <div class="grid items-start gap-3 lg:grid-cols-2">
        <section class="rounded-[36px] bg-surface p-5 sm:p-7">
          <AppHeading variant="section" as="h2" class="mb-4">{{ t('payment.admin.paymentDistribution') }}</AppHeading>
          <EmptyState v-if="!stats.payment_methods?.length" icon="creditCard" :title="t('payment.admin.noData')" />
          <ul v-else class="space-y-5">
            <li v-for="method in stats.payment_methods" :key="method.type">
              <div class="mb-2 flex items-start justify-between gap-4">
                <span class="min-w-0 [overflow-wrap:anywhere]"><strong class="block">{{ t('payment.methods.' + method.type, method.type) }}</strong><span class="text-sm text-ink-muted">{{ method.count.toLocaleString() }} {{ t('payment.admin.orders') }}</span></span>
                <span class="shrink-0 text-right font-semibold tabular-nums"><span v-for="[currency, amount] in sortedAmounts(method.amount)" :key="currency" class="block">{{ formatMoney(currency, amount) }}</span></span>
              </div>
              <QuotaBar :value="methodShare(method.count)" :label="t('payment.methods.' + method.type, method.type)" />
            </li>
          </ul>
        </section>

        <section class="rounded-[36px] bg-surface p-5 sm:p-7">
          <AppHeading variant="section" as="h2" class="mb-4">{{ t('payment.admin.topUsers') }}</AppHeading>
          <EmptyState v-if="!hasTopUsers(stats.top_users)" icon="users" :title="t('payment.admin.noData')" />
          <div v-for="[currency, users] in sortedTopUsers(stats.top_users)" v-else :key="currency" class="mb-4 last:mb-0">
            <p class="mb-2 text-sm font-semibold text-ink-muted">{{ currency }}</p>
            <ol class="space-y-3">
              <li v-for="user in users" :key="user.user_id" class="flex items-center justify-between gap-4">
                <PersonCell :email="user.email" :to="{ path: '/admin/orders', query: { user_id: user.user_id } }" />
                <strong class="shrink-0 tabular-nums">{{ formatMoney(currency, user.amount) }}</strong>
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatMoney as displayMoney } from '@/utils/consoleDisplay'

import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminPaymentAPI } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { CurrencyAmounts, DashboardStats, TopUserPaymentStats } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import OrderStatsCards from '@/components/admin/payment/OrderStatsCards.vue'
import DailyRevenueChart from '@/components/admin/payment/DailyRevenueChart.vue'

const { t } = useI18n()

const DAYS_OPTIONS = [7, 30, 90] as const
const days = ref<number>(30)
const loading = ref(false)
const stats = ref<DashboardStats | null>(null)
const loadError = ref('')
let requestVersion = 0

function methodShare(count: number): number {
  const total = stats.value?.payment_methods.reduce((sum, method) => sum + method.count, 0) || 0
  return total ? (count / total) * 100 : 0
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
