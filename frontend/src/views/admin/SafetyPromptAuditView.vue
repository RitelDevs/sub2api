<template>
  <AppLayout :title="t('admin.safetyPromptAudit.title')">
    <template #actions>
      <RefreshButton :label="t('admin.safetyPromptAudit.refresh')" :disabled="loading || saving" @click="load" />
      <button v-if="!error && view === 'policy'" type="submit" form="safety-policy" class="btn btn-primary" :disabled="loading || saving || !validRetention">{{ saving ? t('admin.safetyPromptAudit.saving') : t('admin.safetyPromptAudit.save') }}</button>
    </template>
    <div class="open-page" data-testid="safety-prompt-audit">
      <div v-if="loading" role="status" class="skeleton h-56"><span class="sr-only">{{ t('admin.safetyPromptAudit.loading') }}</span></div>
      <div v-else-if="error" role="alert" class="card px-5 py-8">
        <p class="text-sm text-[var(--ritel-rose-deep)]">{{ t('admin.safetyPromptAudit.loadFailed') }}</p>
        <button type="button" class="btn btn-secondary btn-md mt-3" @click="load">{{ t('admin.safetyPromptAudit.refresh') }}</button>
      </div>
      <template v-else>
        <SegmentedControl v-model="view" :options="views" :label="t('admin.safetyPromptAudit.title')" test-id-prefix="safety-view" />
        <form v-show="view === 'policy'" id="safety-policy" class="open-section" @submit.prevent="save">
          <AppHeading as="h2" variant="section">{{ t('admin.safetyPromptAudit.module') }}</AppHeading>
          <div class="mt-4 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div class="segmented">
              <label v-for="item in switches" :key="item.key" class="segmented-row cursor-pointer justify-between">
                <span><strong class="block">{{ item.title }}</strong><span class="text-sm text-ink-muted">{{ item.hint }}</span></span>
                <Toggle v-model="form[item.key]" :disabled="saving" :data-testid="item.test" :aria-label="item.title" />
              </label>
            </div>
            <label class="min-w-0">
              <span class="input-label">{{ t('admin.safetyPromptAudit.retentionDays') }}</span>
              <input v-model.number="form.retention_days" required type="number" min="1" max="90" step="1" class="input" :disabled="saving" :aria-invalid="!validRetention" data-testid="safety-prompt-retention" />
              <span class="input-hint" :class="{ 'text-[var(--ritel-orange-deep)]': !validRetention }">{{ t('admin.safetyPromptAudit.retentionHint') }}</span>
            </label>
          </div>
          <p v-if="notice" role="status" class="mt-3 text-sm text-[var(--ritel-leaf-deep)]">{{ notice }}</p>
          <p v-if="saveError" role="alert" class="mt-3 text-sm text-[var(--ritel-rose-deep)]">{{ saveError }}</p>
          <p class="mt-4 text-xs text-ink-muted">{{ t('admin.safetyPromptAudit.scopeNote') }}</p>
          <p v-if="stats" class="mt-2 text-xs" :class="stats.persistent && !stats.warning ? 'text-ink-muted' : 'text-[var(--ritel-orange-deep)]'" data-testid="safety-prompt-storage">
            {{ stats.persistent && !stats.warning ? t('admin.safetyPromptAudit.storageReady', { count: stats.count, limit: stats.limit }) : t('admin.safetyPromptAudit.storageWarning', { warning: stats.warning || '—' }) }}
          </p>
          <p v-if="!form.enabled" class="mt-2 text-xs text-[var(--ritel-orange-deep)]">{{ t('admin.safetyPromptAudit.disabledNotice') }}</p>
        </form>

        <TablePageLayout v-show="view === 'records'">
          <template #filters>
            <FilterBar :active="Number(Boolean(from)) + Number(Boolean(to))" :submittable="false" @reset="clearFilters">
              <input v-model="search" type="search" class="input filter-bar-search" :placeholder="t('admin.safetyPromptAudit.filters.search')" :aria-label="t('admin.safetyPromptAudit.filters.search')" />
              <button type="button" class="chip" :data-on="isToday" :aria-pressed="isToday" @click="isToday ? clearFilters() : setToday()">{{ t('admin.safetyPromptAudit.filters.today') }}</button>
              <template #more>
                <label>{{ t('admin.safetyPromptAudit.filters.from') }}<input v-model="from" type="date" class="input" /></label>
                <label>{{ t('admin.safetyPromptAudit.filters.to') }}<input v-model="to" type="date" class="input" /></label>
              </template>
              <template #tools>
                <button type="button" class="btn btn-secondary" :disabled="!filtered.length" @click="exportJson">{{ t('admin.safetyPromptAudit.exportJson') }}</button>
                <button type="button" class="btn btn-secondary" :disabled="!filtered.length" @click="exportCsv">{{ t('admin.safetyPromptAudit.exportCsv') }}</button>
              </template>
            </FilterBar>
            <p v-if="badRange" role="alert" class="mt-3 text-sm text-[var(--ritel-orange-deep)]">{{ t('admin.safetyPromptAudit.badRange') }}</p>
            <p v-else class="mt-3 text-sm text-ink-muted" data-testid="safety-prompt-count">{{ countText }}</p>
          </template>
          <template #table>
            <div v-if="filtered.length" data-testid="safety-prompt-table">
              <DataTable :columns="columns" :data="filtered" row-key="id" column-order-key="admin-safety-prompt-events">
                <template #cell-time="{ row }"><span class="whitespace-nowrap">{{ formatTime(row.time) }}</span></template>
                <template #cell-model="{ row }">
                  <span class="break-all">{{ row.model || '—' }}</span>
                  <span class="cell-note">{{ t('admin.safetyPromptAudit.upstreamAccount') }} {{ row.upstream_account_id ?? '—' }}</span>
                </template>
                <template #cell-user="{ row }"><span class="break-all">{{ userLabel(row) }}</span></template>
                <template #cell-summary="{ row }"><span class="whitespace-pre-wrap [overflow-wrap:anywhere]">{{ row.summary?.trim() || t('admin.safetyPromptAudit.noSummary') }}</span></template>
                <template #cell-id="{ row }"><span class="break-all">{{ row.id }}</span></template>
                <template #cell-request_id="{ row }"><span class="break-all">{{ row.request_id || '—' }}</span></template>
              </DataTable>
            </div>
            <EmptyState v-else-if="!badRange" data-testid="safety-prompt-empty" icon="shield" :title="t('admin.safetyPromptAudit.empty')" />
          </template>
        </TablePageLayout>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import Toggle from '@/components/common/Toggle.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import DataTable from '@/components/common/DataTable.vue'
import { getSafetyPromptConfig, listSafetyPromptEvents, updateSafetyPromptConfig, type SafetyPromptConfig, type SafetyPromptEvent, type SafetyPromptStats } from '@/api/admin/safetyPrompt'

const { t } = useI18n()
const stats = ref<SafetyPromptStats | null>(null)
const events = ref<SafetyPromptEvent[]>([])
const form = reactive<SafetyPromptConfig>({ enabled: false, signal_enabled: false, retention_days: 30 })
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const saveError = ref('')
const notice = ref('')
const from = ref('')
const to = ref('')
const search = ref('')

const switches = computed(() => [
  { key: 'enabled' as const, title: t('admin.safetyPromptAudit.enabled'), hint: t('admin.safetyPromptAudit.enabledHint'), test: 'safety-prompt-enabled' },
  { key: 'signal_enabled' as const, title: t('admin.safetyPromptAudit.signalEnabled'), hint: t('admin.safetyPromptAudit.signalHint'), test: 'safety-prompt-signal' },
])
const view = ref<'records' | 'policy'>('records')
const views = computed(() => [
  { value: 'records' as const, label: t('admin.safetyPromptAudit.records') },
  { value: 'policy' as const, label: t('admin.safetyPromptAudit.module') },
])
const columns = computed(() => [
  { key: 'time', label: t('admin.safetyPromptAudit.table.time'), width: 190 },
  { key: 'model', label: t('admin.safetyPromptAudit.table.model'), width: 220 },
  { key: 'user', label: t('admin.safetyPromptAudit.table.user'), width: 170 },
  { key: 'summary', label: t('admin.safetyPromptAudit.table.summary') },
  { key: 'id', label: t('admin.safetyPromptAudit.table.id'), primary: false },
  { key: 'request_id', label: t('admin.safetyPromptAudit.requestId'), primary: false },
])
const isToday = computed(() => { const today = dayOf(new Date().toISOString()); return from.value === today && to.value === today })
const validRetention = computed(() => Number.isInteger(form.retention_days) && form.retention_days >= 1 && form.retention_days <= 90)
const badRange = computed(() => Boolean(from.value && to.value && from.value > to.value))
const filtered = computed(() => {
  if (badRange.value) return []
  const query = search.value.trim().toLowerCase()
  return events.value.filter(event => {
    const date = dayOf(event.time)
    if (from.value && date < from.value) return false
    if (to.value && date > to.value) return false
    if (!query) return true
    return [event.id, event.request_id, event.model, event.upstream_account_id, userLabel(event), event.summary]
      .filter(value => value != null)
      .join(' ')
      .toLowerCase()
      .includes(query)
  })
})
const countText = computed(() => t('admin.safetyPromptAudit.count', { shown: filtered.value.length, total: events.value.length }))

async function load(): Promise<void> {
  if (!saving.value) { notice.value = ''; saveError.value = '' }
  loading.value = true
  error.value = ''
  try {
    const [configResult, eventsResult] = await Promise.all([getSafetyPromptConfig(), listSafetyPromptEvents({})])
    stats.value = configResult.stats
    Object.assign(form, configResult.config)
    events.value = eventsResult.events || []
    if (eventsResult.stats) stats.value = eventsResult.stats
  } catch {
    error.value = t('admin.safetyPromptAudit.loadFailed')
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (loading.value || saving.value || !validRetention.value) return
  saving.value = true
  notice.value = ''
  saveError.value = ''
  try {
    const result = await updateSafetyPromptConfig({ enabled: form.enabled, signal_enabled: form.signal_enabled, retention_days: Number(form.retention_days) })
    Object.assign(form, result.config)
    notice.value = t('admin.safetyPromptAudit.saved')
    await load()
  } catch {
    saveError.value = t('admin.safetyPromptAudit.saveFailed')
  } finally {
    saving.value = false
  }
}

function dayOf(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? formatDisplayTimestamp(date) : '—'
}
function userLabel(event: SafetyPromptEvent): string {
  if (event.user_id != null) return `#${event.user_id}`
  if (event.identity && event.identity !== 'unknown') return event.identity
  return t('admin.safetyPromptAudit.unknownUser')
}
function setToday(): void {
  from.value = to.value = dayOf(new Date().toISOString())
  search.value = ''
}
function clearFilters(): void {
  from.value = to.value = search.value = ''
}
function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function exportRows() {
  return filtered.value.map(event => ({
    time: event.time,
    id: event.id,
    request_id: event.request_id ?? '',
    upstream_account_id: event.upstream_account_id ?? '',
    user_id: event.user_id ?? null,
    identity: event.identity ?? 'unknown',
    model: event.model ?? '',
    action: event.action,
    summary: event.summary ?? '',
    request_sha256: event.request_sha256 ?? ''
  }))
}
function exportJson(): void {
  if (!filtered.value.length) return
  download(`safety-injection-audit-${dayOf(new Date().toISOString())}.json`, JSON.stringify({ exported_at: new Date().toISOString(), records: exportRows() }, null, 2), 'application/json')
}
function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  if (/^\s*[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}
function exportCsv(): void {
  if (!filtered.value.length) return
  const rows = exportRows()
  const columns = Object.keys(rows[0]) as (keyof ReturnType<typeof exportRows>[number])[]
  const content = columns.map(csvCell).join(',') + '\r\n' + rows.map(row => columns.map(column => csvCell(row[column])).join(',')).join('\r\n')
  download(`safety-injection-audit-${dayOf(new Date().toISOString())}.csv`, content, 'text/csv;charset=utf-8')
}

onMounted(load)
</script>
