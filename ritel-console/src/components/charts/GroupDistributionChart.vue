<template>
  <DistributionTable
    :title="t('admin.dashboard.groupDistribution')" :name-label="t('admin.dashboard.group')"
    :items="rows" item-key="group_id" :name-of="group => group.group_name || t('admin.dashboard.noGroup')"
    :metric="metric" :metric-toggle="showMetricToggle" :loading="loading" :show-account-cost="showAccountCost"
    :can-open="group => enableBreakdown && group.group_id > 0" :expanded-key="expandedKey" :breakdown-items="breakdownItems" :breakdown-loading="breakdownLoading"
    @update:metric="emit('update:metric', $event)" @open="toggleBreakdown($event.group_id)"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GroupStat } from '@/types'
import DistributionTable from './DistributionTable.vue'
import { byMetric, type DistributionMetric } from './distribution'
import { useUserBreakdown } from './useUserBreakdown'

const props = withDefaults(defineProps<{
  groupStats: GroupStat[]
  loading?: boolean
  metric?: DistributionMetric
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), { metric: 'tokens', enableBreakdown: true, showAccountCost: true })
const emit = defineEmits<{ 'update:metric': [value: DistributionMetric] }>()

const { t } = useI18n()
const rows = computed(() => byMetric(props.groupStats, props.metric))
const { expandedKey, breakdownItems, breakdownLoading, toggleBreakdown } = useUserBreakdown(
  () => ({ startDate: props.startDate, endDate: props.endDate, filters: props.filters, enabled: props.enableBreakdown }),
  id => ({ group_id: Number(id) }),
)
</script>
