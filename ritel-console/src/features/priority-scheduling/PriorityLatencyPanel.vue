<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPriorityLatency, type PriorityLatencySeries } from '@/api/admin/priorityScheduling'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatMs } from './priorityDisplay'

const props = defineProps<{ minutes: number; groupName: (id: number | null) => string }>()
const { t } = useI18n()
const open = ref(false)
const expanded = ref(new Set<number>())
function toggleAccount(event: Event, id: number) {
  if ((event.currentTarget as HTMLDetailsElement).open) expanded.value.add(id)
  else expanded.value.delete(id)
}
const series = shallowRef<PriorityLatencySeries>()
const loading = ref(false)
const error = ref(false)
const columns = computed(() => ['window', 'samples', 'p50', 'p90', 'p99', 'slow', 'errors'].map(key => ({
  key, label: t(`priorityScheduling.latencyPanel.${key}`), primary: true, weight: key === 'window' ? 2 : 1,
})))
let request: AbortController | undefined

// The analysis response has no buckets. This endpoint uses the latest actual selection on the instance.
async function load() {
  if (loading.value) return
  request = new AbortController()
  const { signal } = request
  loading.value = true
  error.value = false
  try {
    const data = await getPriorityLatency(props.minutes, signal)
    if (!signal.aborted) series.value = data
  } catch {
    if (!signal.aborted) error.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
watch([open, () => props.minutes], () => {
  request?.abort()
  loading.value = error.value = false
  series.value = undefined
  expanded.value.clear()
  if (open.value) void load()
})
onBeforeUnmount(() => request?.abort())
</script>

<template>
  <details data-testid="latency-panel" class="card px-5 py-2" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary class="font-medium">{{ t('priorityScheduling.latencyPanel.title') }}</summary>
    <div class="space-y-3 pb-4 text-sm">
      <div class="flex flex-wrap items-center gap-3">
        <p class="min-w-0 flex-1 text-muted">{{ t('priorityScheduling.dashboard.latencyHint') }}</p>
        <RefreshButton data-testid="refresh-latency" :spinning="loading" :disabled="loading"
          :label="t('priorityScheduling.latencyPanel.refresh')" @click="load" />
      </div>
      <div v-if="error" role="alert" class="text-[var(--ritel-danger)]">
        {{ t('priorityScheduling.latencyPanel.error') }}
        <button type="button" class="btn btn-secondary" @click="load">{{ t('priorityScheduling.retry') }}</button>
      </div>
      <template v-if="series">
        <p>{{ groupName(series.group_id) }} · {{ series.model }} · {{ formatTimestamp(series.at) }}</p>
        <EmptyState v-if="!series.accounts.length" :title="t('priorityScheduling.latencyPanel.empty')" />
        <details v-for="account in series.accounts" :key="account.account_id" class="rounded-2xl bg-surface-2 px-4"
          @toggle="toggleAccount($event, account.account_id)">
          <summary class="flex-wrap gap-x-4 py-2">
            <strong>{{ account.account_name }} #{{ account.account_id }}</strong>
            <span>{{ account.samples }} {{ t('priorityScheduling.samples') }}</span>
            <span>{{ t('priorityScheduling.recompute.average') }} {{ formatMs(account.mean_ttft_ms) }}</span>
            <span>{{ t('priorityScheduling.latencyPanel.errors') }} {{ account.error_samples }}</span>
          </summary>
          <DataTable v-if="expanded.has(account.account_id) && account.buckets.length" :columns="columns" :data="account.buckets" row-key="bucket">
            <template #cell-window="{ row }">{{ formatTimestamp(row.bucket) }}</template>
            <template #cell-p50="{ row }">{{ formatMs(row.p50_ttft_ms) }}</template>
            <template #cell-p90="{ row }">{{ formatMs(row.p90_ttft_ms) }}</template>
            <template #cell-p99="{ row }">{{ formatMs(row.p99_ttft_ms) }}</template>
            <template #cell-slow="{ row }">{{ row.slow_samples }}</template>
            <template #cell-errors="{ row }">{{ row.error_samples }}</template>
          </DataTable>
          <p v-else-if="!account.buckets.length" class="pb-4 text-muted">{{ t('priorityScheduling.latencyPanel.empty') }}</p>
        </details>
      </template>
    </div>
  </details>
</template>
