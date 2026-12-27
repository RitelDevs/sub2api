<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import UpstreamPools from '@/components/admin/operations/UpstreamPools.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Select from '@/components/common/Select.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import PriorityConfigForm from '@/features/priority-scheduling/PriorityConfigForm.vue'
import PriorityLatencyPanel from '@/features/priority-scheduling/PriorityLatencyPanel.vue'
import PriorityRecomputeDiff from '@/features/priority-scheduling/PriorityRecomputeDiff.vue'
import PriorityStickyPanel from '@/features/priority-scheduling/PriorityStickyPanel.vue'
import { usePriorityActions } from '@/features/priority-scheduling/usePriorityActions'
import { matrixKey, usePriorityAnalysis } from '@/features/priority-scheduling/usePriorityAnalysis'
import { usePriorityConfig } from '@/features/priority-scheduling/usePriorityConfig'
import PriorityAccountMatrix from './PriorityAccountMatrix.vue'
import { objectQueryId } from './objectContext'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const adminId = computed(() => auth.user?.role === 'admin' && !auth.isObserver ? auth.user.id : undefined)
const contextAccountId = computed(() => objectQueryId(route.query.account_id))
const view = ref<'candidates' | 'configuration' | 'sticky'>('candidates')
const viewOptions = computed(() => [
  { value: 'candidates', label: t('priorityScheduling.filters.candidates') },
  { value: 'configuration', label: t('priorityScheduling.reading.configuration') },
  { value: 'sticky', label: t('priorityScheduling.sticky.title') },
] as const)

const config = usePriorityConfig()
const { draft, loading, saving, error, saved, pendingReadback } = config
const analysis = usePriorityAnalysis((): boolean => recomputing.value || busy.value || confirmation.show.value)
const {
  initialized, selectedGroup, selectedModel, financeMinutes, autoRefresh, windowOptions, groupNames,
  groupName, modelOptions, groupOptions, catalogLoading, catalogError, refreshing, matrices, failedGroups,
} = analysis
const snapshot = computed(() => matrices.value[0]?.snapshot)
const accountNames = computed(() => new Map(matrices.value.flatMap(entry =>
  entry.snapshot.candidates.map(row => [row.account_id, row.account_name] as const)
)))
const actions = usePriorityActions(adminId, accountNames)
const {
  result, changes, recomputing, recomputeError, recompute, canClearChanges, stickyGroup,
  bindings, stickyLoading, stickyError, stickyNotice, busy, confirmation,
} = actions

async function load() {
  if (!adminId.value) return
  const retryingSave = !!pendingReadback.value
  const initial = await config.load()
  if (initial === undefined || !adminId.value) return
  if ((initialized.value || retryingSave) && initial) {
    actions.invalidateReview()
    analysis.applySaved(initial)
    return
  }
  stickyGroup.value = initial?.group_ids?.[0] ?? 2
  await analysis.initialize(initial)
  if (view.value === 'sticky' && initialized.value && !bindings.value) void actions.loadSticky()
}
async function save() {
  if (!adminId.value || !initialized.value) return
  const next = await config.save()
  if (!next || !adminId.value) return
  actions.invalidateReview()
  analysis.applySaved(next)
}
function refresh() {
  actions.invalidateReview()
  return analysis.refresh()
}
async function clearDisplayed(accountId?: number) {
  if (await actions.clearDisplayed(accountId)) await refresh()
}
async function clearChanged() {
  if (await actions.clearChanged()) await refresh()
}
function reset() {
  config.reset()
  analysis.reset()
  actions.reset()
  view.value = 'candidates'
}
watch([selectedModel, selectedGroup, financeMinutes, contextAccountId], actions.invalidateReview, { flush: 'sync' })
watch(pendingReadback, submitted => {
  if (!submitted) return
  actions.invalidateReview()
  analysis.pauseForReadback(submitted.performance_scope)
}, { flush: 'sync' })
watch(view, current => {
  if (current === 'sticky' && initialized.value && !bindings.value && !busy.value) void actions.loadSticky()
})
watch(adminId, id => {
  reset()
  if (id) void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <AppLayout :title="t('priorityScheduling.title')">
    <template #actions>
      <button v-if="adminId && view === 'candidates'" type="button" class="btn btn-secondary" data-testid="recompute"
        :disabled="!initialized || recomputing || busy" @click="recompute">
        {{ t(recomputing ? 'priorityScheduling.recompute.running' : 'priorityScheduling.filters.recomputeLatest') }}
      </button>
    </template>
    <div v-if="adminId" :key="adminId" class="open-page [overflow-wrap:anywhere]">
      <ConfirmationPrompt :confirmation="confirmation">
        <p class="text-sm text-muted">{{ t('priorityScheduling.sticky.hint') }}</p>
      </ConfirmationPrompt>
      <ConsoleObjectLinks v-if="contextAccountId" kind="account" :id="contextAccountId" context />
      <SegmentedControl v-model="view" :options="viewOptions" :label="t('priorityScheduling.title')" test-id-prefix="priority-view" />
      <LoadingSpinner v-if="loading && !draft" class="mx-auto my-8" />
      <PriorityConfigForm v-if="draft" v-show="view === 'configuration'" v-model="draft" :group-names="groupNames"
        :user-id="adminId" :saving="saving" @save="save">
        <template #actions>
          <button v-if="!pendingReadback || saving" class="btn btn-primary" type="submit" :disabled="!initialized">
            {{ t(saving ? 'priorityScheduling.saving' : 'priorityScheduling.save') }}
          </button>
          <span v-if="saved" role="status" class="text-sm text-[var(--ritel-leaf-deep)]">{{ t('priorityScheduling.saved') }}</span>
          <LoadingSpinner v-else-if="loading" />
          <div v-else-if="error && view === 'configuration'" role="alert" class="flex items-center gap-3 text-sm text-[var(--ritel-danger)]">
            <button v-if="pendingReadback" type="button" class="btn btn-secondary shrink-0" @click="load">{{ t('priorityScheduling.retry') }}</button>
            <span>{{ t(error) }}</span>
          </div>
        </template>
      </PriorityConfigForm>
      <div v-if="error && (!draft || view !== 'configuration')" role="alert" class="text-[var(--ritel-danger)]">
        {{ t(error) }}
        <button v-if="!draft || pendingReadback" type="button" class="btn btn-secondary" @click="load">{{ t('priorityScheduling.retry') }}</button>
      </div>
      <div v-show="view === 'candidates'" class="open-page">
        <UpstreamPools :user-id="adminId" @changed="refresh" />
        <div v-if="recomputeError" role="alert" class="text-[var(--ritel-danger)]">
          {{ t(recomputeError) }}
          <button type="button" class="btn btn-secondary" :disabled="recomputing || busy" @click="recompute">{{ t('priorityScheduling.retry') }}</button>
        </div>
        <p v-if="stickyNotice" role="status" class="text-[var(--ritel-leaf-deep)]">{{ stickyNotice }}</p>
        <p v-if="result && stickyError" role="alert" class="text-[var(--ritel-danger)]">{{ t(stickyError) }}</p>
        <PriorityRecomputeDiff v-if="result" :before="result.before" :changes="changes" :can-clear="canClearChanges"
          :busy="busy" @clear="clearChanged" />
        <TablePageLayout>
          <template #filters>
            <FilterBar data-testid="priority-filters" @submit="refresh">
              <Select v-model="selectedModel" class="select" data-testid="priority-model-filter" :disabled="!initialized"
                :options="modelOptions" searchable creatable :aria-label="t('priorityScheduling.model')" />
              <Select v-model="selectedGroup" class="select" data-testid="priority-group-filter" :disabled="!initialized"
                :options="groupOptions" searchable :aria-label="t('priorityScheduling.group')" />
              <select id="priority-profit-window" v-model.number="financeMinutes" class="input" data-testid="latency-window"
                :disabled="!initialized" :aria-label="t('priorityScheduling.window_minutes')">
                <option v-for="minutes in windowOptions" :key="minutes" :value="minutes">{{ minutes }} {{ t('common.minutes') }}</option>
              </select>
              <SwitchField v-model="autoRefresh" class="text-sm" data-testid="auto-refresh" :label="t('priorityScheduling.dashboard.auto')" />
              <template #tools>
                <RefreshButton :label="t('priorityScheduling.refresh')" :spinning="refreshing || catalogLoading"
                  :disabled="!initialized || refreshing || catalogLoading" data-testid="latency-refresh" @click="refresh" />
              </template>
            </FilterBar>
          </template>
          <template #table>
            <div class="open-page">
              <div v-if="catalogError || failedGroups.length" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-[var(--ritel-danger)]">
                <span v-if="catalogError">{{ t('priorityScheduling.filters.catalogError') }}</span>
                <span v-for="id in failedGroups" :key="id">{{ groupName(id) }} · {{ t('priorityScheduling.error') }}</span>
                <button type="button" class="btn btn-secondary" :disabled="refreshing || catalogLoading" @click="refresh">{{ t('priorityScheduling.retry') }}</button>
              </div>
              <div v-if="!loading && !pendingReadback && !snapshot && !failedGroups.length && !catalogError" data-testid="snapshot-initial-state">
                <LoadingSpinner v-if="!initialized || refreshing" class="mx-auto my-8" />
                <EmptyState v-else :title="t('priorityScheduling.filters.choose')" />
              </div>
              <PriorityAccountMatrix v-for="entry in matrices" :key="matrixKey(entry.snapshot)" :snapshot="entry.snapshot"
                :group-name="groupName(entry.snapshot.group_id)" :multiple="matrices.length > 1" :snapshot-error="entry.stale"
                :refreshing="refreshing" :account-id="contextAccountId" />
            </div>
          </template>
        </TablePageLayout>
        <PriorityLatencyPanel :minutes="financeMinutes" :group-name="groupName" />
      </div>
      <PriorityStickyPanel v-show="view === 'sticky'" v-model="stickyGroup" :bindings="bindings" :account-names="accountNames"
        :busy="busy" :loading="stickyLoading" :error="stickyError" :notice="stickyNotice" @refresh="actions.loadSticky()" @clear="clearDisplayed" />
    </div>
  </AppLayout>
</template>
