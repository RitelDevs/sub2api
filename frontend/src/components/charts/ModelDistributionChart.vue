<template>
  <DistributionTable
    v-if="view === 'models'" key="models"
    :title="t('admin.dashboard.modelDistribution')" :name-label="t('admin.dashboard.model')"
    :items="rows" item-key="model" :name-of="row => row.model"
    :metric="metric" :metric-toggle="showMetricToggle" :loading="loading" :limit="collapsedRows" toggle-testid="model-list-toggle" :show-account-cost="showAccountCost"
    :can-open="() => canBreakDown" :expanded-key="expandedKey" :breakdown-items="breakdownItems" :breakdown-loading="breakdownLoading"
    @update:metric="emit('update:metric', $event)" @open="toggleBreakdown($event.model)"
  >
    <template #mark="{ item }"><BrandShape v-bind="markFor(item.model)" :size="28"><ModelIcon :model="item.model" size="14px" /></BrandShape></template>
    <template v-if="showSourceToggle || enableRankingView" #controls>
      <SegmentedControl v-if="showSourceToggle" :model-value="source" :options="sources" :label="t('admin.dashboard.model')" @update:model-value="emit('update:source', $event)" />
      <SegmentedControl v-if="enableRankingView" v-model="view" :options="views" :label="t('admin.dashboard.modelDistribution')" />
    </template>
  </DistributionTable>
  <DistributionTable
    v-else key="ranking"
    :title="t('admin.dashboard.spendingRankingTitle')" :name-label="t('admin.dashboard.spendingRankingUser')"
    :items="ranking" item-key="user_id" :name-of="rankingName" metric="actual_cost"
    :loading="rankingLoading" :error="rankingError" :limit="collapsedRows" toggle-testid="ranking-list-toggle" :show-standard-cost="false"
    selectable :can-open="row => !!row.source" @open="$event.source && emit('ranking-click', $event.source)"
  >
    <template #controls><SegmentedControl v-model="view" :options="views" :label="t('admin.dashboard.modelDistribution')" /></template>
  </DistributionTable>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import { markFor } from '@/brand/shapes'
import type { ModelStat, UserSpendingRankingItem } from '@/types'
import DistributionTable from './DistributionTable.vue'
import { byMetric, finite, type DistributionMetric } from './distribution'
import { useUserBreakdown } from './useUserBreakdown'

type ModelSource = 'requested' | 'upstream' | 'mapping'
const props = withDefaults(defineProps<{
  modelStats: ModelStat[]
  upstreamModelStats?: ModelStat[]
  mappingModelStats?: ModelStat[]
  source?: ModelSource
  enableRankingView?: boolean
  rankingItems?: UserSpendingRankingItem[]
  rankingTotalActualCost?: number
  rankingTotalRequests?: number
  rankingTotalTokens?: number
  loading?: boolean
  metric?: DistributionMetric
  showSourceToggle?: boolean
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  collapsedRows?: number
  rankingLoading?: boolean
  rankingError?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), { source: 'requested', metric: 'tokens', enableBreakdown: true, showAccountCost: true })
const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
  'update:source': [value: ModelSource]
  'ranking-click': [item: UserSpendingRankingItem]
}>()

const { t } = useI18n()
const view = ref<'models' | 'ranking'>('models')
const views = computed(() => [
  { value: 'models' as const, label: t('admin.dashboard.viewModelDistribution') },
  { value: 'ranking' as const, label: t('admin.dashboard.viewSpendingRanking') },
])
const sources = computed(() => [
  { value: 'requested' as const, label: t('usage.requestedModel') },
  { value: 'upstream' as const, label: t('usage.upstreamModel') },
  { value: 'mapping' as const, label: t('usage.mapping') },
])
const rows = computed(() => byMetric(
  props.source === 'upstream' ? props.upstreamModelStats : props.source === 'mapping' ? props.mappingModelStats : props.modelStats,
  props.metric,
))

// A requested-model filter cannot be combined with a different breakdown model.
const canBreakDown = computed(() => props.enableBreakdown && !props.filters?.model)
const { expandedKey, breakdownItems, breakdownLoading, resetBreakdown, toggleBreakdown } = useUserBreakdown(
  () => ({ startDate: props.startDate, endDate: props.endDate, filters: props.filters, enabled: canBreakDown.value, source: props.source }),
  model => ({ model: String(model), model_source: props.source }),
)
watch(view, resetBreakdown, { flush: 'sync' })

interface RankingRow { user_id: number; requests: number; total_tokens: number; actual_cost: number; source?: UserSpendingRankingItem }
const ranking = computed<RankingRow[]>(() => {
  const items = props.rankingItems ?? []
  if (!items.length) return []
  const rest = (total: number | undefined, key: 'actual_cost' | 'requests' | 'tokens') =>
    Math.max((total || 0) - items.reduce((sum, item) => sum + finite(item[key]), 0), 0)
  const other = { user_id: 0, actual_cost: rest(props.rankingTotalActualCost, 'actual_cost'), requests: rest(props.rankingTotalRequests, 'requests'), total_tokens: rest(props.rankingTotalTokens, 'tokens') }
  const listed = items.map(item => ({ user_id: item.user_id, requests: item.requests, total_tokens: item.tokens, actual_cost: item.actual_cost, source: item }))
  return other.actual_cost > .000001 || other.requests > 0 || other.total_tokens > 0 ? [...listed, other] : listed
})
function rankingName({ source }: RankingRow) {
  if (!source) return t('admin.dashboard.spendingRankingOther')
  return source.username?.trim() || source.email?.trim() || t('admin.redeem.userPrefix', { id: source.user_id })
}
</script>
