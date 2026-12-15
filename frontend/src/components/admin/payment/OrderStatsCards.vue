<template>
  <div class="open-metric-strip order-metrics">
    <!-- Today Revenue -->
    <div class="min-w-0 py-5">
      <div class="flex items-center gap-3">
        <div class="shrink-0">
          <Icon name="dollar" size="md" class="text-primary-600 dark:text-primary-300" :stroke-width="2" />
        </div>
        <div>
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ t('payment.admin.todayRevenue') }}</p>
          <p v-for="[currency, amount] in sortedAmounts(stats.today_amount)" :key="currency" class="text-xl font-bold text-gray-900 dark:text-white">
            {{ formatMoney(currency, amount) }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ stats.today_count.toLocaleString() }} {{ t('payment.admin.orders') }}
          </p>
        </div>
      </div>
    </div>

    <!-- Total Revenue -->
    <div class="min-w-0 py-5">
      <div class="flex items-center gap-3">
        <div class="shrink-0">
          <Icon name="creditCard" size="md" class="text-primary-600 dark:text-primary-300" :stroke-width="2" />
        </div>
        <div>
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ t('payment.admin.totalRevenue') }}</p>
          <p v-for="[currency, amount] in sortedAmounts(stats.total_amount)" :key="currency" class="text-xl font-bold text-gray-900 dark:text-white">
            {{ formatMoney(currency, amount) }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ stats.total_count.toLocaleString() }} {{ t('payment.admin.orders') }}
          </p>
        </div>
      </div>
    </div>

    <!-- Today Orders -->
    <div class="min-w-0 py-5">
      <div class="flex items-center gap-3">
        <div class="shrink-0">
          <Icon name="chart" size="md" class="text-primary-600 dark:text-primary-300" :stroke-width="2" />
        </div>
        <div>
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ t('payment.admin.todayOrders') }}</p>
          <p class="text-xl font-bold text-gray-900 dark:text-white">{{ stats.today_count.toLocaleString() }}</p>
        </div>
      </div>
    </div>

    <!-- Average Amount -->
    <div class="min-w-0 py-5">
      <div class="flex items-center gap-3">
        <div class="shrink-0">
          <Icon name="chart" size="md" class="text-primary-600 dark:text-primary-300" :stroke-width="2" />
        </div>
        <div>
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ t('payment.admin.avgAmount') }}</p>
          <p v-for="[currency, amount] in sortedAmounts(stats.avg_amount)" :key="currency" class="text-xl font-bold text-gray-900 dark:text-white">
            {{ formatMoney(currency, amount) }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatMoney as displayMoney } from '@/utils/consoleDisplay'

import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { CurrencyAmounts, DashboardStats } from '@/types/payment'

const { t } = useI18n()

defineProps<{
  stats: DashboardStats
}>()

function sortedAmounts(amounts: CurrencyAmounts): [string, number][] {
  return Object.entries(amounts).sort(([left], [right]) => left.localeCompare(right))
}

function formatMoney(currency: string, amount: number): string { return displayMoney(amount, currency) }
</script>

<style scoped>
.order-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
  align-items: start;
  font-variant-numeric: tabular-nums;
}
.order-metrics > div { padding: 0; }
.order-metrics > div > .flex { align-items: start; }
.order-metrics .flex > div:last-child { min-width: 0; overflow-wrap: anywhere; }
.order-metrics p + p { margin-top: 4px; }
.order-metrics .text-xl { font-size: clamp(18px, 1.6vw, 26px); font-weight: 550; }
@media (max-width: 1030px) {
  .order-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .order-metrics { grid-template-columns: minmax(0, 1fr); gap: 14px; padding-block: 16px; }
  .order-metrics > div + div { border-top: 1px solid var(--ritel-border); padding-top: 14px; }
  .order-metrics .flex > div:first-child { display: none; }
  .order-metrics .flex > div:last-child {
    display: grid;
    width: 100%;
    grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
    align-items: baseline;
    gap: 3px 8px;
  }
  .order-metrics p + p { margin: 0; }
  .order-metrics p.text-xl { grid-column: 2; text-align: end; line-height: 1.35; }
  .order-metrics p.text-xs:last-child { grid-column: 1; grid-row: 2; }
}
</style>
