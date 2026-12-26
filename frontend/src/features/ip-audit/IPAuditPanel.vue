<template>
  <section class="space-y-3" data-testid="ip-audit-panel" :aria-busy="loading || releasing">
    <TablePageLayout>
      <template #filters>
        <FilterBar :active="moreActive" :disabled="releasing" @submit="apply" @reset="resetFilters">
          <select v-model="source" class="input" :aria-label="t('ipAudit.source')" :disabled="releasing" data-testid="audit-source" @change="sourceChanged"><option v-for="item in inventory" :key="item.id" :value="item.id">{{ sourceName(item.id) }}</option></select>
          <input v-if="source === 'security_penalty'" v-model="userId" class="input" type="number" min="1" :aria-label="t('ipAudit.explicitUser')" :placeholder="t('ipAudit.explicitUser')" :disabled="releasing" data-testid="audit-user" />
          <input v-else v-model="ip" class="input filter-bar-search" maxlength="80" aria-label="IP / CIDR" placeholder="IP / CIDR" :disabled="releasing || source === 'admin_history'" data-testid="audit-ip" />
          <select v-model="state" class="input" :aria-label="t('ipAudit.state')" :disabled="releasing" data-testid="audit-state" @change="apply"><option value="">{{ t('ipAudit.allStates') }}</option><option v-for="s in states" :key="s" :value="s">{{ label(s) }}</option></select>
          <template #more>
            <label>{{ t('ipAudit.order') }}<select v-model="sort" class="input" :disabled="source === 'admin_history'"><option value="expires_desc">{{ t('ipAudit.expiryDesc') }}</option><option value="expires_asc">{{ t('ipAudit.expiryAsc') }}</option></select></label>
            <label>{{ t('ipAudit.start') }}<input v-model="start" class="input" type="datetime-local" /></label>
            <label>{{ t('ipAudit.end') }}<input v-model="end" class="input" type="datetime-local" /></label>
          </template>
          <template #tools>
            <RefreshButton data-testid="audit-refresh" :spinning="loading" :disabled="loading || releasing" @click="refresh" />
          </template>
        </FilterBar>
      </template>
      <template #table>
        <p v-if="exactSource && !applied.ip" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('ipAudit.exactHint') }}</p>
        <p v-if="source === 'security_penalty'" class="text-sm text-ink-muted">{{ t('ipAudit.penaltyHint') }}</p>
        <p v-if="source === 'admin_history'" class="text-sm text-ink-muted">{{ t('ipAudit.historyHint') }}</p>
        <p v-if="selectedSource && !selectedSource.can_release" class="text-sm text-ink-muted">{{ t('ipAudit.readOnlyHint') }} <a v-if="selectedSource.manage_url" :href="selectedSource.manage_url" class="underline">{{ t('ipAudit.sourceManagement') }}</a></p>
        <p v-if="error" role="alert" class="text-sm text-[var(--ritel-rose-deep)]">{{ error }}</p>
        <p v-if="partial" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('ipAudit.partial') }}</p>
        <DataTable :columns="columns" :data="rows" :loading="loading && !rows.length" row-key="id" column-order-key="admin-ip-audit-records" :row-attrs="() => ({ 'data-testid': 'ip-audit-row' })">
          <template #cell-subject="{ row }"><code class="break-all">{{ row.network || (row.user_id ? `UID ${row.user_id}` : t('ipAudit.unavailable')) }}</code><p v-if="row.actor_id" class="cell-note">{{ t('ipAudit.operator') }} #{{ row.actor_id }}</p></template>
          <template #cell-source="{ row }"><p>{{ sourceName(row.origin_source || row.source) }}</p><p class="cell-note">{{ [label(row.scope), row.manual ? t('ipAudit.manual') : '', label(row.duration || 'unknown')].filter(Boolean).join(' · ') }}</p></template>
          <template #cell-reason="{ row }">{{ label(row.reason) }}</template>
          <template #cell-state="{ row }"><StatusBadge :status="row.state" :tone="stateTone(row.state)" :label="label(row.state)" /><p class="cell-note">{{ [label(row.effective), row.result ? label(row.result) : ''].filter(Boolean).join(' · ') }}</p></template>
          <template #cell-count="{ row }">{{ row.count ?? t('ipAudit.unavailable') }} / {{ row.threshold ?? t('ipAudit.unavailable') }}</template>
          <template #cell-time="{ row }"><p class="whitespace-nowrap">{{ date(row.started_at) }}</p><p class="cell-note whitespace-nowrap">{{ date(row.expires_at) }}</p></template>
          <template #cell-actions="{ row }"><button v-if="row.can_release" type="button" class="btn btn-ghost btn-md" :disabled="releasing || loading || listError" data-testid="release-source" @click.stop="confirmEntry = row">{{ t('ipAudit.release') }}</button><span v-else>{{ t('ipAudit.readOnly') }}</span></template>
          <template #empty><p v-if="!listError" class="p-4 text-sm text-ink-muted">{{ t('ipAudit.empty') }}</p></template>
        </DataTable>
      </template>
      <template #pagination>
        <InfiniteListSentinel data-testid="audit-more" :loading="loading || releasing" :error="listError" :has-more="hasMore" :progress="nextCursor" @load-more="loadMore" @retry="retry" />
      </template>
    </TablePageLayout>
    <details class="card px-6 py-2" data-testid="ip-source-inventory">
      <summary class="font-semibold">{{ t('ipAudit.inventory') }}</summary>
      <div class="space-y-3 pb-4 text-sm">
        <p class="text-ink-muted">{{ t('ipAudit.scopeHint') }}</p>
        <p data-testid="host-disconnected">{{ t('ipAudit.externalHint') }}</p>
        <ul class="segmented">
          <li v-for="item in inventory" :key="item.id" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
            <strong class="mr-auto">{{ sourceName(item.id) }}</strong>
            <span class="text-ink-muted">{{ [item.scope, item.storage, item.enumeration].map(label).join(' · ') }}</span>
            <a v-if="item.manage_url" :href="item.manage_url" class="underline">{{ t('ipAudit.sourceManagement') }}</a>
            <StatusBadge v-else :status="item.can_release ? 'active' : 'readonly'" :tone="item.can_release ? 'success' : 'neutral'" :label="t(item.can_release ? 'ipAudit.sourceManaged' : 'ipAudit.readOnly')" />
          </li>
        </ul>
        <button type="button" class="btn btn-secondary" data-testid="ip-open-settings" @click="$emit('configure')">{{ t('ipAudit.settings') }}</button>
      </div>
    </details>
    <div v-if="confirmEntry" role="region" :aria-label="t('ipAudit.confirmTitle')" class="space-y-3 rounded-[22px] bg-surface-2 p-4" ref="releasePanel" tabindex="-1" data-testid="release-dialog">
      <p>{{ t('ipAudit.confirmTitle') }} · {{ sourceName(confirmEntry.source) }} · <code>{{ confirmEntry.network || `UID ${confirmEntry.user_id}` }}</code></p>
      <p class="text-sm">{{ t(confirmEntry.scope === 'all_user_states' ? 'ipAudit.confirmUserScope' : 'ipAudit.confirmHint') }}</p>
      <label class="block text-sm">{{ t('ipAudit.reason') }}<select v-model="reason" class="input mt-2"><option v-for="r in reasons" :key="r" :value="r">{{ label(r) }}</option></select></label>
      <button type="button" class="btn btn-danger btn-md" :disabled="releasing" data-testid="release-confirm" @click="release">{{ t('ipAudit.confirm') }}</button>
      <button type="button" class="btn btn-secondary btn-md ml-2" :disabled="releasing" @click="confirmEntry = null">{{ t('common.cancel') }}</button>
    </div>
    <div v-if="outcome" role="status" class="space-y-2 rounded-[22px] bg-surface-2 p-4" ref="outcomePanel" tabindex="-1" data-testid="release-outcome">
      <p>{{ t(outcome.readback === 'released' ? 'ipAudit.released' : outcome.readback === 'still_present' ? 'ipAudit.stillRestricted' : 'ipAudit.unverified') }}</p>
      <p>{{ t('ipAudit.notUnrestricted') }}</p>
      <p v-if="outcome.remaining.length">{{ t('ipAudit.remaining') }}: {{ outcome.remaining.map(r => `${sourceName(r.source)} (${r.network})`).join(', ') }}</p>
      <p v-if="outcome.unknown_sources.length">{{ t('ipAudit.unchecked') }}: {{ outcome.unknown_sources.map(sourceName).join(', ') }}</p>
    </div>
  </section>
</template>
<script setup lang="ts">
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import { listIPAudit, releaseIPAudit, type AuditEntry, type AuditQuery, type AuditSource, type ReleaseResult } from './api'
const props = defineProps<{ initialSource?: string }>()
defineEmits<{ configure: [] }>()
const { t, te } = useI18n()
const columns = computed(() => [
  { key: 'subject', minWidth: 150, label: `IP / ${t('ipAudit.subject')}` },
  { key: 'source', weight: 1.4, label: t('ipAudit.source') },
  { key: 'reason', label: t('ipAudit.reason') },
  { key: 'state', weight: 1.4, label: t('ipAudit.state') },
  { key: 'count', width: 116, label: t('ipAudit.count') },
  { key: 'time', width: 172, label: `${t('ipAudit.start')} / ${t('ipAudit.expiry')}` },
  { key: 'actions', width: 132, label: t('common.actions') }
].map(column => ({ ...column, primary: true })))
const sourceName = (id: string) => t(`ipAudit.sources.${id}`)
const label = (value: string) => te(`ipAudit.labels.${value}`) ? t(`ipAudit.labels.${value}`) : value || t('ipAudit.unavailable')
const source = ref(props.initialSource || 'anonymous_api'), ip = ref(''), state = ref(''), sort = ref('expires_desc'), start = ref(''), end = ref(''), userId = ref('')
const inventory = ref<AuditSource[]>([]), rows = ref<AuditEntry[]>([]), hasMore = ref(false), partial = ref(false)
const loading = ref(false), releasing = ref(false), error = ref(''), confirmEntry = ref<AuditEntry | null>(null), outcome = ref<ReleaseResult | null>(null)
const releasePanel = ref<HTMLElement | null>(null)
const outcomePanel = ref<HTMLElement | null>(null)
watch(releasePanel, panel => panel?.focus(), { flush: 'post' })
watch(outcomePanel, panel => panel?.focus(), { flush: 'post' })
const reason = ref('operator_review'), reasons = ['operator_review', 'false_positive', 'configuration_fix', 'support_request']
const stateTone = (value: string) => value === 'active' ? 'orange' : value === 'allowlisted' ? 'success' : 'neutral'
const states = ['active', 'disabled', 'expired', 'observed', 'historical', 'allowlisted']
const applied = ref<AuditQuery>({ source: source.value, cursor: 0, limit: 20 }), nextCursor = ref(0)
const listError = ref(false)
let loadedPages = 0, failedOperation: 'reset' | 'append' | 'refresh' = 'reset'
const selectedSource = computed(() => inventory.value.find(s => s.id === source.value))
const exactSource = computed(() => source.value === 'login_failures' || source.value === 'login_limiter')
let controller: AbortController | undefined, disposed = false
const date = (value: number | null) => value == null ? t('ipAudit.unavailable') : formatDisplayTimestamp(value * 1000)
const timestamp = (value: string) => value ? Math.floor(new Date(value).getTime() / 1000) : undefined
async function load(operation: 'reset' | 'append' | 'refresh' = 'reset') {
  if (operation === 'append' && (loading.value || releasing.value || !hasMore.value || listError.value)) return
  controller?.abort(); const current = new AbortController(); controller = current
  loading.value = true; error.value = ''; listError.value = false; confirmEntry.value = null
  failedOperation = operation
  const pagesToRead = operation === 'refresh' ? Math.max(1, loadedPages) : 1
  let cursor = operation === 'append' ? nextCursor.value : 0
  let nextRows = operation === 'append' ? [...rows.value] : []
  let nextPartial = operation === 'append' && partial.value
  if (operation === 'reset') { rows.value = []; hasMore.value = false; nextCursor.value = 0; loadedPages = 0; partial.value = false }
  try {
    let lastResult: Awaited<ReturnType<typeof listIPAudit>> | undefined
    let readPages = 0
    for (; readPages < pagesToRead;) {
      const result = await listIPAudit({ ...applied.value, cursor }, current.signal)
      if (current.signal.aborted || disposed) return
      if (!Array.isArray(result?.sources) || !Array.isArray(result.items)) throw new Error('Invalid IP audit page')
      const byId = new Map(nextRows.map(row => [row.id, row]))
      for (const row of result.items) byId.set(row.id, row)
      nextRows = [...byId.values()]
      nextPartial = nextPartial || !!result.partial
      // A stalled cursor cannot safely make progress; never loop on the same page.
      lastResult = { ...result, has_more: result.has_more && result.next_cursor !== cursor }
      cursor = result.next_cursor
      readPages++
      if (!lastResult.has_more) break
    }
    if (!lastResult || current.signal.aborted || disposed) return
    rows.value = nextRows; inventory.value = lastResult.sources; hasMore.value = lastResult.has_more
    nextCursor.value = cursor; partial.value = nextPartial
    loadedPages = operation === 'append' ? loadedPages + readPages : readPages
  } catch { if (!current.signal.aborted && !disposed) { error.value = t('ipAudit.loadError'); listError.value = true } }
  finally { if (controller === current && !disposed) loading.value = false }
}
function sourceChanged() { if (releasing.value) return; state.value = ''; ip.value = ''; userId.value = ''; sort.value = 'expires_desc'; outcome.value = null; apply() }
function apply() {
  if (releasing.value) return
  outcome.value = null
  applied.value = { source: source.value, ip: ip.value.trim() || undefined, state: state.value || undefined, sort: sort.value, start: timestamp(start.value), end: timestamp(end.value), user_id: userId.value ? Number(userId.value) : undefined, cursor: 0, limit: 20 }
  void load('reset')
}
const moreActive = computed(() => [sort.value !== 'expires_desc', start.value, end.value].filter(Boolean).length)
function resetFilters() { state.value = ''; ip.value = ''; userId.value = ''; sort.value = 'expires_desc'; start.value = ''; end.value = ''; apply() }
function refresh() { if (!releasing.value) void load('refresh') }
function loadMore() { void load('append') }
function retry() { if (!loading.value && !releasing.value) { listError.value = false; void load(failedOperation) } }
async function release() {
  const entry = confirmEntry.value; if (!entry || releasing.value) return
  controller?.abort()
  releasing.value = true; error.value = ''; outcome.value = null
  try {
    const result = await releaseIPAudit(entry, reason.value)
    if (disposed) return
    outcome.value = result; confirmEntry.value = null
    await load('refresh')
  } catch {
    if (!disposed) { await load('refresh'); error.value = t('ipAudit.releaseError'); confirmEntry.value = null }
  }
  finally { if (!disposed) releasing.value = false }
}
onMounted(() => { void load() })
onUnmounted(() => { disposed = true; controller?.abort() })
</script>
