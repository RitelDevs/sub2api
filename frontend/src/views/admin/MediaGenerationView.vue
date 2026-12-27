<template>
  <AppLayout>
    <template #actions>
      <button class="btn btn-secondary" data-testid="create-video-account" @click="openCreate('video')">{{ t('mediaGeneration.addVideo') }}</button>
      <button class="btn btn-primary" data-testid="create-image-account" @click="openCreate('image')">{{ t('mediaGeneration.addImage') }}</button>
    </template>
    <div class="open-page" data-testid="media-workspace">
      <SegmentedControl v-model="panel" :options="sections" :label="t('mediaGeneration.sections')">
        <template #default="{ option }"><span :data-testid="`media-tab-${option.value}`">{{ option.label }}</span></template>
      </SegmentedControl>
      <p v-if="error" role="alert" class="card card-tone-orange p-4">{{ error }}</p>
      <TablePageLayout>
        <template #filters>
          <FilterBar>
            <SearchInput v-model="search" class="filter-bar-search" :debounce-ms="0" :label="t('mediaGeneration.search')" :placeholder="t('mediaGeneration.search')" />
            <select v-model="kind" class="input" data-testid="media-kind" :aria-label="t('mediaGeneration.kind')">
              <option value="all">{{ t('mediaGeneration.allMedia') }}</option>
              <option value="image">{{ t('mediaGeneration.image') }}</option>
              <option value="video">{{ t('mediaGeneration.video') }}</option>
            </select>
            <select v-if="panel !== 'pricing'" v-model="platform" class="input" :aria-label="t('mediaGeneration.protocol')">
              <option value="">{{ t('mediaGeneration.allProtocols') }}</option>
              <option v-for="option in protocols" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
            <template #tools>
              <template v-if="panel === 'groups'">
                <RouterLink class="btn btn-secondary" to="/admin/groups?create_media=image">{{ t('mediaGeneration.addImageGroup') }}</RouterLink>
                <RouterLink class="btn btn-secondary" to="/admin/groups?create_media=video">{{ t('mediaGeneration.addVideoGroup') }}</RouterLink>
              </template>
              <template v-else-if="panel === 'pricing'">
                <RouterLink class="btn btn-secondary" to="/admin/channels/pricing">{{ t('mediaGeneration.channelEditor') }}</RouterLink>
                <RouterLink class="btn btn-secondary" to="/admin/groups">{{ t('mediaGeneration.groupEditor') }}</RouterLink>
              </template>
              <RefreshButton :label="t('common.refresh')" :spinning="loading" :disabled="loading" @click="loadInventory" />
            </template>
          </FilterBar>
          <p v-if="panel === 'pricing'" class="mt-3 text-sm text-ink-muted">{{ t('mediaGeneration.pricingHint') }}</p>
        </template>
        <template #table>
      <DataTable v-if="panel === 'accounts'" key="accounts" :columns="accountColumns" :data="pagedAccounts" :loading="loading">
        <template #cell-name="{ row }"><span class="font-medium">{{ row.name }}</span><span class="cell-note">#{{ row.id }}</span></template>
        <template #cell-platform="{ value }">{{ platformDisplayName(value) }}</template>
        <template #cell-media="{ row }">{{ kindsLabel(accountMediaKinds(row)) }}</template>
        <template #cell-status="{ row }"><StatusBadge :status="row.status" :label="t(`admin.accounts.status.${row.status}`)" /><span class="cell-note">{{ t(row.schedulable ? 'mediaGeneration.schedulingOn' : 'mediaGeneration.schedulingOff') }}</span></template>
        <template #cell-group_ids="{ row }">{{ (row.group_ids ?? []).map((id: number) => groupNames.get(id) ?? `#${id}`).join(' / ') || '—' }}</template>
        <template #cell-actions="{ row }"><button class="btn btn-ghost btn-sm" @click="openEdit(row.id)">{{ t('common.edit') }}</button></template>
      </DataTable>

        <DataTable v-else-if="panel === 'groups'" key="groups" :columns="groupColumns" :data="pagedGroups" :loading="loading">
          <template #cell-platform="{ value }">{{ platformDisplayName(value) }}</template>
          <template #cell-media="{ row }">{{ kindsLabel(groupMediaKinds(row, accounts, channels)) }}</template>
          <template #cell-allow_image_generation="{ value }">{{ t(value ? 'mediaGeneration.permissionOn' : 'mediaGeneration.permissionOff') }}</template>
          <template #cell-rate_multiplier="{ row }">
            {{ t('mediaGeneration.image') }} ×{{ row.image_rate_independent ? row.image_rate_multiplier : row.rate_multiplier }} /
            {{ t('mediaGeneration.video') }} ×{{ row.video_rate_independent ? row.video_rate_multiplier : row.rate_multiplier }}
          </template>
          <template #cell-actions="{ row }"><RouterLink class="btn btn-ghost btn-sm" :to="{ path: '/admin/groups', query: { edit: row.id } }">{{ t('mediaGeneration.editGroup') }}</RouterLink></template>
        </DataTable>
        <DataTable v-else key="pricing" :columns="priceColumns" :data="pagedPrices" :loading="loading">
          <template #cell-sourceName="{ row }">{{ t(`mediaGeneration.source.${row.source}`) }} · {{ row.sourceName }}</template>
          <template #cell-tier="{ value }">{{ value || '—' }}</template>
          <template #cell-mode="{ row }">{{ modeLabel(row.mode) }}</template>
          <template #cell-price="{ row }">{{ row.price == null ? '—' : row.price }}</template>
          <template #cell-actions="{ row }"><button v-if="row.mode !== 'token'" class="btn btn-ghost btn-sm" @click="openPrice(row)">{{ t('common.edit') }}</button><span v-else class="text-sm text-ink-muted">{{ t('mediaGeneration.fullEditor') }}</span></template>
        </DataTable>
        </template>
        <template v-if="filteredCount > pageSize" #pagination><Pagination :page="page" :page-size="pageSize" :total="filteredCount" :show-page-size-selector="false" @update:page="page = $event" /></template>
      </TablePageLayout>
      <p v-if="!loading && !error" class="text-sm text-ink-muted">{{ t('mediaGeneration.snapshot', { time: observedAt, accounts: accounts.length }) }}</p>
    </div>

    <CreateAccountModal v-if="createMounted" :show="showCreate" :media-kind="createKind" :proxies="proxies" :proxies-loading="proxiesLoading" :proxies-load-error="proxiesError" :groups="groups" @retry-proxies="loadProxies" @close="showCreate = false" @created="accountSaved" />
    <EditAccountModal v-if="editMounted" :show="showEdit" :account="editingAccount" :proxies="proxies" :proxies-loading="proxiesLoading" :proxies-load-error="proxiesError" :groups="groups" @retry-proxies="loadProxies" @close="showEdit = false" @updated="accountSaved" />
    <BaseDialog :show="editingPrice !== null" :title="t('mediaGeneration.editPrice')" @close="closePrice">
      <form v-if="editingPrice" class="space-y-4" data-testid="media-price-form" @submit.prevent="savePrice">
        <p class="break-all font-medium">{{ [editingPrice.row.sourceName, editingPrice.row.model, editingPrice.row.tier].filter(Boolean).join(' · ') }}</p>
        <p class="text-sm text-ink-muted">{{ t('mediaGeneration.sharedRuleHint') }}</p>
        <p v-if="sharedModels" class="break-words text-sm">{{ sharedModels }}</p>
        <label class="block text-sm">{{ t('mediaGeneration.basePrice') }} · {{ modeLabel(editingPrice.row.mode) }}
          <input v-model="priceDraft" required type="number" min="0" step="any" class="input mt-1" data-testid="media-price-input" :disabled="saving || writeUncertain" />
        </label>
        <p v-if="priceError" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ priceError }}</p>
        <button class="btn btn-primary" :disabled="saving || writeUncertain">{{ t('common.save') }}</button>
      </form>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Pagination from '@/components/common/Pagination.vue'
import type { Column } from '@/components/common/types'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import { platformDisplayName } from '@/constants/platformCatalog'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import type { Account, AccountListItem, AdminGroup, Proxy } from '@/types'
import { accountMediaKinds, collectMediaInventoryPages, groupMediaKinds, mediaPricePatch, mediaPriceRows, type MediaFilter, type MediaKind, type MediaPriceRow } from './mediaInventory'

const CreateAccountModal = defineAsyncComponent(() => import('@/components/account/CreateAccountModal.vue').then(module => module.default))
const EditAccountModal = defineAsyncComponent(() => import('@/components/account/EditAccountModal.vue').then(module => module.default))
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const tabs = ['accounts', 'groups', 'pricing'] as const
type Panel = typeof tabs[number]
const sections = computed(() => tabs.map(value => ({ value, label: t(`mediaGeneration.${value}`) })))
const panel = ref<Panel>(tabs.includes(route.query.panel as Panel) ? route.query.panel as Panel : 'accounts')
const kind = ref<MediaFilter>('all')
const platform = ref('')
const search = ref('')
const protocols = CONCRETE_PLATFORM_OPTIONS
const accounts = ref<AccountListItem[]>([])
const groups = ref<AdminGroup[]>([])
const channels = ref<Channel[]>([])
const loading = ref(false)
const error = ref('')
const observedAt = ref('')
let controller: AbortController | undefined
const matchesKind = (kinds: MediaKind[]) => kinds.length > 0 && (kind.value === 'all' || kinds.includes(kind.value))
const matchesSearch = (...values: string[]) => values.join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
const groupNames = computed(() => new Map(groups.value.map(g => [g.id, g.name])))
const visibleAccounts = computed(() => accounts.value.filter(a => matchesKind(accountMediaKinds(a)) && (!platform.value || a.platform === platform.value) && matchesSearch(a.name, String(a.id))))
const visibleGroups = computed(() => groups.value.filter(g => matchesKind(groupMediaKinds(g, accounts.value, channels.value)) && (!platform.value || g.platform === platform.value) && matchesSearch(g.name, String(g.id))))
const visiblePrices = computed(() => mediaPriceRows(groups.value, channels.value).filter(p => (kind.value === 'all' || p.kind === kind.value) && matchesSearch(p.model, p.sourceName, p.tier)))
const page = ref(1)
const pageSize = 25
const pageRows = <T,>(rows: T[]) => rows.slice((page.value - 1) * pageSize, page.value * pageSize)
const pagedAccounts = computed(() => pageRows(visibleAccounts.value))
const pagedGroups = computed(() => pageRows(visibleGroups.value))
const pagedPrices = computed(() => pageRows(visiblePrices.value))
const filteredCount = computed(() => panel.value === 'accounts' ? visibleAccounts.value.length : panel.value === 'groups' ? visibleGroups.value.length : visiblePrices.value.length)
watch([kind, platform, search, panel], () => { page.value = 1 })
watch(filteredCount, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize))) })
const kindsLabel = (kinds: MediaKind[]) => kinds.map(k => t(`mediaGeneration.${k}`)).join(' / ')
const modeLabel = (mode: string) => t(`mediaGeneration.modes.${['image', 'video', 'per_request', 'token'].includes(mode) ? mode : 'unknown'}`)
const column = (key: string, label: string): Column => ({ key, label: t(`mediaGeneration.${label}`) })
const accountColumns = computed(() => [column('name', 'name'), column('platform', 'protocol'), column('media', 'kind'), column('status', 'status'), column('group_ids', 'groups'), column('actions', 'actions')])
const groupColumns = computed(() => [column('name', 'name'), column('platform', 'protocol'), column('media', 'kind'), column('allow_image_generation', 'permission'), column('rate_multiplier', 'multipliers'), column('actions', 'actions')])
const priceColumns = computed(() => [column('sourceName', 'priceSource'), column('model', 'model'), column('tier', 'tier'), column('mode', 'billing'), column('price', 'basePrice'), column('actions', 'actions')])

watch(panel, value => { if (value !== (route.query.panel ?? 'accounts')) void router.replace({ query: { ...route.query, panel: value }, hash: route.hash }) })
watch(() => route.query.panel, value => { panel.value = tabs.includes(value as Panel) ? value as Panel : 'accounts' })

async function loadInventory() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = ''
  try {
    const results = await Promise.all([
      collectMediaInventoryPages(page => adminAPI.accounts.list(page, 100, { lite: 'true', include_scheduler_score: 'false', sort_by: 'id', sort_order: 'asc' }, { signal: current.signal }), current.signal),
      adminAPI.groups.getAllIncludingInactive(),
      collectMediaInventoryPages(page => adminAPI.channels.list(page, 100, undefined, { signal: current.signal }), current.signal)
    ])
    if (current.signal.aborted) return
    accounts.value = results[0]
    groups.value = results[1]
    channels.value = results[2]
    observedAt.value = formatTimestamp(new Date())
  } catch {
    if (!current.signal.aborted) { current.abort(); error.value = t('mediaGeneration.loadFailed') }
  } finally {
    if (controller === current) loading.value = false
  }
}

const proxies = ref<Proxy[]>([])
const proxiesLoading = ref(false)
const proxiesError = ref(false)
const createMounted = ref(false)
const editMounted = ref(false)
const showCreate = ref(false)
const showEdit = ref(false)
const createKind = ref<MediaKind>('image')
const editingAccount = ref<Account | null>(null)
async function loadProxies() {
  proxiesLoading.value = true
  proxiesError.value = false
  try { proxies.value = await adminAPI.proxies.getAllWithCount() } catch { proxiesError.value = true }
  finally { proxiesLoading.value = false }
}
function openCreate(value: MediaKind) {
  createKind.value = value
  createMounted.value = true
  showCreate.value = true
  void loadProxies()
}
async function openEdit(id: number) {
  try {
    editingAccount.value = await adminAPI.accounts.getById(id)
    editMounted.value = true
    showEdit.value = true
    void loadProxies()
  } catch { error.value = t('mediaGeneration.loadFailed') }
}
function accountSaved() { showCreate.value = false; showEdit.value = false; void loadInventory() }

const editingPrice = ref<{ row: MediaPriceRow; source: AdminGroup | Channel } | null>(null)
const priceDraft = ref<string | number>('')
const priceError = ref('')
const saving = ref(false)
const writeUncertain = ref(false)
const sharedModels = computed(() => {
  const edit = editingPrice.value
  const names = edit?.row.ruleIndex == null ? [] : edit.source.model_pricing[edit.row.ruleIndex]?.models ?? []
  return names.length > 1 ? names.join(' / ') : ''
})
async function openPrice(row: MediaPriceRow) {
  try {
    const source = row.source === 'group' ? await adminAPI.groups.getById(row.sourceId) : await adminAPI.channels.getById(row.sourceId)
    const latest = mediaPriceRows(row.source === 'group' ? [source as AdminGroup] : [], row.source === 'channel' ? [source as Channel] : []).find(p => p.key === row.key)
    if (!latest || latest.model !== row.model || latest.tier !== row.tier || latest.mode !== row.mode) throw new Error('Pricing changed')
    editingPrice.value = { row: latest, source }
    priceDraft.value = latest.price == null ? '' : String(latest.price)
    priceError.value = ''
    writeUncertain.value = false
  } catch { error.value = t('mediaGeneration.loadFailed') }
}
function closePrice() { if (!saving.value) editingPrice.value = null }
async function savePrice() {
  const edit = editingPrice.value
  if (!edit || writeUncertain.value || saving.value) return
  const price = Number(priceDraft.value)
  if (!String(priceDraft.value).trim() || !Number.isFinite(price) || price < 0) { priceError.value = t('mediaGeneration.invalidPrice'); return }
  saving.value = true
  priceError.value = ''
  let attempted = false
  try {
    const current = edit.row.source === 'group' ? await adminAPI.groups.getById(edit.row.sourceId) : await adminAPI.channels.getById(edit.row.sourceId)
    const guardedFields = ['updated_at', 'model_pricing', 'video_model_prices', ...(edit.row.flatField ? [edit.row.flatField] : [])] as const
    const snapshot = (value: AdminGroup | Channel) => JSON.stringify(Object.fromEntries(guardedFields.map(key => [key, (value as unknown as Record<string, unknown>)[key]])))
    if (snapshot(current) !== snapshot(edit.source)) { priceError.value = t('mediaGeneration.priceChanged'); return }
    const patch = mediaPricePatch(current, edit.row, price)
    attempted = true
    if (edit.row.source === 'group') await adminAPI.groups.update(edit.row.sourceId, patch)
    else await adminAPI.channels.update(edit.row.sourceId, { ...patch, expected_updated_at: edit.source.updated_at })
    const after = edit.row.source === 'group' ? await adminAPI.groups.getById(edit.row.sourceId) : await adminAPI.channels.getById(edit.row.sourceId)
    const observed = mediaPriceRows(edit.row.source === 'group' ? [after as AdminGroup] : [], edit.row.source === 'channel' ? [after as Channel] : []).find(row => row.key === edit.row.key)
    if (!observed || observed.model !== edit.row.model || observed.tier !== edit.row.tier || observed.mode !== edit.row.mode || observed.price !== price) throw new Error('Readback differs')
    editingPrice.value = null
    await loadInventory()
  } catch (err) {
    if (attempted && (err as { reason?: string } | null)?.reason === 'CHANNEL_REVISION_CONFLICT') {
      priceError.value = t('mediaGeneration.priceChanged')
      return
    }
    writeUncertain.value = attempted
    priceError.value = t(attempted ? 'mediaGeneration.writeUncertain' : 'mediaGeneration.loadFailed')
  } finally { saving.value = false }
}

onMounted(loadInventory)
onUnmounted(() => controller?.abort())
</script>
