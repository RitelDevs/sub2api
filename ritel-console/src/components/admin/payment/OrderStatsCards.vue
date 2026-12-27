<template>
  <div class="order-metrics grid gap-3 md:grid-cols-3">
    <MetricTile v-for="tile in tiles" :key="tile.key" :label="tile.label" :value="tile.value" :hint="tile.hint" :icon="tile.icon" :tone="tile.tone" :shape="tile.shape" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricTile from '@/components/brand/MetricTile.vue'
import type { CurrencyAmounts, DashboardStats } from '@/types/payment'
import { formatMoney } from '@/utils/consoleDisplay'

const props = defineProps<{ stats: DashboardStats }>()
const { t } = useI18n()

/** 主币种放大，其余币种写进小字，不换算也不相加。 */
function split(amounts: CurrencyAmounts, count?: number) {
  const parts = Object.entries(amounts).sort(([, left], [, right]) => right - left).map(([currency, amount]) => formatMoney(amount, currency))
  const rest = parts.slice(1)
  if (count !== undefined) rest.push(`${count.toLocaleString()} ${t('payment.admin.orders')}`)
  return { value: parts[0] ?? '0', hint: rest.join(' · ') || undefined }
}

const tiles = computed(() => [
  { key: 'total', label: t('payment.admin.totalRevenue'), icon: 'dollar' as const, tone: 'primary' as const, shape: 'cookie9' as const, ...split(props.stats.total_amount, props.stats.total_count) },
  { key: 'today', label: t('payment.admin.todayRevenue'), icon: 'calendar' as const, tone: 'neutral' as const, shape: 'cookie4' as const, ...split(props.stats.today_amount, props.stats.today_count) },
  { key: 'average', label: t('payment.admin.avgAmount'), icon: 'chart' as const, tone: 'neutral' as const, shape: 'cookie9' as const, ...split(props.stats.avg_amount) },
])
</script>
