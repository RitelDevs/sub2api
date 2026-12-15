<template>
  <div class="open-section">
    <AppHeading as="h2" variant="subsection" class="mb-4 text-gray-900 dark:text-white">
      {{ t('payment.admin.dailyRevenue') }}
    </AppHeading>
    <div class="h-64">
      <div v-if="loading" class="flex h-full items-center justify-center">
        <LoadingSpinner size="md" />
      </div>
      <Line v-else-if="chartData" :aria-label="t('payment.admin.dailyRevenue')" :data="chartData" :options="chartOptions" />
      <div
        v-else
        class="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400"
      >
        {{ t('payment.admin.noData') }}
      </div>
    </div>
    <details v-if="!loading && chartData" class="mt-3">
      <summary class="cursor-pointer py-3 text-sm font-medium">{{ t('payment.admin.dailyBreakdown') }}</summary>
      <div class="max-h-80 overflow-auto overscroll-contain" role="region" tabindex="0" :aria-label="t('payment.admin.dailyBreakdown')">
        <table class="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
          <thead class="sticky top-0 z-10 bg-[var(--ritel-bg)]">
            <tr>
              <th scope="col" class="sticky left-0 bg-[var(--ritel-bg)] py-2 pr-1 text-left">{{ t('payment.admin.revenueDate') }}</th>
              <th v-for="currency in currencies" :key="currency" scope="col" class="py-2 pl-2 sm:pl-4">{{ currency }}</th>
              <th scope="col" class="whitespace-normal py-2 pl-2 sm:pl-4">{{ t('payment.admin.orderCount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="day in data" :key="day.date" class="border-t border-gray-200 dark:border-dark-700">
              <th scope="row" class="sticky left-0 bg-[var(--ritel-bg)] py-2 pr-1 text-left font-normal">{{ day.date }}</th>
              <td v-for="currency in currencies" :key="currency" class="py-2 pl-2 sm:pl-4">{{ formatAmount(day.amount[currency] ?? 0) }}</td>
              <td class="py-2 pl-2 sm:pl-4">{{ day.count.toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useChartTheme } from '@/utils/chartTheme'
import { formatAmount } from '@/utils/consoleDisplay'
import { useI18n } from 'vue-i18n'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line } from 'vue-chartjs'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { DailyPaymentStats } from '@/types/payment'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)

const { t } = useI18n()
const chartTheme = useChartTheme()

const props = defineProps<{
  data: DailyPaymentStats[]
  loading?: boolean
}>()

const colors = [
  ['rgb(59, 130, 246)', 'rgba(59, 130, 246, 0.1)'],
  ['rgb(168, 85, 247)', 'rgba(168, 85, 247, 0.1)'],
  ['rgb(245, 158, 11)', 'rgba(245, 158, 11, 0.1)'],
  ['rgb(239, 68, 68)', 'rgba(239, 68, 68, 0.1)'],
]

const currencies = computed(() => [...new Set(props.data.flatMap(day => Object.keys(day.amount)))].sort())
const chartData = computed(() => {
  if (!props.data || props.data.length === 0) return null
  return {
    labels: props.data.map(d => d.date),
    datasets: [
      ...currencies.value.map((currency, index) => {
        const [borderColor, backgroundColor] = colors[index % colors.length]
        return {
          label: `${currency} ${t('payment.admin.revenue')}`,
          data: props.data.map(day => day.amount[currency] || 0),
          borderColor,
          backgroundColor,
          fill: true,
          tension: 0.3,
          pointRadius: props.data.length > 30 ? 0 : 2,
          pointHoverRadius: 5,
        }
      }),
      {
        label: t('payment.admin.orderCount'),
        data: props.data.map(d => d.count),
        borderColor: 'rgb(16, 185, 129)',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        fill: false,
        tension: 0.3,
        pointRadius: props.data.length > 30 ? 0 : 2,
        borderDash: [5, 3],
        pointHoverRadius: 5,
        yAxisID: 'y1',
      }
    ]
  }
})

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index' as const, intersect: false },
  scales: {
    x: {
      border: { color: chartTheme.value.grid },
      grid: { color: chartTheme.value.grid },
      ticks: { color: chartTheme.value.text, maxRotation: 0, maxTicksLimit: 7 }
    },
    y: {
      border: { color: chartTheme.value.grid },
      type: 'linear' as const,
      display: true,
      position: 'left' as const,
      title: { display: true, text: t('payment.admin.revenue'), color: chartTheme.value.text },
      ticks: { color: chartTheme.value.text },
      grid: { color: chartTheme.value.grid },
    },
    y1: {
      border: { color: chartTheme.value.grid },
      type: 'linear' as const,
      display: true,
      position: 'right' as const,
      title: { display: true, text: t('payment.admin.orderCount'), color: chartTheme.value.text },
      ticks: { color: chartTheme.value.text },
      grid: { drawOnChartArea: false, color: chartTheme.value.grid },
    }
  },
  plugins: {
    legend: { position: 'top' as const, labels: { color: chartTheme.value.text, boxWidth: 16, boxHeight: 8 } },
    tooltip: { ...chartTheme.value.tooltip },
  }
}))
</script>
