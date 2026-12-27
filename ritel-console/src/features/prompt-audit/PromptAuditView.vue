<template>
  <AppLayout :title="t('admin.promptAudit.title')">
    <template #actions>
      <button v-if="draft && activeTab === 'config'" type="button" class="btn btn-primary" :disabled="!dirty || loading.saving" data-test="save-config" @click="saveConfig">
        {{ loading.saving ? t('common.saving') : t('common.save') }}
      </button>
    </template>
    <div class="w-full min-w-0">
      <div v-if="loadErrors.config && !draft" role="alert" class="rounded-[22px] bg-[var(--ritel-rose-container)] p-5">
        <p class="text-sm text-[var(--ritel-rose-deep)]">{{ loadErrors.config }}</p>
        <button type="button" class="btn btn-secondary btn-md mt-3" @click="loadConfig">{{ t('admin.promptAudit.actions.retry') }}</button>
      </div>

      <div>
        <SegmentedControl class="mb-4" :model-value="activeTab" :options="pageTabs" :label="t('admin.promptAudit.title')" test-id-prefix="tab" @update:model-value="selectTab" />

        <div class="min-w-0">
          <div v-show="activeTab === 'config'" data-test="tab-panel-config" class="open-page">
            <section v-if="draft" class="open-section space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <p class="text-sm text-ink-muted">{{ t('admin.promptAudit.configVersion', { version: draft.config_version }) }}<template v-if="draft.updated_at"> · {{ formatDate(draft.updated_at) }}</template></p>
                <div class="flex items-center gap-3">
                  <span role="status" class="text-sm" :class="dirty ? 'text-[var(--ritel-orange-deep)]' : 'text-ink-muted'">{{ dirty ? t('admin.promptAudit.saveBar.dirty') : t('admin.promptAudit.saveBar.synced') }}</span>
                  <button type="button" class="btn btn-secondary btn-md" :disabled="!dirty || loading.saving" @click="resetDraft">{{ t('common.reset') }}</button>
                </div>
              </div>
              <div class="segmented lg:grid-cols-2">
              <label class="segmented-row cursor-pointer justify-between">
                <span>{{ t('admin.promptAudit.saveBar.enabled') }}</span>
                <Toggle :aria-label="t('admin.promptAudit.saveBar.enabled')" :model-value="draft.enabled" data-test="enabled-toggle" @update:model-value="setEnabled" />
              </label>
              <label class="segmented-row cursor-pointer justify-between">
                <span>{{ t('admin.promptAudit.saveBar.blocking') }}</span>
                <Toggle :aria-label="t('admin.promptAudit.saveBar.blocking')" :model-value="draft.blocking_enabled" :disabled="!draft.enabled" data-test="blocking-toggle" @update:model-value="setBlocking" />
              </label>
              <label class="segmented-row cursor-pointer justify-between">
                <span>{{ t('admin.promptAudit.saveBar.blockingLatestTurnOnly') }}</span>
                <Toggle :aria-label="t('admin.promptAudit.saveBar.blockingLatestTurnOnly')" :model-value="draft.blocking_latest_turn_only" :disabled="!draft.enabled || !draft.blocking_enabled" data-test="blocking-latest-turn-only-toggle" @update:model-value="replaceDraft({ ...draft!, blocking_latest_turn_only: $event })" />
              </label>
              <label class="segmented-row cursor-pointer justify-between">
                <span>{{ t('admin.promptAudit.saveBar.storePass') }}</span>
                <Toggle :aria-label="t('admin.promptAudit.saveBar.storePass')" :model-value="draft.store_pass_events" data-test="store-pass-toggle" @update:model-value="replaceDraft({ ...draft!, store_pass_events: $event })" />
              </label>
              </div>
            </section>
            <RuntimeOverview :runtime="runtime" :loading="loading.runtime" :error="loadErrors.runtime" @refresh="loadRuntime" />

            <template v-if="draft">
              <EndpointPool
                :endpoints="draft.endpoints"
                :probe-results="probeResults"
                :probing-ids="probingIds"
                @update:endpoints="updateEndpoints"
                @probe="runProbe"
              />
              <div v-if="loadErrors.groups" role="alert" class="mt-5 rounded-[18px] bg-[var(--ritel-gold-container)] px-4 py-3 text-sm text-[var(--ritel-orange-deep)]">{{ loadErrors.groups }} <button type="button" class="btn btn-secondary btn-md" :disabled="loading.groups" @click="loadGroups">{{ t('common.retry') }}</button></div>
              <PolicyPanel :draft="draft" :groups="groups" @update:draft="replaceDraft" />
            </template>
            <PenaltyPolicyPanel />
          </div>

          <div v-show="activeTab === 'events'" data-test="tab-panel-events">
            <div
              v-if="draft?.enabled && !draft.store_pass_events"
              data-test="pass-events-disabled-notice"
              role="status"
              class="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-[var(--ritel-gold-container)] px-4 py-3 text-sm text-[var(--ritel-orange-deep)]"
            >
              <span>{{ t('admin.promptAudit.events.passEventsDisabled') }}</span>
              <button type="button" class="btn btn-secondary btn-md" @click="selectTab('config')">
                {{ t('admin.promptAudit.events.openConfiguration') }}
              </button>
            </div>
            <EventWorkspace
              :events="events"
              :has-more="hasMoreEvents"
              :loading-more="loadingMoreEvents || refreshingEvents"
              :filters="filters"
              :selected-ids="selectedEventIds"
              :loading="loadingEvents"
              :error="eventErrorMessage"
              @filters-change="handleFiltersChanged"
              @search="applyEventFilters"
              @selection="selectedEventIds = $event"
              @load-more="loadMoreEvents"
              @retry="retryEvents"
              @view="openEvent"
              @delete="requestSingleDelete"
              @batch-delete="requestBatchDelete"
              @preview-delete="requestFilterDeletePreview"
            />
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog :busy="blockingConfirmationAction.busy.value"
      :show="showBlockingConfirmation"
      :title="t('admin.promptAudit.blockingConfirm.title')"
      :message="t('admin.promptAudit.blockingConfirm.message')"
      :confirm-text="t('admin.promptAudit.blockingConfirm.confirm')"
      danger
      @confirm="confirmBlocking"
      @cancel="showBlockingConfirmation = false"
    />
    <ConfirmDialog :busy="confirmIDDeleteAction.busy.value"
      :show="deleteRequest.mode !== ''"
      :title="t('admin.promptAudit.events.deleteConfirmTitle')"
      :message="t('admin.promptAudit.events.deleteConfirmMessage', { count: deleteRequest.ids.length })"
      :confirm-text="t('common.delete')"
      danger
      @confirm="confirmIDDelete"
      @cancel="clearDeleteRequest"
    />
    <FilterDeleteDialog
      :show="showFilterDelete"
      :initial-filters="filters"
      :preview="deletePreview"
      :previewing="loading.previewing"
      :deleting="loading.deleting || filterDeleteAction.busy.value"
      @close="closeFilterDelete"
      @preview="runFilterDeletePreview"
      @confirm="confirmFilterDelete"
      @criteria-change="clearDeletePreview"
    />
    <EventDetailDialog :show="showEventDetail" :event="activeEvent" :loading="loading.detail" @close="closeEventDetail" />
  </AppLayout>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'

import Toggle from '@/components/common/Toggle.vue'
import { routeLocationKey, routerKey } from 'vue-router'
import PenaltyPolicyPanel from '@/features/security-penalties/PenaltyPolicyPanel.vue'
import { computed, inject, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'
import RuntimeOverview from './components/RuntimeOverview.vue'
import EndpointPool from './components/EndpointPool.vue'
import PolicyPanel from './components/PolicyPanel.vue'
import EventWorkspace from './components/EventWorkspace.vue'
import EventDetailDialog from './components/EventDetailDialog.vue'
import FilterDeleteDialog from './components/FilterDeleteDialog.vue'
import promptAuditAPI from './api'
import type {
  PromptAuditDraft,
  PromptAuditEndpointDraft,
  PromptAuditEvent,
  PromptAuditGroup,
  PromptAuditRuntime,
  PromptDeletePreview,
  PromptEventFilters,
  PromptLoadErrors,
  PromptProbeResult,
} from './types'
import { buildUpdateRequest, cloneData, configToDraft, draftFingerprint, emptyEventFilters } from './viewModel'

const { t } = useI18n()
const appStore = useAppStore()
type PromptAuditPageTab = 'config' | 'events'
const promptTab = (value: unknown): PromptAuditPageTab => value === 'config' ? 'config' : 'events'
const route = inject(routeLocationKey, null), router = inject(routerKey, null)
const activeTab = ref<PromptAuditPageTab>(promptTab(route?.query.tab))
watch(() => route?.query.tab, value => { activeTab.value = promptTab(value) })
function selectTab(value: PromptAuditPageTab) {
  activeTab.value = value
  if (router && route) void router.push({ query: { ...route.query, tab: value }, hash: route.hash })
}
const pageTabs = computed(() => [
  { value: 'events' as const, label: t('admin.promptAudit.tabs.events') },
  { value: 'config' as const, label: t('admin.promptAudit.tabs.config') },
])
const serverConfig = ref<PromptAuditDraft | null>(null)
const draft = ref<PromptAuditDraft | null>(null)
const runtime = ref<PromptAuditRuntime | null>(null)
const groups = ref<PromptAuditGroup[]>([])
const filters = ref<PromptEventFilters>(emptyEventFilters())
const appliedFilters = ref<PromptEventFilters>(emptyEventFilters())
const selectedEventIds = ref<number[]>([])
const activeEvent = ref<PromptAuditEvent | null>(null)
const showEventDetail = ref(false)
const probeResults = reactive<Record<string, PromptProbeResult>>({})
const probingIds = ref<string[]>([])
const showFilterDelete = ref(false)
const deletePreview = ref<PromptDeletePreview | null>(null)
const deletePreviewFilters = ref<PromptEventFilters | null>(null)
const showBlockingConfirmation = ref(false)
const deleteRequest = reactive<{ mode: '' | 'single' | 'batch'; ids: number[] }>({ mode: '', ids: [] })
const loading = reactive({ config: false, runtime: false, groups: false, saving: false, detail: false, deleting: false, previewing: false })
const loadErrors = reactive<Omit<PromptLoadErrors, 'events'>>({ config: '', runtime: '', groups: '' })
const dirty = computed(() => draftFingerprint(draft.value) !== draftFingerprint(serverConfig.value))

function errorMessage(error: unknown, fallbackKey: string): string {
  const code = extractApiErrorCode(error)
  if (code) {
    const key = `admin.promptAudit.errors.${code}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return extractApiErrorMessage(error, t(fallbackKey))
}

async function loadConfig() {
  loading.config = true
  loadErrors.config = ''
  try {
    const config = await promptAuditAPI.getConfig()
    serverConfig.value = configToDraft(config)
    draft.value = configToDraft(config)
  } catch (error) {
    loadErrors.config = errorMessage(error, 'admin.promptAudit.errors.loadConfig')
  } finally {
    loading.config = false
  }
}
async function loadRuntime() {
  loading.runtime = true
  loadErrors.runtime = ''
  try { runtime.value = await promptAuditAPI.getRuntime() }
  catch (error) { loadErrors.runtime = errorMessage(error, 'admin.promptAudit.errors.loadRuntime') }
  finally { loading.runtime = false }
}
async function loadGroups() {
  loading.groups = true
  loadErrors.groups = ''
  try { groups.value = await promptAuditAPI.listGroups() }
  catch (error) { loadErrors.groups = errorMessage(error, 'admin.promptAudit.errors.loadGroups') }
  finally { loading.groups = false }
}
const {
  items: events, loading: loadingEvents, loadingMore: loadingMoreEvents, refreshing: refreshingEvents,
  error: eventsError, hasMore: hasMoreEvents, reset: resetEvents,
  loadMore: loadMoreEvents, retry: retryEvents, refresh: loadEvents,
} = useInfiniteList<PromptAuditEvent>({
  pageSize: 50,
  keyOf: event => event.id,
  fetchPage: (page, signal) => promptAuditAPI.listEvents(appliedFilters.value, page, 50, { signal }),
})
const eventErrorMessage = computed(() => eventsError.value ? errorMessage(eventsError.value, 'admin.promptAudit.errors.loadEvents') : '')
watch(events, rows => {
  const ids = new Set(rows.map(event => event.id))
  selectedEventIds.value = selectedEventIds.value.filter(id => ids.has(id))
})
async function loadInitial() {
  await Promise.allSettled([loadConfig(), loadRuntime(), loadGroups(), loadEvents()])
}

function replaceDraft(value: PromptAuditDraft) { draft.value = cloneData(value) }
function updateEndpoints(value: PromptAuditEndpointDraft[]) {
  if (!draft.value) return
  replaceDraft({ ...draft.value, endpoints: value })
}
function setEnabled(value: boolean) {
  if (!draft.value) return
  replaceDraft({ ...draft.value, enabled: value, blocking_enabled: value ? draft.value.blocking_enabled : false })
}
function setBlocking(value: boolean) {
  if (!draft.value || !draft.value.enabled) return
  if (value && !draft.value.blocking_enabled) { showBlockingConfirmation.value = true; return }
  replaceDraft({ ...draft.value, blocking_enabled: value })
}
function confirmBlocking() {
  return blockingConfirmationAction.run(() => {
    showBlockingConfirmation.value = false
    if (draft.value) replaceDraft({ ...draft.value, blocking_enabled: true })
  })
}
function resetDraft() {
  if (serverConfig.value) draft.value = cloneData(serverConfig.value)
}
async function saveConfig() {
  if (!draft.value || !dirty.value) return
  loading.saving = true
  try {
    const saved = await promptAuditAPI.updateConfig(buildUpdateRequest(draft.value))
    serverConfig.value = configToDraft(saved)
    draft.value = configToDraft(saved)
    appStore.showSuccess(t('admin.promptAudit.messages.saved'))
    await loadRuntime()
  } catch (error) {
    const code = extractApiErrorCode(error)
    appStore.showError(errorMessage(error, code === 'prompt_audit_config_conflict' ? 'admin.promptAudit.errors.prompt_audit_config_conflict' : 'admin.promptAudit.errors.saveConfig'))
  } finally {
    loading.saving = false
  }
}
async function runProbe(endpoint: PromptAuditEndpointDraft) {
  if (probingIds.value.includes(endpoint.id)) return
  probingIds.value = [...probingIds.value, endpoint.id]
  try {
    const result = await promptAuditAPI.probeEndpoint(endpoint)
    probeResults[endpoint.id] = result
    if (result.ok) appStore.showSuccess(t('admin.promptAudit.messages.probeSucceeded'))
    else appStore.showError(`${result.error_code || result.status}: ${result.message}`)
  } catch (error) {
    appStore.showError(errorMessage(error, 'admin.promptAudit.errors.probe'))
  } finally {
    probingIds.value = probingIds.value.filter((id) => id !== endpoint.id)
  }
}

function handleFiltersChanged(value: PromptEventFilters) {
  filters.value = cloneData(value)
  clearDeletePreview()
}
function applyEventFilters(value: PromptEventFilters) {
  filters.value = cloneData(value)
  appliedFilters.value = cloneData(value)
  selectedEventIds.value = []
  clearDeletePreview()
  void resetEvents()
}
let detailRequest = 0
async function openEvent(id: number) {
  const current = ++detailRequest
  showEventDetail.value = true
  loading.detail = true
  activeEvent.value = null
  try {
    const event = await promptAuditAPI.getEvent(id)
    if (current === detailRequest) activeEvent.value = event
  }
  catch (error) { if (current !== detailRequest) return; appStore.showError(errorMessage(error, 'admin.promptAudit.errors.loadDetail')); showEventDetail.value = false }
  finally { if (current === detailRequest) loading.detail = false }
}
function closeEventDetail() { detailRequest++; loading.detail = false; showEventDetail.value = false; activeEvent.value = null }
function requestSingleDelete(id: number) { if (deleteRequest.mode) return; deleteRequest.ids = [id]; deleteRequest.mode = 'single' }
function requestBatchDelete() { if (selectedEventIds.value.length) { if (deleteRequest.mode) return; deleteRequest.ids = [...selectedEventIds.value]; deleteRequest.mode = 'batch' } }
function clearDeleteRequest() { deleteRequest.mode = ''; deleteRequest.ids = [] }
function confirmIDDelete() {
  return confirmIDDeleteAction.run(async (isCurrent) => {
    const mode = deleteRequest.mode
    const ids = [...deleteRequest.ids]
    if (!mode || ids.length === 0) return
    loading.deleting = true
    try {
      const result = mode === 'single' ? await promptAuditAPI.deleteEvent(ids[0]) : await promptAuditAPI.batchDeleteEvents(ids)
      if (!isCurrent()) return
      selectedEventIds.value = selectedEventIds.value.filter(id => !ids.includes(id))
      clearDeleteRequest()
      appStore.showSuccess(t('admin.promptAudit.messages.deleted', { count: result.deleted_events }))
      await Promise.allSettled([loadEvents(), loadRuntime()])
      if (!isCurrent()) return
    } catch (error) { if (isCurrent()) appStore.showError(errorMessage(error, 'admin.promptAudit.errors.delete')) }
    finally { loading.deleting = false }
  })
}
const filterDeleteRevision = ref(0)
function clearDeletePreview() {
  filterDeleteRevision.value++
  deletePreview.value = null
  deletePreviewFilters.value = null
}
function requestFilterDeletePreview() {
  clearDeletePreview()
  showFilterDelete.value = true
}
function closeFilterDelete() {
  if (loading.deleting) return
  resetFilterDelete()
}
function resetFilterDelete() {
  showFilterDelete.value = false
  clearDeletePreview()
}
async function runFilterDeletePreview(value: PromptEventFilters) {
  if (loading.previewing || loading.deleting || !showFilterDelete.value) return
  const revision = filterDeleteRevision.value
  const snapshot = cloneData(value)
  loading.previewing = true
  try {
    const result = await promptAuditAPI.previewDelete(snapshot)
    if (!showFilterDelete.value || revision !== filterDeleteRevision.value) return
    deletePreview.value = result
    deletePreviewFilters.value = snapshot
  } catch (error) {
    if (!showFilterDelete.value || revision !== filterDeleteRevision.value) return
    clearDeletePreview()
    appStore.showError(errorMessage(error, 'admin.promptAudit.errors.previewDelete'))
  } finally { loading.previewing = false }
}
function confirmFilterDelete(filters?: PromptEventFilters) {
  if (loading.deleting || loading.previewing) return
  const criteria = filters ? cloneData(filters) : undefined
  return filterDeleteAction.run(async (isCurrent) => {
    loading.deleting = true
    try {
      let preview = deletePreview.value
      let previewFilters = deletePreviewFilters.value ? cloneData(deletePreviewFilters.value) : null
      // Preserve the existing one-click flow and use the exact captured criteria.
      if ((!preview || !previewFilters) && criteria) {
        preview = await promptAuditAPI.previewDelete(criteria)
        if (!isCurrent()) return
        previewFilters = criteria
      }
      if (!preview || !previewFilters || !isCurrent()) return
      const result = await promptAuditAPI.deleteEventsByFilter(previewFilters, preview)
      if (!isCurrent()) return
      resetFilterDelete()
      appStore.showSuccess(t('admin.promptAudit.messages.deleted', { count: result.deleted_events }))
      await Promise.allSettled([loadEvents(), loadRuntime()])
    } catch (error) {
      if (!isCurrent()) return
      clearDeletePreview()
      appStore.showError(errorMessage(error, 'admin.promptAudit.errors.deleteConfirmation'))
    } finally { loading.deleting = false }
  })
}
const filterDeleteAction = useConfirmedAction(() => ({ active: showFilterDelete.value, identity: filterDeleteRevision.value }))
const filterDeleteSession = useConfirmationContext(() => ({ active: true, identity: activeTab.value }))
watch(filterDeleteSession, resetFilterDelete, { deep: true, flush: 'sync' })

function formatDate(value: string): string { return displayTimestamp(value) }

onMounted(loadInitial)

watch(draft, () => { showBlockingConfirmation.value = false }, { flush: 'sync' })

const blockingConfirmationAction = useConfirmedAction(() => ({ active: showBlockingConfirmation.value, identity: draft.value }))

// Direct confirmations share one execution and stale-context contract.
const confirmIDDeleteAction = useConfirmedAction(() => ({ active: deleteRequest.mode !== '', identity: [deleteRequest.mode, deleteRequest.ids] }))
watch(() => ({ active: deleteRequest.mode !== '', identity: JSON.stringify([deleteRequest.mode, deleteRequest.ids]) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { clearDeleteRequest() } }, { flush: 'sync' })
</script>
