<template>
  <DistributionTable
    :title="title || t('usage.endpointDistribution')" :name-label="t('usage.endpoint')"
    :items="rows" item-key="endpoint" :name-of="row => row.endpoint"
    :metric="metric" :metric-toggle="showMetricToggle" :loading="loading" :show-account-cost="showAccountCost"
    :can-open="() => enableBreakdown" :expanded-key="expandedKey" :breakdown-items="breakdownItems" :breakdown-loading="breakdownLoading"
    @update:metric="emit('update:metric', $event)" @open="toggleBreakdown($event.endpoint)"
  >
    <template v-if="showSourceToggle" #controls>
      <SegmentedControl :model-value="source" :options="sources" :label="t('usage.endpoint')" @update:model-value="emit('update:source', $event)" />
    </template>
  </DistributionTable>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { EndpointStat } from '@/types'
import DistributionTable from './DistributionTable.vue'
import { byMetric, type DistributionMetric } from './distribution'
import { useUserBreakdown } from './useUserBreakdown'

type EndpointSource = 'inbound' | 'upstream' | 'path'
const props = withDefaults(defineProps<{
  endpointStats: EndpointStat[]
  upstreamEndpointStats?: EndpointStat[]
  endpointPathStats?: EndpointStat[]
  loading?: boolean
  title?: string
  metric?: DistributionMetric
  source?: EndpointSource
  showMetricToggle?: boolean
  showSourceToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), { metric: 'tokens', source: 'inbound', enableBreakdown: true, showAccountCost: true })
const emit = defineEmits<{ 'update:metric': [value: DistributionMetric]; 'update:source': [value: EndpointSource] }>()

const { t } = useI18n()
const sources = computed(() => (['inbound', 'upstream', 'path'] as const).map(value => ({ value, label: t(`usage.${value}`) })))
const rows = computed(() => byMetric(
  props.source === 'upstream' ? props.upstreamEndpointStats : props.source === 'path' ? props.endpointPathStats : props.endpointStats,
  props.metric,
))
const { expandedKey, breakdownItems, breakdownLoading, toggleBreakdown } = useUserBreakdown(
  () => ({ startDate: props.startDate, endDate: props.endDate, filters: props.filters, enabled: props.enableBreakdown, source: props.source }),
  endpoint => ({ endpoint: String(endpoint), endpoint_type: props.source }),
)
</script>
