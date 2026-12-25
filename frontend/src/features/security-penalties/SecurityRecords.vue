<template>
  <section class="grid gap-4" data-testid="security-records">
    <div v-if="heading" class="flex items-center justify-between gap-3">
      <AppHeading as="h2" variant="section">{{ t('securityRecords.title') }}</AppHeading>
      <RefreshButton :label="t('common.refresh')" :disabled="busy" @click="refresh" />
    </div>
    <p v-if="error || summaryError || detailError" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">{{ t('securityRecords.loadFailed') }}</p>

    <button v-if="summaryError || detailError" type="button" class="btn btn-secondary justify-self-start" :disabled="busy" @click="refresh">{{ t('common.retry') }}</button>
    <template v-if="!admin && summary">
      <div class="card card-body flex items-center gap-4" :class="{ 'card-tone-orange': summary.restricted }">
        <BrandShape :shape="summary.restricted ? 'burst' : 'clover'" :tone="summary.restricted ? 'neutral' : 'leaf'" :size="56"><Icon :name="summary.restricted ? 'lock' : 'shield'" size="lg" aria-hidden="true" /></BrandShape>
        <div class="min-w-0">
          <p class="font-heading text-xl font-semibold" data-testid="restriction-status">{{ summary.restricted ? t('securityRecords.restricted') : t('securityRecords.unrestricted') }}</p>
          <p v-if="summary.restricted">{{ t('securityRecords.loginUnaffected') }}</p>
          <p v-if="summary.observe_only && summary.enabled" class="text-ink-muted">{{ t('securityRecords.observation') }}</p>
        </div>
      </div>
      <ul v-if="summary.states.length" class="segmented">
        <li v-for="state in summary.states" :key="state.scope + state.subject_key" class="segmented-row flex-wrap justify-between">
          <div class="min-w-0">
            <p class="font-semibold">{{ state.reason || t(`securityRecords.scopes.${state.scope}`) }}</p>
            <p class="text-sm text-ink-muted">{{ t(`securityRecords.scopes.${state.scope}`) }}<template v-if="state.scope === 'session'"> · {{ t('securityRecords.session') }} {{ state.subject_key.slice(0, 12) }}</template><template v-if="state.blocked_until || state.route_until"> · {{ t('securityRecords.until') }} {{ date(state.blocked_until || state.route_until) }}</template></p>
          </div>
          <div class="flex items-center gap-3">
            <span class="tabular-nums">{{ state.count }} / {{ summary.threshold }}</span>
            <span class="badge" :class="actionBadge[state.action] ?? 'badge-gray'">{{ t(`securityRecords.actions.${state.action}`) }}</span>
          </div>
        </li>
      </ul>
    </template>

    <LoadingRegion v-if="loading && !events.length" class="grid gap-1"><div v-for="index in 3" :key="index" class="skeleton h-20"></div></LoadingRegion>
    <div v-else-if="!error && !events.length" class="card"><EmptyState icon="shield" shape="clover" tone="leaf" :title="t('securityRecords.empty')" /></div>
    <div v-show="events.length" ref="recordsBody" class="security-list">
      <div v-if="paddingTop" aria-hidden="true" :style="{ height: `${paddingTop}px` }" />
      <template v-for="{ row: event, index, gapBefore } in rendered" :key="event.id">
        <div v-if="gapBefore" aria-hidden="true" :style="{ height: `${gapBefore}px` }" />
        <article :ref="measure" :data-index="index" :data-first="index === 0 || undefined" :data-last="index === events.length - 1 || undefined">
          <div class="security-event">
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div class="min-w-0">
                <p class="break-words font-semibold">{{ event.reason }}</p>
                <p class="text-sm tabular-nums text-ink-muted">{{ date(event.created_at) }} · {{ event.model }}<template v-if="admin"> · UID {{ event.user_id }}</template> · {{ t(`securityRecords.scopes.${event.scope}`) }} · {{ t('securityRecords.count') }} {{ event.count }}</p>
              </div>
              <button type="button" class="btn btn-ghost btn-md" :aria-expanded="expanded === event.id" :disabled="opening === event.id" @click="open(event.id)">{{ expanded === event.id ? t('securityRecords.hidePrompt') : t('securityRecords.showPrompt') }}</button>
            </div>
            <pre v-if="expanded === event.id && details[event.id]" class="code-block mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words" data-testid="security-original-prompt">{{ details[event.id]?.full_prompt }}</pre>
          </div>
        </article>
      </template>
      <div v-if="paddingBottom" aria-hidden="true" :style="{ height: `${paddingBottom}px` }" />
    </div>
    <InfiniteListSentinel :loading="loading || loadingMore || refreshing" :has-more="hasMore" :error="error" :progress="events.length" @load-more="loadMore" @retry="retry" />
  </section>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import BrandShape from '@/components/brand/BrandShape.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useDocumentRows } from '@/composables/useDocumentRows'
import { getEvent, getSummary, listEvents, type PenaltyEvent, type PenaltySummary } from './api'
const props = withDefaults(defineProps<{ admin?: boolean; userId?: number; heading?: boolean }>(), { admin: false, heading: true })
const { t } = useI18n()
const summary = ref<PenaltySummary | null>(null)
const summaryError = ref(false)
const detailError = ref(false)
const summaryLoading = ref(false)
const { items: events, loading, loadingMore, refreshing, error, hasMore, reset, loadMore, refresh: refreshEvents, retry } = useInfiniteList<PenaltyEvent>({
  pageSize: 10,
  keyOf: event => event.id,
  // This API has no signal parameter; useInfiniteList discards obsolete generations.
  fetchPage: page => listEvents(page, props.admin, props.userId)
})
const recordsBody = ref<HTMLElement | null>(null)
const { rendered, paddingTop, paddingBottom, measure } = useDocumentRows(events, recordsBody, event => event.id, ref(true), () => 84)
const expanded = ref<number | null>(null)
const opening = ref<number | null>(null)
const details = ref<Record<number, PenaltyEvent>>({})
const date = (value: string | null) => value ? formatDisplayTimestamp(value) : '—'
const actionBadge: Record<string, string> = { block: 'badge-danger', route: 'badge-warning', observe: 'badge-info' }
let generation = 0
let detailGeneration = 0
function invalidateDetails() {
  detailGeneration++
  details.value = {}
  expanded.value = null
  opening.value = null
  detailError.value = false
}
async function loadSummary(current: number) {
  summary.value = null
  summaryError.value = false
  summaryLoading.value = !props.admin
  if (props.admin) return
  try {
    const result = await getSummary()
    if (current === generation) summary.value = result
  } catch {
    if (current === generation) summaryError.value = true
  } finally {
    if (current === generation) summaryLoading.value = false
  }
}
async function refresh() {
  const current = ++generation
  invalidateDetails()
  await Promise.all([refreshEvents(), loadSummary(current)])
}
function resetScope() {
  const current = ++generation
  invalidateDetails()
  void reset()
  void loadSummary(current)
}
async function open(id: number) {
  const current = ++detailGeneration
  if (expanded.value === id) { expanded.value = null; opening.value = null; return }
  opening.value = id
  detailError.value = false
  try {
    const result = details.value[id] ?? await getEvent(id, props.admin)
    if (current !== detailGeneration || !events.value.some(event => event.id === id)) return
    if (result.id !== id || (props.admin && props.userId != null && result.user_id !== props.userId)) { detailError.value = true; return }
    details.value[id] = result
    expanded.value = id
  } catch { if (current === detailGeneration) detailError.value = true }
  finally { if (current === detailGeneration) opening.value = null }
}
watch(() => [props.admin, props.userId], resetScope, { immediate: true, flush: 'sync' })
onScopeDispose(() => { generation++; detailGeneration++ })
const busy = computed(() => loading.value || refreshing.value || summaryLoading.value)
defineExpose({ refresh, busy })
</script>

<style scoped>
.security-list article { padding-bottom: 4px; }
.security-event { padding: 16px 20px; border-radius: 10px; background: var(--ritel-surface-2); }
[data-first] .security-event { border-top-left-radius: 26px; border-top-right-radius: 26px; }
[data-last] .security-event { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
</style>
