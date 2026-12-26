<template>
  <section class="grid gap-4" :class="{ 'grid-cols-1': !admin }" data-testid="security-records">
    <div v-if="heading" class="flex items-center justify-between gap-3">
      <AppHeading as="h2" variant="section">{{ t('securityRecords.title') }}</AppHeading>
      <RefreshButton :label="t('common.refresh')" :disabled="busy" @click="refresh" />
    </div>
    <p v-if="error || summaryError || (admin && detailError)" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">{{ t('securityRecords.loadFailed') }}</p>

    <button v-if="summaryError || (admin && detailError)" type="button" class="btn btn-secondary justify-self-start" :disabled="busy" @click="refresh">{{ t('common.retry') }}</button>
    <template v-if="!admin">
      <PersonalSecurityStatus v-if="summary" :summary="summary" />
      <LoadingRegion v-else-if="summaryLoading" class="skeleton h-28" />
      <AppHeading v-if="events.length" class="mt-2">{{ copy.history }}</AppHeading>
    </template>

    <LoadingRegion v-if="loading && !events.length" class="grid gap-1"><div v-for="index in 3" :key="index" class="skeleton h-20"></div></LoadingRegion>
    <div v-else-if="!error && !events.length" class="card"><EmptyState icon="shield" shape="clover" tone="leaf" :title="t('securityRecords.empty')" /></div>
    <div v-show="events.length" ref="recordsBody" class="security-list">
      <div v-if="paddingTop" aria-hidden="true" :style="{ height: `${paddingTop}px` }" />
      <template v-for="{ row: event, index, gapBefore } in rendered" :key="event.id">
        <div v-if="gapBefore" aria-hidden="true" :style="{ height: `${gapBefore}px` }" />
        <article :ref="measure" :data-index="index" :data-first="index === 0 || undefined" :data-last="index === events.length - 1 || undefined">
          <div class="security-event">
            <div :class="admin ? 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2' : 'event-summary'">
              <div v-if="admin" class="min-w-0">
                <p class="break-words font-semibold">{{ event.reason }}</p>
                <p class="text-sm tabular-nums text-ink-muted">{{ date(event.created_at) }} · {{ event.model }} · UID {{ event.user_id }} · {{ t(`securityRecords.scopes.${event.scope}`) }} · {{ t('securityRecords.count') }} {{ event.count }}</p>
              </div>
              <template v-else>
                <div>
                  <strong>{{ event.reason }}</strong>
                  <p class="text-sm text-ink-muted">{{ t(`securityRecords.scopes.${event.scope}`) }} · {{ t('securityRecords.count') }} {{ event.count }}</p>
                </div>
                <div class="event-time">
                  <span class="tabular-nums">{{ date(event.created_at) }}</span>
                  <span class="text-sm text-ink-muted">{{ event.model }}</span>
                </div>
              </template>
              <button type="button" class="btn btn-ghost" :class="admin ? 'btn-md' : 'btn-sm'" :aria-expanded="expanded === event.id"
                :disabled="opening === event.id" @click="open(event.id)">{{ promptAction(event.id) }}</button>
            </div>
            <p v-if="!admin && detailError === event.id" role="alert" class="input-error-text">{{ copy.promptFailed }}</p>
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

import { profileCopy } from '@/i18n/profileTasks'
import PersonalSecurityStatus from './PersonalSecurityStatus.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useDocumentRows } from '@/composables/useDocumentRows'
import { getEvent, getSummary, listEvents, type PenaltyEvent, type PenaltySummary } from './api'
const props = withDefaults(defineProps<{ admin?: boolean; userId?: number; heading?: boolean }>(), { admin: false, heading: true })
const { t, locale } = useI18n()
const copy = computed(() => profileCopy(locale?.value))
const summary = ref<PenaltySummary | null>(null)
const summaryError = ref(false)
const detailError = ref<number | null>(null)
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
let generation = 0
let detailGeneration = 0
function invalidateDetails() {
  detailGeneration++
  details.value = {}
  expanded.value = null
  opening.value = null
  detailError.value = null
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
function promptAction(id: number) {
  if (!props.admin && opening.value === id) return t('common.loading')
  if (!props.admin && detailError.value === id) return t('common.retry')
  return t(expanded.value === id ? 'securityRecords.hidePrompt' : 'securityRecords.showPrompt')
}
async function open(id: number) {
  const current = ++detailGeneration
  if (expanded.value === id) { expanded.value = null; opening.value = null; return }
  if (!props.admin) expanded.value = null
  opening.value = id
  detailError.value = null
  try {
    const result = details.value[id] ?? await getEvent(id, props.admin)
    const row = events.value.find(event => event.id === id)
    if (current !== detailGeneration || !row) return
    const owner = props.admin ? props.userId : row.user_id
    if (result.id !== id || (owner != null && result.user_id !== owner)) {
      detailError.value = id
      return
    }
    details.value[id] = result
    expanded.value = id
  } catch { if (current === detailGeneration) detailError.value = id }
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
.event-summary { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) auto; gap: 8px 20px; align-items: center; overflow-wrap: anywhere; }
.event-time { display: grid; }
@media (max-width: 640px) {
  .event-summary { grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; }
  .event-summary .btn { padding-inline: 6px; white-space: nowrap; }
  .event-time { grid-column: 1 / -1; grid-row: 2; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 12px; color: var(--ritel-muted); font-size: .875rem; }
}
</style>
