<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PrioritySchedulingDiffRow, PrioritySnapshot } from '@/api/admin/priorityScheduling'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatMs, performanceSource, tierStatus, tierTones } from './priorityDisplay'

const props = defineProps<{
  before: PrioritySnapshot | null
  changes: PrioritySchedulingDiffRow[]
  canClear: boolean
  busy: boolean
}>()
defineEmits<{ clear: [] }>()
const { t } = useI18n()
const columns = computed(() => ['account', 'rank', 'score', 'weight', 'tier', 'average', 'errors'].map(key => ({
  key, label: t(`priorityScheduling.recompute.${key}`), primary: key !== 'errors',
})))
const accounts = computed(() => props.changes.map(row => `${row.account_name} (#${row.account_id})`).join(', ') || '—')
</script>

<template>
  <section data-testid="recompute-diff" class="min-w-0 space-y-3">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <AppHeading variant="subsection">{{ t('priorityScheduling.recompute.title') }}</AppHeading>
      <button v-if="canClear" class="btn btn-danger" :disabled="busy" data-testid="clear-changed-sticky" @click="$emit('clear')">
        {{ t('priorityScheduling.recompute.clearChanged') }}
      </button>
    </header>
    <p class="text-sm text-muted" data-testid="recompute-scope">
      {{ t('priorityScheduling.recompute.scope', { model: before?.model ?? '—', group: before?.group_id ?? '—', accounts }) }}
      <span v-if="before?.performance_scope">{{ performanceSource(before, t) }}</span>
    </p>
    <p class="text-sm text-muted">{{ t('priorityScheduling.recompute.hint') }}</p>
    <DataTable v-if="changes.length" :columns="columns" :data="changes" row-key="account_id" column-order-key="admin-priority-diff">
      <template #cell-account="{ row }">
        <strong>{{ row.account_name }}</strong><p class="cell-note">#{{ row.account_id }}</p>
      </template>
      <template #cell-rank="{ row }">{{ row.old_rank || '—' }} → {{ row.new_rank || '—' }}</template>
      <template #cell-score="{ row }">{{ row.old_score.toFixed(1) }} → {{ row.new_score.toFixed(1) }}</template>
      <template #cell-weight="{ row }">{{ row.old_weight.toFixed(2) }} → {{ row.new_weight.toFixed(2) }}</template>
      <template #cell-tier="{ row }">
        <StatusBadge :status="row.new_tier || 'insufficient'" :tone="tierTones[tierStatus({ tier: row.new_tier })]"
          :label="t(`priorityScheduling.tiers.${row.new_tier || 'insufficient'}`)" />
      </template>
      <template #cell-average="{ row }">{{ formatMs(row.old_avg_ttft_ms) }} → {{ formatMs(row.new_avg_ttft_ms) }}</template>
      <template #cell-errors="{ row }">{{ row.old_error_samples }} → {{ row.new_error_samples }}</template>
    </DataTable>
    <p v-else class="text-sm text-muted">{{ t('priorityScheduling.recompute.noChange') }}</p>
  </section>
</template>
