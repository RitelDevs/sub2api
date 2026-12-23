<template>
  <section class="rounded-[36px] bg-surface p-5 sm:p-7">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <AppHeading as="h2" variant="section">{{ t('payment.admin.dailyRevenue') }}</AppHeading>
      <SegmentedControl v-if="currencies.length > 1" v-model="currency" :options="currencies.map(value => ({ value, label: value }))" :label="t('payment.admin.revenue')" />
    </div>

    <template v-if="points.length">
      <p class="mt-4" aria-live="polite">
        <strong class="ritel-number-display block text-3xl">{{ format(current.value) }}</strong>
        <span class="text-ink-muted">{{ current.label }} · {{ current.count.toLocaleString() }} {{ t('payment.admin.orders') }}</span>
      </p>
      <div class="revenue-bars"><DayBars ref="bars" v-model="selected" :points="points" :label="t('payment.admin.dailyRevenue')" :format="format" :height="220" /></div>
      <details class="mt-2">
        <summary class="py-3 font-semibold">{{ t('payment.admin.dailyBreakdown') }}</summary>
        <div class="max-h-80 overflow-auto overscroll-contain" role="region" tabindex="0" :aria-label="t('payment.admin.dailyBreakdown')">
          <table class="daily-ledger w-full whitespace-nowrap text-right text-sm tabular-nums">
            <thead class="sticky top-0 z-10 bg-surface">
              <tr>
                <th scope="col" class="sticky left-0 bg-surface py-2 pr-1 text-left">{{ t('payment.admin.revenueDate') }}</th>
                <th v-for="code in currencies" :key="code" scope="col" class="py-2 pl-2 sm:pl-4">{{ code }}</th>
                <th scope="col" class="py-2 pl-2 sm:pl-4">{{ t('payment.admin.orderCount') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="day in data" :key="day.date">
                <th scope="row" class="sticky left-0 bg-surface py-2 pr-1 text-left font-normal">{{ day.date }}</th>
                <td v-for="code in currencies" :key="code" :data-label="code" class="py-2 pl-2 sm:pl-4">{{ formatAmount(day.amount[code] ?? 0) }}</td>
                <td :data-label="t('payment.admin.orderCount')" class="py-2 pl-2 sm:pl-4">{{ day.count.toLocaleString() }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </template>
    <EmptyState v-else icon="chart" :title="t('payment.admin.noData')" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import DayBars from '@/components/brand/DayBars.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { formatAmount, formatMoney } from '@/utils/consoleDisplay'
import type { DailyPaymentStats } from '@/types/payment'

const props = defineProps<{ data: DailyPaymentStats[] }>()
const { t } = useI18n()

const currencies = computed(() => [...new Set(props.data.flatMap(day => Object.keys(day.amount)))].sort())
const totals = computed(() => Object.fromEntries(currencies.value.map(code => [code, props.data.reduce((sum, day) => sum + (day.amount[code] ?? 0), 0)])))
const currency = ref('')
const selected = ref(0)
const bars = ref<{ shown: number } | null>(null)
// 换时间段后默认看收入最多的币种和最近一天。
watch(() => props.data, data => {
  if (!currencies.value.includes(currency.value)) currency.value = [...currencies.value].sort((left, right) => totals.value[right] - totals.value[left])[0] ?? ''
  selected.value = Math.max(0, data.length - 1)
}, { immediate: true })

const points = computed(() => props.data.map(day => ({ key: day.date, label: day.date, tick: day.date.slice(5).replace('-', '/'), value: day.amount[currency.value] ?? 0, count: day.count })))
const current = computed(() => points.value[bars.value?.shown ?? selected.value] ?? points.value[points.value.length - 1])
const format = (value: number) => (currency.value ? formatMoney(value, currency.value) : formatAmount(value))
</script>

<style scoped>
.revenue-bars { overflow-x: auto; scrollbar-width: thin; padding: 4px 14px; margin-inline: -14px; }
.revenue-bars :deep(.day-bars) { min-width: calc(10px * var(--bars)); }
@media (max-width: 540px) {
  .daily-ledger, .daily-ledger tbody { display: block; }
  .daily-ledger thead { @apply sr-only; }
  .daily-ledger tr { display: grid; gap: 4px; margin-bottom: 4px; border-radius: 18px; background: var(--ritel-surface-2); padding: 14px 16px; }
  .daily-ledger th[scope='row'] { position: static; background: none; font-weight: 600; padding: 0 0 4px; }
  .daily-ledger td { display: flex; justify-content: space-between; gap: 8px; padding: 0; white-space: normal; overflow-wrap: anywhere; }
  .daily-ledger td::before { content: attr(data-label); text-align: left; color: var(--ritel-muted); }
}
</style>
