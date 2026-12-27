<template>
  <section class="min-w-0 space-y-4" :aria-label="t('matureProviders.title')">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading>{{ t('matureProviders.title') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.matureProviders" :user-id="auth.user?.id" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <RouterLink to="/admin/account-ops" class="btn btn-secondary">{{ t('accountOps.accountRules') }}</RouterLink>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.accountOpsProviderBalance" :user-id="auth.user?.id" />
        <button type="button" class="btn btn-tonal" data-testid="provider-add" :disabled="mutating || loading" @click="edit(null)">{{ t('matureProviders.add') }}</button>
      </div>
    </header>
    <FilterBar @submit="search">
      <input v-model="query" :aria-label="t('matureProviders.search')" :placeholder="t('matureProviders.search')" class="input filter-bar-search" maxlength="120" />
      <select v-model="status" :aria-label="t('matureProviders.status')" class="input">
        <option value="">{{ t('matureProviders.allStatuses') }}</option>
        <option v-for="state in states" :key="state" :value="state">{{ t(`matureProviders.${state}`) }}</option>
      </select>
      <button type="submit" class="btn btn-secondary" :disabled="busy">{{ t('matureProviders.search') }}</button>
      <template #tools>
        <RefreshButton :label="t('matureProviders.refreshList')" :spinning="loading" :disabled="busy" @click="load(page)" />
      </template>
    </FilterBar>
    <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      {{ error }}
      <button v-if="failedPage" type="button" class="btn btn-secondary" :disabled="busy" @click="load(failedPage)">{{ t('common.retry') }}</button>
    </div>
    <div v-if="issue" role="status" class="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
      {{ t(`matureProviders.${issue}`) }}
      <button v-if="issue === 'usageFailed'" type="button" class="btn btn-secondary" :disabled="busy || reading" @click="readUsage()">{{ t('common.retry') }}</button>
    </div>
    <div v-if="loading && !providers.length" role="status" class="skeleton h-32" :aria-label="t('matureProviders.loading')" />
    <EmptyState v-else-if="!error && !providers.length" :title="t('matureProviders.empty')" />
    <div v-else class="segmented">
      <article v-for="p in providers" :key="p.id" class="space-y-3 p-4 sm:p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <AppHeading variant="subsection" class="break-words">{{ p.name }}</AppHeading>
            <a :href="p.base_url" target="_blank" rel="noopener noreferrer" class="mt-1 block break-all text-sm text-ink-muted underline">{{ p.base_url }}</a>
          </div>
          <StatusBadge :status="p.status" :label="t(`matureProviders.${p.status}`)"
            :tone="p.status === 'connected' ? 'success' : p.status === 'disconnected' ? 'danger' : 'neutral'" />
        </div>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="metric in metrics" :key="metric" class="min-w-0">
            <dt class="text-sm text-ink-muted">{{ t(`matureProviders.${metric}`) }}</dt>
            <dd :data-testid="`provider-${p.id}-${metric}`" class="mt-1 break-words font-medium tabular-nums">{{ amount(p, metric) }}</dd>
          </div>
        </dl>
        <MatureProviderMembers v-if="auth.isAdmin && hasConcurrencyField(p) && issue !== 'usageUnavailable'"
          :provider="p" :usage="usage.get(p.id)" :busy="mutating || loading" :loading="reading"
          @add="manageAccount(p)" @detach="manageAccount(p, $event)">
          <template v-if="p.id === firstSharedId" #notice>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.providerSharing" :user-id="adminId" />
          </template>
        </MatureProviderMembers>
        <p v-if="p.auth_mode === 'key_probe'" class="text-sm text-ink-muted">{{ t('matureProviders.balanceFromKeyProbe') }}</p>
        <p v-if="providerBalance(p) === 'low'" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('matureProviders.lowBalance') }}</p>
        <p v-if="p.last_error" class="break-words text-sm text-[var(--ritel-danger)]">{{ p.last_error }}</p>
        <p v-if="p.notes" class="break-words text-sm text-ink-muted">{{ p.notes }}</p>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          <span>{{ p.site_type === 'newapi' ? 'New API' : 'Sub2API' }}</span>
          <span>{{ t('matureProviders.cost') }} · {{ p.cost_multiplier ?? t('matureProviders.unknown') }}</span>
          <span>{{ t('matureProviders.observed') }} · {{ formatTimestamp(p.observed_at) || t('matureProviders.never') }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <RefreshButton :label="`${t('matureProviders.refresh')} · ${p.name}`" :spinning="refreshing === p.id" :disabled="busy || !canRefresh(p)"
            :data-testid="`provider-${p.id}-refresh`" @click="refresh(p)" />
          <button type="button" class="btn btn-ghost btn-sm" :disabled="mutating || loading" :data-testid="`provider-${p.id}-edit`" @click="edit(p)">{{ t('matureProviders.edit') }}</button>
          <a class="btn btn-ghost btn-sm" :href="p.base_url" target="_blank" rel="noopener noreferrer">{{ t('matureProviders.login') }}</a>
          <button type="button" class="btn btn-danger btn-sm" :disabled="busy" @click="deleting = p">{{ t('matureProviders.remove') }}</button>
        </div>
      </article>
    </div>
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="mr-auto text-ink-muted">{{ t('matureProviders.total') }} {{ total }} · {{ t('matureProviders.page') }} {{ page }}</span>
      <button type="button" class="btn btn-secondary" :disabled="busy || page <= 1" @click="load(page - 1)">{{ t('matureProviders.previous') }}</button>
      <button type="button" class="btn btn-secondary" :disabled="busy || page * pageSize >= total" @click="load(page + 1)">{{ t('matureProviders.next') }}</button>
    </div>
    <p class="text-sm text-ink-muted">{{ t('matureProviders.description') }}</p>
    <MatureProviderDialog v-if="editing !== undefined" :key="editing?.id ?? 'create'" :provider="editing"
      :shared="editing ? usage.has(editing.id) : sharingConfirmed" @close="closeEditor" @saved="saved" />
    <MatureProviderAccountsDialog v-if="adding" :key="adding.id" :provider="adding" :available="usage.has(adding.id)"
      :issue="issue" :reading="reading" @retry="readUsage()" @close="closeEditor" @submitted="accountsSubmitted" />
    <DialogLoadError v-if="retry" @retry="retry" @close="closeEditor" />
    <ConfirmDialog v-if="detaching" show :busy="removing" danger
      :title="`${t('matureProviders.detach')} · ${detaching.member.name} #${detaching.member.id}`"
      :message="t('matureProviders.detachNote', { name: detaching.provider.name })"
      :confirm-text="t('matureProviders.detach')" @cancel="detaching = undefined" @confirm="detach" />
    <ConfirmDialog :show="!!deleting" :busy="removing" danger
      :title="`${t('matureProviders.remove')} · ${deleting?.name ?? ''}`" :message="t('matureProviders.deleteNote')"
      :cancel-text="t('matureProviders.cancel')" :confirm-text="t('matureProviders.confirmDelete')"
      @cancel="deleting = null" @confirm="remove" />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listProviders, refreshProvider, deleteProvider, removeProviderAccount, type MatureProvider, type ProviderMember } from '@/api/admin/matureProviders'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import MatureProviderMembers from '@/features/admin-mature-providers/MatureProviderMembers.vue'
import { hasConcurrencyField } from '@/features/admin-mature-providers/providerConcurrency'
import { useProviderUsage } from '@/features/admin-mature-providers/useProviderUsage'
import { useAuthStore } from '@/stores/auth'
import { providerBalance } from './providerBalance'
import { formatTimestamp } from '@/utils/consoleDisplay'

const props = defineProps<{ passive?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const { lazy, retry } = useTaskDialogs()
const createEditor = () => lazy(() => import('./MatureProviderDialog.vue'))
const MatureProviderDialog = shallowRef(createEditor())
const createAccountEditor = () => lazy(() => import('@/features/admin-mature-providers/MatureProviderAccountsDialog.vue'))
const MatureProviderAccountsDialog = shallowRef(createAccountEditor())
const editing = shallowRef<MatureProvider | null>()
const adding = shallowRef<MatureProvider>()
const detaching = shallowRef<{ provider: MatureProvider; member: ProviderMember }>()
const deleting = shallowRef<MatureProvider | null>(null)
const refreshing = ref<number | null>(null)
const removing = ref(false)
const loading = ref(false)
const mutating = computed(() => removing.value || refreshing.value !== null)
const busy = computed(() => loading.value || mutating.value || editing.value !== undefined || !!adding.value || !!detaching.value)
const providers = shallowRef<MatureProvider[]>([])
const adminId = computed(() => auth.isAdmin ? auth.user?.id : undefined)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const query = ref('')
const status = ref('')
let applied = { search: '', status: '' }
const error = ref('')
const failedPage = ref<number | null>(null)
const states = ['unknown', 'connected', 'disconnected'] as const
const metrics = ['balance', 'today_spend', 'total_spend', 'total_recharge'] as const
const refreshed = new Set<number>()
let controller: AbortController | undefined
let alive = true

watch(adminId, id => {
  controller?.abort()
  closeEditor()
  detaching.value = undefined
  deleting.value = null
  refreshed.clear()
  providers.value = []
  total.value = 0
  loading.value = false
  if (id != null) void load(1)
}, { flush: 'sync' })
const { usage, issue, reading, readUsage, sharingConfirmed } = useProviderUsage(providers, adminId)
const firstSharedId = computed(() => providers.value.find(p => usage.value.has(p.id))?.id)

function amount(p: MatureProvider, field: typeof metrics[number]) {
  const value = p.metrics[field]
  if (value == null || !Number.isFinite(value)) return t('matureProviders.unknown')
  return `${p.metrics.currency || t('matureProviders.currencyUnknown')} ${value.toLocaleString(undefined, { maximumFractionDigits: 6 })}`
}
function message(cause: unknown) {
  return t((cause as { status?: number })?.status === 409 ? 'matureProviders.conflict' : 'matureProviders.failed')
}
function canRefresh(p: MatureProvider) { return p.has_credential || p.auth_mode === 'key_probe' }
async function refreshVisible(items: MatureProvider[], signal: AbortSignal) {
  if (props.passive) return
  const pending = items.filter(p => canRefresh(p) && !refreshed.has(p.id))
  if (!pending.length) return
  for (const provider of pending) {
    if (signal.aborted || props.passive || editing.value !== undefined) return
    refreshed.add(provider.id)
    try { await refreshProvider(provider) } catch { /* Keep the last saved reading. */ }
  }
  if (!signal.aborted) await load(page.value)
}
async function load(next: number, afterSave = false) {
  if (!alive) return
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  error.value = ''
  failedPage.value = null
  try {
    const result = await listProviders({ ...applied, page: next, page_size: pageSize }, signal)
    if (signal.aborted) return
    providers.value = result.items
    total.value = result.total
    page.value = result.page ?? next
    await refreshVisible(result.items, signal)
  } catch (cause) {
    if (signal.aborted) return
    error.value = afterSave ? t('matureProviders.savedReadFailed') : message(cause)
    failedPage.value = next
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function search() {
  if (busy.value) return
  applied = { search: query.value.trim(), status: status.value }
  providers.value = []
  total.value = 0
  page.value = 1
  void load(1)
}
function edit(provider: MatureProvider | null) {
  if (busy.value) return
  error.value = ''
  editing.value = provider
}
function closeEditor() {
  editing.value = undefined
  adding.value = undefined
  if (retry.value) {
    retry.value = undefined
    MatureProviderDialog.value = createEditor()
    MatureProviderAccountsDialog.value = createAccountEditor()
  }
}
function manageAccount(provider: MatureProvider, member?: ProviderMember) {
  if (busy.value || !usage.value.has(provider.id)) return
  error.value = ''
  if (member) detaching.value = { provider, member }
  else adding.value = provider
}
function accountsSubmitted(changed: boolean) {
  void readUsage()
  if (changed) emit('changed')
}
async function detach() {
  if (!detaching.value || removing.value) return
  const { provider, member } = detaching.value
  if (!usage.value.get(provider.id)?.accounts.some(row => row.id === member.id)) {
    detaching.value = undefined
    error.value = t('matureProviders.memberChanged')
    return
  }
  removing.value = true
  try {
    const removed = await removeProviderAccount(provider.id, member.id)
    if (removed !== member.id) throw new Error('Unconfirmed removal')
    // Do not allow a second unlink from a stale membership while re-reading.
    void readUsage(true)
    emit('changed')
  } catch {
    error.value = t('matureProviders.detachFailed')
    void readUsage(true)
  } finally {
    removing.value = false
    detaching.value = undefined
  }
}
function saved() {
  closeEditor()
  emit('changed')
  void load(page.value, true)
}
async function refresh(p: MatureProvider) {
  if (busy.value || !canRefresh(p)) return
  refreshing.value = p.id
  error.value = ''
  try {
    await refreshProvider(p)
    await load(page.value)
  } catch (cause) { error.value = message(cause) }
  finally { refreshing.value = null }
}
async function remove() {
  if (!deleting.value || busy.value) return
  removing.value = true
  error.value = ''
  try {
    await deleteProvider(deleting.value)
    deleting.value = null
    emit('changed')
    await load(providers.value.length === 1 ? Math.max(1, page.value - 1) : page.value)
  } catch (cause) {
    error.value = message(cause)
    deleting.value = null
  } finally { removing.value = false }
}
onMounted(() => load(1))
onBeforeUnmount(() => { alive = false; controller?.abort() })
</script>
