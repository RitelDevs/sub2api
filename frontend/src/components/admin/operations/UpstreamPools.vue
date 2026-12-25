<template>
  <component :is="inDialog ? 'div' : 'details'" ref="panel" data-testid="upstream-pools" :open="!inDialog && open" :class="inDialog ? 'min-w-0' : 'card px-5'"
    @toggle="onToggle">
    <summary v-if="!inDialog" class="py-3 font-medium">
      {{ t('upstreamPools.upstreamAccountsAndSharedConcurrency') }}
      <UpstreamPoolNotice v-if="userId" :user-id="userId" />
    </summary>
    <div v-if="visited" class="min-w-0 space-y-4 pb-4 [overflow-wrap:anywhere]">
      <div class="flex flex-wrap items-center gap-3">
        <UpstreamPoolNotice v-if="inDialog && userId" :user-id="userId" />
        <p class="min-w-0 flex-1 basis-64 text-sm text-ink-muted">{{ t('upstreamPools.explicitlyBindLinesSharingOne') }}</p>
        <template v-if="!editing">
          <RefreshButton :label="t('upstreamPools.refresh')" :spinning="loading" :disabled="busy" @click="load" />
          <button type="button" class="btn btn-tonal" :disabled="busy" @click="begin(emptyPool())">{{ t('upstreamPools.newUpstreamAccount') }}</button>
        </template>
      </div>
      <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-[var(--ritel-danger)]">
        {{ error }}
        <button v-if="!editing" type="button" class="btn btn-secondary" :disabled="busy" @click="load">{{ t('common.retry') }}</button>
      </div>
      <p v-if="notice" role="status" class="text-[var(--ritel-leaf-deep)]">{{ notice }}</p>
      <UpstreamPoolEditor v-if="editing" ref="editor" :key="editing.key" :initial="editing.pool" :initial-groups="editing.groups"
        :local-groups="localGroups" @saved="saved" @cancel="editing = undefined" />
      <div v-else-if="loading && !pools.length" class="skeleton h-32" role="status" :aria-label="t('common.loading')" />
      <EmptyState v-else-if="!filteredPools.length && !error" :title="t('common.noData')" />
      <template v-else>
        <section v-for="{ pool, lines } in filteredPools" :key="pool.id" class="min-w-0 space-y-3 pt-2">
          <header class="flex flex-wrap items-center gap-3">
            <div class="min-w-0 flex-1 basis-48">
              <AppHeading as="h3" variant="subsection">{{ pool.name }} #{{ pool.id }}</AppHeading>
              <p class="cell-note">{{ pool.kind }} · {{ pool.base_url }}</p>
            </div>
            <span class="text-sm tabular-nums">{{ t('upstreamPools.parentUsage') }} {{ pool.in_use ?? '—' }} / {{ pool.concurrency }}</span>
            <StatusBadge v-if="pool.cost_first" status="info" tone="info" :label="t('upstreamPools.costFirst')" />
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-secondary" :disabled="busy" @click="begin(pool)">{{ t('upstreamPools.edit') }}</button>
              <button type="button" class="btn btn-secondary" :disabled="busy" @click="sync(pool.id)">{{ t('upstreamPools.syncPricing') }}</button>
            </div>
          </header>
          <DataTable v-if="lines.length" :columns="columns" :data="lines" row-key="account_id" :expand-row-key="accountId">
            <template #cell-name="{ row }">
              <strong>{{ row.name }} #{{ row.account_id }}</strong>
              <p class="cell-note">{{ row.platform }} · {{ row.remote_group || '—' }}</p>
            </template>
            <template #cell-channel="{ row }">
              {{ channelBindings[row.account_id]?.channel?.name || '—' }}
              <p class="cell-note">{{ groupNames(row.group_ids) }}</p>
            </template>
            <template #cell-concurrency="{ row }">
              {{ row.in_use ?? '—' }} / {{ row.concurrency }}
              <p v-if="row.health" class="cell-note">
                <StatusBadge :status="row.health.isolated ? 'warning' : row.health.status"
                  :label="row.health.isolated ? t('upstreamPools.isolated') : row.health.status || '—'" />
              </p>
            </template>
            <template #cell-rate="{ row }">
              {{ row.observed_rate ?? '—' }}
              <p class="cell-note">{{ row.sync_status || '—' }}</p>
            </template>
            <template #cell-actions="{ row }">
              <div class="flex flex-wrap items-center gap-1">
                <RouterLink v-if="route?.path !== '/admin/channel-config'" class="btn btn-ghost btn-sm"
                  :to="{ path: '/admin/channel-config', query: { panel: 'accounts', ...lineScope(pool, row) } }">{{ t('upstreamPools.channelConfig') }}</RouterLink>
                <RouterLink class="btn btn-ghost btn-sm" :to="{ path: '/admin/account-quality', query: lineScope(pool, row) }">{{ t('upstreamPools.qualityOperations') }}</RouterLink>
                <button v-if="row.platform === 'openai' && row.can_probe !== false" type="button" class="btn btn-ghost btn-sm"
                  :disabled="busy" @click="check(pool, row, 'probe')">{{ t('upstreamPools.runComparisonPaid') }}</button>
                <button v-if="['openai', 'anthropic'].includes(row.platform) && row.can_trace !== false" type="button" class="btn btn-ghost btn-sm"
                  :disabled="busy" @click="check(pool, row, 'trace')">{{ t('upstreamPools.runFingerprintPaid') }}</button>
                <button v-if="row.health?.isolated" type="button" class="btn btn-danger btn-sm" :disabled="busy"
                  @click="check(pool, row, 'release')">{{ t('upstreamPools.releaseRuleIsolation') }}</button>
              </div>
            </template>
            <template #row-details="{ row, columns: hiddenColumns, renderCell }">
              <dl class="table-details-grid">
                <div v-for="column in hiddenColumns" :key="column.key">
                  <dt>{{ column.label }}</dt><dd><CellContent :content="renderCell(column)" /></dd>
                </div>
                <div><dt>{{ t('upstreamPools.remoteGroupHint') }}</dt><dd>{{ row.remote_group || '—' }} <span v-if="row.remote_id">#{{ row.remote_id }}</span> <span v-if="row.default_group">{{ t('upstreamPools.defaultGroup') }}</span></dd></div>
                <div><dt>{{ t('upstreamPools.localGroups') }}</dt><dd>{{ groupNames(row.group_ids) }}</dd></div>
                <div><dt>{{ t('upstreamPools.remoteDescription') }}</dt><dd>{{ row.remote_description || '—' }}</dd></div>
                <div v-if="row.rate_source"><dt>{{ t('upstreamPools.observedQuote') }}</dt><dd>{{ row.rate_source }} · {{ formatTimestamp(row.rate_at) }}</dd></div>
                <div><dt>{{ t('upstreamPools.todayRequests') }}</dt><dd>{{ row.health?.requests_today ?? '—' }}</dd></div>
                <div><dt>{{ t('upstreamPools.checkedAt') }}</dt><dd>{{ formatTimestamp(row.health?.checked_at) || '—' }}</dd></div>
                <div><dt>{{ t('upstreamPools.nextCheck') }}</dt><dd>{{ formatTimestamp(row.health?.next_at) || '—' }}</dd></div>
                <div><dt>{{ t('upstreamPools.healthFailures') }}</dt><dd>{{ row.health?.failures ?? '—' }} / {{ row.health?.passes ?? '—' }}</dd></div>
                <div><dt>{{ t('upstreamPools.traceResult') }}</dt><dd>{{ row.health?.trace || '—' }}</dd></div>
              </dl>
              <p v-if="row.health?.detail" class="text-sm text-ink-muted">{{ row.health.detail }}</p>
              <p v-if="row.platform !== 'openai'" class="text-sm text-ink-muted">{{ t('upstreamPools.qualityActionUnsupported') }}</p>
              <p v-for="group in row.observed_groups" :key="group.id">{{ group.name }} #{{ group.id }} · {{ group.platform }} · {{ group.status }} · ×{{ group.rate }}</p>
              <details v-if="row.observed_models?.length">
                <summary>{{ t('upstreamPools.advertisedModels') }} ({{ row.observed_models.length }})</summary>
                <p>{{ row.observed_models.join(', ') }}</p>
              </details>
              <details v-if="row.health?.history?.length">
                <summary>{{ t('upstreamPools.healthHistory') }}</summary>
                <p v-for="entry in row.health.history" :key="entry.at + entry.status">{{ formatTimestamp(entry.at) }} · {{ entry.status }} · {{ entry.detail }}</p>
              </details>
              <details v-if="row.sync_history?.length">
                <summary>{{ t('upstreamPools.syncHistory') }}</summary>
                <p v-for="entry in row.sync_history" :key="entry.at">{{ formatTimestamp(entry.at) }} · {{ entry.status }} · {{ entry.detail }}</p>
              </details>
            </template>
          </DataTable>
          <PoolPreview :pool="pool" :busy="busy" :key="scope" />
        </section>
      </template>
    </div>
    <ConfirmationPrompt v-if="confirmation.show.value" :confirmation="confirmation" />
  </component>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, type VNodeChild } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import type { ChannelBinding } from '@/api/admin/upstreamChannels'
import UpstreamPoolNotice from '@/components/account/UpstreamPoolNotice.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { objectQueryId } from '@/views/admin/objectContext'
import PoolPreview from './upstreamPools/PoolPreview.vue'
import UpstreamPoolEditor from './upstreamPools/UpstreamPoolEditor.vue'
import { client, emptyPool, endpoint, type ImportSeed, type Line, type Pool } from './upstreamPools/poolDraft'

const CellContent = (props: { content: VNodeChild }) => props.content
const props = defineProps<{ userId?: number | null; inDialog?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const route = useRoute()
const panel = ref<HTMLElement>()
const editor = ref<InstanceType<typeof UpstreamPoolEditor>>()
const open = ref(false)
const visited = ref(false)
const loading = ref(false)
const writing = ref(false)
const busy = computed(() => loading.value || writing.value)
const pools = shallowRef<Pool[]>([])
const channelBindings = shallowRef<Record<number, ChannelBinding>>({})
const localGroups = shallowRef<{id: number; name: string}[]>([])
const editing = shallowRef<{ pool: Pool; groups: number[]; key: number }>()
const error = ref('')
const notice = ref('')
const accountId = computed(() => objectQueryId(route?.query?.account_id))
const channelId = computed(() => objectQueryId(route?.query?.channel_id))
const poolId = computed(() => objectQueryId(route?.query?.pool_id))
const scope = computed(() => JSON.stringify([props.userId, poolId.value, accountId.value, channelId.value]))
const columns = computed(() => [
  { key: 'name', label: t('upstreamPools.name'), weight: 1.3 },
  { key: 'channel', label: t('upstreamPools.channelConfig') },
  { key: 'concurrency', label: t('upstreamPools.lineConcurrency') },
  { key: 'rate', label: t('upstreamPools.observedRate') },
  { key: 'actions', label: t('common.actions'), width: 330 },
])
const filteredPools = computed(() => pools.value.flatMap(pool => {
  if (poolId.value && pool.id !== poolId.value) return []
  const lines = (pool.lines ?? []).filter(line => (!accountId.value || line.account_id === accountId.value) &&
    (!channelId.value || channelBindings.value[line.account_id]?.channel_id === channelId.value))
  // Edit the full pool even when the route shows a single line.
  return lines.length || (!accountId.value && !channelId.value) ? [{ pool, lines }] : []
}))
function lineScope(pool: Pool, line: Line) {
  return { channel_id: String(channelBindings.value[line.account_id]?.channel_id || 0), account_id: String(line.account_id), pool_id: String(pool.id) }
}
const groupMap = computed(() => new Map(localGroups.value.map(group => [group.id, group.name])))
function groupNames(ids?: number[]) {
  return ids?.map(id => groupMap.value.get(id) || `#${id}`).join(', ') || '—'
}

let request = 0, editKey = 0
async function load() {
  const current = ++request
  loading.value = true
  error.value = ''
  try {
    const api = await client()
    if (current !== request) return
    const poolsRequest = api.get<{ items: Pool[]; bindings?: Record<number, ChannelBinding> }>(endpoint)
    void api.get('/admin/groups/all').then(({ data }) => {
      if (current === request && Array.isArray(data)) localGroups.value = data
    }).catch(() => { /* Group IDs remain available when the directory is offline. */ })
    const { data } = await poolsRequest
    if (current !== request) return
    pools.value = data.items ?? []
    channelBindings.value = data.bindings ?? {}
  } catch (e) {
    if (current === request) error.value = extractApiErrorMessage(e, t('common.error'))
  } finally { if (current === request) loading.value = false }
}
function visit() {
  if (visited.value) return
  visited.value = true
  void load()
}
function onToggle(event: Event) {
  if (props.inDialog || event.target !== panel.value) return
  open.value = (event.target as HTMLDetailsElement).open
  if (open.value) visit()
}
watch(() => props.userId, () => {
  request++
  pools.value = []
  localGroups.value = []
  channelBindings.value = {}
  editing.value = undefined
  notice.value = error.value = ''
  visited.value = loading.value = writing.value = false
  if (open.value && props.userId) visit()
}, { flush: 'sync' })
watch([accountId, poolId, () => props.inDialog], () => {
  if (!accountId.value && !poolId.value && !props.inDialog) return
  open.value = true
  visit()
}, { immediate: true })
onBeforeUnmount(() => { request++ })

function begin(pool: Pool, groups: number[] = []) {
  editing.value = { pool, groups, key: ++editKey }
  notice.value = ''
  open.value = true
  visit()
  void nextTick(() => panel.value?.querySelector('form')?.scrollIntoView?.({ block: 'start' }))
}
function startImport(seed: ImportSeed) {
  // The create-account host needs a synchronous decision before closing its own draft.
  if (writing.value || editor.value?.busy || (editing.value && !window.confirm(t('upstreamPools.replaceDraft')))) return false
  begin(emptyPool(seed), [...seed.groups])
  return true
}
defineExpose({ startImport })
function saved() {
  editing.value = undefined
  notice.value = t('upstreamPools.saved')
  emit('changed')
  void load()
}
const confirmation = useConfirmation(() => ({ active: open.value, identity: scope.value }))
async function perform(path: string, payload: Record<string, unknown>) {
  if (busy.value) return
  const current = ++request
  writing.value = true
  error.value = notice.value = ''
  try {
    const api = await client()
    if (current !== request) return
    await api.post(path, payload, { timeout: 180000 })
    if (current !== request) return
    writing.value = false
    emit('changed')
    void load()
  } catch (e) {
    if (current === request) error.value = extractApiErrorMessage(e, t('common.error'))
  } finally { if (current === request) writing.value = false }
}
function sync(id: number) { return perform(`${endpoint}/${id}/sync`, {}) }
function check(pool: Pool, line: Line, action: 'probe' | 'trace' | 'release') {
  const release = action === 'release'
  const label = release ? 'releaseRuleIsolation' : action === 'probe' ? 'runComparisonPaid' : 'runFingerprintPaid'
  return confirmation.run({
    title: `${line.name} #${line.account_id}`,
    message: t(release ? 'upstreamPools.releaseThisRuleIsolation' : 'upstreamPools.thisCheckIncursUpstreamCosts'),
    confirmText: t(`upstreamPools.${label}`), danger: true,
  }, () => perform(`${endpoint}/${pool.id}/check`, { account_id: line.account_id, action }))
}
</script>
