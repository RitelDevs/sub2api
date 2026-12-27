<template>
  <BaseDialog :show="show" :title="t('channelMonitorV3.incidents.title')" width="wide" close-on-click-outside @close="emit('close')">
    <div class="grid gap-3" data-testid="monitor-v3-incident-list">
      <LoadingRegion v-if="loading && !items.length" class="segmented">
        <div v-for="index in 3" :key="index" class="skeleton h-24" />
      </LoadingRegion>
      <p v-if="error" role="alert" class="text-[color:var(--ritel-danger)]">{{ error }}</p>
      <EmptyState v-if="!loading && !error && !items.length" icon="checkCircle" tone="leaf" shape="cookie9" :title="t('channelMonitorV3.incidents.empty')" data-testid="monitor-v3-incidents-empty" />
      <ul ref="listBody">
        <li v-if="paddingTop" aria-hidden="true" :style="{ height: `${paddingTop}px` }" />
        <template v-for="{ row: item, index, gapBefore } in rendered" :key="`${item.component_id}-${item.started_at}`">
        <li v-if="gapBefore" aria-hidden="true" :style="{ height: `${gapBefore}px` }" />
        <li :ref="measure" :data-index="index" class="pb-1" data-testid="monitor-v3-incident">
          <div class="incident" :class="{ 'is-open': !item.ended_at }">
            <StatusDot size="md" :status="item.ended_at ? 'operational' : 'down'" />
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong class="min-w-0 truncate">{{ item.component_name }}</strong>
                <span>{{ t(item.ended_at ? 'channelMonitorV3.incidents.resolved' : 'channelMonitorV3.incidents.ongoing') }}</span>
                <span class="ml-auto tabular-nums">{{ duration(item) }}</span>
              </p>
              <p>{{ reason(item.top_error) }}</p>
              <p class="mt-1 text-sm opacity-80">
                {{ formatMonitorV3Full(item.started_at) }} - {{ item.ended_at ? formatMonitorV3Full(item.ended_at) : t('channelMonitorV3.incidents.now') }}
                <template v-if="item.requests"> · {{ t('channelMonitorV3.incidents.volume', { requests: item.requests, errors: item.errors || 0 }) }}</template>
                <template v-if="item.probes"> · {{ t('channelMonitorV3.incidents.probes', { count: item.probes }) }}</template>
              </p>
            </div>
          </div>
        </li>
        </template>
        <li v-if="paddingBottom" aria-hidden="true" :style="{ height: `${paddingBottom}px` }" />
      </ul>
      <InfiniteListSentinel :loading="loading || list.loadingMore.value || list.refreshing.value" :error="list.error.value" :has-more="show && list.hasMore.value" @load-more="list.loadMore" @retry="list.retry" />
      <p v-if="since" class="text-sm text-ink-muted">{{ t('channelMonitorV3.incidents.hint', { since: formatMonitorV3Full(since) }) }}</p>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useDocumentRows } from '@/composables/useDocumentRows'
import { getIncidents, type MonitorV3Incident } from '@/api/channelMonitorV3'
import { extractApiErrorMessage } from '@/utils/apiError'
import StatusDot from './StatusDot.vue'
import { formatMonitorV3Full } from './monitorV3'

const PAGE_SIZE = 20
const props = defineProps<{ show: boolean; admin: boolean }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const { t, te } = useI18n()
const since = ref('')
const keyOf = (item: MonitorV3Incident) => `${item.component_id}-${item.started_at}`
const list = useInfiniteList<MonitorV3Incident>({
  pageSize: PAGE_SIZE, keyOf,
  fetchPage: async (page, signal) => {
    const result = await getIncidents(page, PAGE_SIZE, props.admin, signal)
    if (!signal.aborted) since.value = result.since
    return { items: result.items || [], total: result.total }
  }
})
const { items, loading } = list
const error = computed(() => list.error.value ? extractApiErrorMessage(list.error.value, t('channelMonitorV3.incidents.loadFailed')) : '')
const listBody = ref<HTMLElement | null>(null)
const { rendered, paddingTop, paddingBottom, measure } = useDocumentRows(items, listBody, keyOf, computed(() => props.show), () => 108)

function reason(category?: string) {
  const key = `channelMonitorV3.errors.${category || 'other'}`
  return te(key) ? t(key) : t('channelMonitorV3.errors.other')
}

function duration(item: MonitorV3Incident) {
  const end = item.ended_at ? new Date(item.ended_at).getTime() : Date.now()
  const minutes = Math.max(0, Math.round((end - new Date(item.started_at).getTime()) / 60000))
  if (minutes < 60) return t('channelMonitorV3.incidents.minutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  return t('channelMonitorV3.incidents.hours', { hours, minutes: minutes % 60 })
}

watch(() => [props.show, props.admin], () => {
  since.value = ''
  if (props.show) void list.reset()
  else list.clear()
}, { immediate: true })
</script>

<style scoped>
.incident { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; padding: 16px 20px; border-radius: 18px; background: var(--ritel-surface-2); }
.incident.is-open { border-radius: 26px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
</style>
