<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { useRealtimeTraffic } from './useRealtimeTraffic'

const props = defineProps<{
  platform: string
  groupId: number | null
  timeRange: string
  lastUpdated: Date | null
}>()
const { t } = useI18n()
const { selected, options, enabled, rows, loading, error, retry } = useRealtimeTraffic(props)
const controls = ref<HTMLElement | null>(null)

function focusWindow() {
  const target = controls.value?.querySelector<HTMLElement>('[aria-checked="true"], [role="status"]')
  target?.focus()
}

// A range reset can remove the focused radio. Never move focus away from a filter or dialog.
watch([() => props.timeRange, enabled], async () => {
  if (!controls.value?.contains(document.activeElement)) return
  await nextTick()
  if (document.activeElement === document.body || controls.value?.contains(document.activeElement)) focusWindow()
})

function retryTraffic() {
  focusWindow()
  void retry()
}
</script>

<template>
  <section class="open-section" :aria-label="t('admin.ops.realtime.title')">
    <header ref="controls" class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <AppHeading as="h2" variant="subsection">{{ t('admin.ops.realtime.title') }}</AppHeading>
      <SegmentedControl v-if="enabled" v-model="selected" :options="options" :label="t('admin.ops.realtime.title')" />
      <span v-else role="status" tabindex="-1" class="text-sm text-ink-muted">{{ t('admin.ops.realtime.closed') }}</span>
    </header>
    <table class="w-full table-fixed text-right tabular-nums" :aria-busy="loading">
      <thead class="text-sm text-ink-muted">
        <tr><td /><th scope="col">QPS</th><th scope="col">{{ t('admin.ops.tps') }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key">
          <th scope="row" class="text-left font-normal">{{ t(`admin.ops.${row.label}`) }}</th>
          <td :class="{ 'ritel-number-display': row.key === 'current' }">{{ row.qps }}</td>
          <td :class="{ 'ritel-number-display': row.key === 'current' }">{{ row.tps }}</td>
        </tr>
      </tbody>
    </table>
    <div v-if="error" class="flex flex-wrap items-center justify-between gap-2 text-sm" role="alert">
      {{ t('admin.ops.realtime.offline') }}
      <button type="button" class="btn btn-secondary btn-md" @click="retryTraffic">{{ t('common.retry') }}</button>
    </div>
  </section>
</template>

<style scoped>
th, td { padding-block: 4px; }
tr > :first-child { width: 26%; }
tr > :last-child { width: 42%; }
tbody td { font-weight: 700; }
.ritel-number-display { font-size: clamp(1.25rem, 2.3vw, 2rem); }
@media (max-width: 767px) {
  .button-group { width: 100%; }
  .button-group :deep(button) { flex: 1 1 auto; min-width: 44px; padding-inline: 4px; font-size: .875rem; }
}
</style>
