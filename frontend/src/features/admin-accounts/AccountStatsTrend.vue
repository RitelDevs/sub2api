<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import {
  CategoryScale, Chart, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip,
  type ChartData, type ChartDataset, type ChartOptions
} from 'chart.js'
import { Line } from 'vue-chartjs'
import AppHeading from '@/components/common/AppHeading.vue'
import { formatCost } from '@/components/charts/distribution'
import { useThemeChartColors } from '@/composables/useThemeChartColors'
import { useChartTheme } from '@/utils/chartTheme'
import type { AccountUsageHistory } from '@/types'
import { formatStatsCount } from './accountStatsFormat'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)

const props = defineProps<{
  history: AccountUsageHistory[]
  showUpstreamErrors: boolean
}>()
const { t } = useI18n()
const palette = useThemeChartColors()
const theme = useChartTheme()
const compact = useMediaQuery('(max-width: 640px)')
const title = computed(() => t('admin.accounts.stats.usageTrend'))
const costLabel = computed(() => `${t('usage.accountBilled')} (USD)`)
const countLabel = computed(() => t('admin.accounts.stats.requests'))
const colors = computed(() => {
  const [account, errors, requests, user] = palette.value.series
  return { account, errors, requests, user }
})

const data = computed<ChartData<'line', number[], string> | null>(() => {
  const { history } = props
  if (!history?.length) return null
  const { account, errors, requests, user } = colors.value
  const datasets: ChartDataset<'line', number[]>[] = [
    {
      label: costLabel.value, yAxisID: 'y', data: history.map(day => day.actual_cost),
      borderColor: account, pointBackgroundColor: account, backgroundColor: `${account}1a`, fill: true
    },
    {
      label: `${t('usage.userBilled')} (USD)`, yAxisID: 'y', data: history.map(day => day.user_cost),
      borderColor: user, backgroundColor: user, borderDash: [5, 5], pointStyle: 'rectRot'
    },
    {
      label: countLabel.value, yAxisID: 'y1', data: history.map(day => day.requests),
      borderColor: requests, backgroundColor: requests, pointStyle: 'rect'
    }
  ]
  if (props.showUpstreamErrors) {
    datasets.push({
      label: t('admin.accounts.stats.upstreamErrors'), yAxisID: 'y1',
      data: history.map(day => day.upstream_errors ?? 0),
      borderColor: errors, backgroundColor: errors, borderDash: [2, 3], pointStyle: 'triangle'
    })
  }
  return { labels: history.map(day => day.label), datasets }
})

const options = computed<ChartOptions<'line'>>(() => {
  const { text, grid, tooltip } = theme.value
  const { account, requests } = colors.value
  const font = { size: 13 }
  const border = { color: grid }
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    elements: {
      line: { tension: 0.3, borderWidth: 2, fill: false },
      point: { radius: 2, hitRadius: 8, hoverRadius: 4 }
    },
    interaction: { intersect: false, mode: 'index' },
    plugins: {
      legend: {
        position: 'top',
        labels: { color: text, font, usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 14 }
      },
      tooltip: {
        ...tooltip,
        callbacks: {
          label: ({ dataset, raw }) => {
            const value = dataset.yAxisID === 'y' ? formatCost(Number(raw)) : formatStatsCount(Number(raw))
            return `${dataset.label}: ${value}`
          }
        }
      }
    },
    scales: {
      x: {
        border, grid: { color: grid },
        ticks: { color: text, font, maxTicksLimit: compact.value ? 4 : 10, maxRotation: 0 }
      },
      y: {
        type: 'linear', position: 'left', border, grid: { color: grid },
        ticks: { color: account, font, callback: value => formatCost(Number(value)) },
        title: { display: !compact.value, text: costLabel.value, color: account, font }
      },
      y1: {
        type: 'linear', position: 'right', border, grid: { drawOnChartArea: false },
        ticks: { color: requests, font, callback: value => formatStatsCount(Number(value)) },
        title: { display: !compact.value, text: countLabel.value, color: requests, font }
      }
    }
  }
})
</script>

<template>
  <section class="open-section">
    <AppHeading as="h3" variant="subsection" class="mb-3">{{ title }}</AppHeading>
    <div v-if="data" class="h-72 min-w-0">
      <Line :aria-label="title" :data="data" :options="options" />
    </div>
    <p v-else class="py-12 text-center text-sm text-ink-muted">{{ t('admin.dashboard.noDataAvailable') }}</p>
  </section>
</template>
