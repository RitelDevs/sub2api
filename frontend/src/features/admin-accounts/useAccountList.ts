import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { useDebounceFn, useEventListener, useIntervalFn } from '@vueuse/core'
import { adminAPI } from '@/api/admin'
import { useInfiniteList } from '@/composables/useInfiniteList'
import type { Account, AccountListItem, UpstreamBillingRatesResponse } from '@/types'
import { accountMatchesCurrentFilters, accountSortKey, emptyAccountFilters, initialAccountQuery, saveAccountFilterValues, type AccountSortOrder } from './accountQuery'
import { mergeRuntimeFields, reconcileRows, withBillingRate } from './accountRows'
import { useAccountRefresh } from './useAccountRefresh'
import { useTodayStats } from './useTodayStats'

const pageSize = 20
type CachedPage<T> = { etag: string | null; data: T }
type AccountPage = Awaited<ReturnType<typeof adminAPI.accounts.list>>

// List and billing reads can overlap. Only an applied newer response supersedes
// the other reader. Filter/sort resets and explicit writes invalidate both.
export function useAccountList(paused: Ref<boolean>) {
  const query = reactive(initialAccountQuery())
  const hasFilters = computed(() => Object.keys(emptyAccountFilters).some(key => query[key as keyof typeof emptyAccountFilters]))
  const snapshot = () => ({ ...query })
  // The scheduler score is always available in expanded details.
  const listParams = () => ({ ...snapshot(), lite: '1', include_scheduler_score: '1' })
  const pages = new Map<number, CachedPage<AccountPage>>()
  const rates = new Map<number, CachedPage<UpstreamBillingRatesResponse>>()
  const pollRequest = shallowRef<number | null>(null)
  const rateRequest = shallowRef<AbortController>()
  let readSequence = 0
  let lastApplied = 0
  let generation = 0
  let disposed = false
  const revision = () => generation
  const pendingSync = ref(false)
  const filtering = ref(false)
  const rateError = ref(false)
  const probing = reactive(new Set<number>())
  const now = ref(Date.now())
  const concurrencyUpgradeEnabled = ref(false)
  const usageRefresh = ref(0)
  let capabilityRequest = 0

  async function loadCapabilities() {
    const request = ++capabilityRequest
    try {
      const capabilities = await adminAPI.accounts.getManagementCapabilities()
      if (request === capabilityRequest) concurrencyUpgradeEnabled.value = capabilities.concurrency_upgrade_enabled === true
    } catch {
      if (request === capabilityRequest) concurrencyUpgradeEnabled.value = false
    }
  }

  const list = useInfiniteList<AccountListItem>({
    pageSize, keyOf: row => row.id,
    async fetchPage(page, signal): Promise<AccountPage> {
      const filters = listParams()
      const cached = pages.get(page)
      const polling = pollRequest.value !== null
      const result = polling ? await adminAPI.accounts.listWithEtag(page, pageSize, filters, {
        etag: cached?.etag ?? null, signal
      }) : undefined
      if (signal.aborted) throw signal.reason
      const data = (result?.notModified ? cached?.data : result?.data) ??
        await adminAPI.accounts.list(page, pageSize, filters, { signal })
      if (!signal.aborted) pages.set(page, { data, etag: result?.etag ?? null })
      return polling ? { ...data, items: reconcileRows(list.items.value, data.items) } : data
    }
  })
  const { items: accounts, error, hasMore } = list
  const initialLoading = computed(() => list.loading.value || filtering.value)
  const loading = computed(() => initialLoading.value || list.loadingMore.value || list.refreshing.value)
  const blocking = computed(() => initialLoading.value || list.loadingMore.value || (list.refreshing.value && pollRequest.value === null))
  const today = useTodayStats(accounts, blocking)
  const total = computed(() => list.total.value ?? 0)
  const auto = useAccountRefresh(accounts, () => loading.value || paused.value || pollRequest.value !== null, poll, cancelPoll)

  function cancelPoll() {
    if (pollRequest.value !== null) list.cancel()
    pollRequest.value = null
    pages.clear()
  }
  function cancelRates() {
    rateRequest.value?.abort()
    rateRequest.value = undefined
    rates.clear()
  }
  function invalidate() {
    generation++
    filtering.value = false
    pendingSync.value = false
    auto.cancel()
    cancelRates()
    today.cancel()
  }
  watch(paused, value => {
    if (value) { auto.cancel(); cancelRates() }
  }, { flush: 'sync' })

  async function poll(invalidateCache: boolean) {
    if (disposed || paused.value || loading.value || pollRequest.value !== null) return
    if (invalidateCache) pages.clear()
    const request = ++readSequence
    pollRequest.value = request
    const capabilities = loadCapabilities()
    try {
      await list.refresh()
      if (request !== pollRequest.value || request < lastApplied || error.value) return
      lastApplied = request
      pendingSync.value = false
      now.value = Date.now()
      await today.refresh()
    } finally {
      await capabilities
      if (request === pollRequest.value) pollRequest.value = null
    }
  }

  async function reload(options: { refreshTodayStats?: boolean } = {}) {
    if (disposed) return
    invalidate()
    const version = generation
    await Promise.all([list.refresh(), loadCapabilities()])
    if (version === generation && options.refreshTodayStats !== false) await today.refresh()
  }
  async function loadMore() {
    if (disposed || loading.value || error.value) return
    if (pendingSync.value) {
      await reload()
      if (disposed || loading.value || error.value) return
    }
    cancelRates()
    const version = generation
    await list.loadMore()
    if (version === generation && !error.value) await today.refresh()
  }
  async function retry() {
    if (disposed || loading.value) return
    cancelRates()
    const version = generation
    await list.retry()
    if (version === generation && !error.value) await today.refresh()
  }
  async function reset(version: number) {
    if (version !== generation || disposed) return
    filtering.value = false
    await list.reset()
    if (version === generation && !error.value) await today.refresh()
  }
  const deferredReset = useDebounceFn(reset, 300)
  function filter() {
    saveAccountFilterValues(query)
    invalidate()
    list.clear()
    filtering.value = true
    void deferredReset(generation)
  }
  function sort(key: string, order: AccountSortOrder) {
    query.sort_by = accountSortKey(key)
    query.sort_order = order
    invalidate()
    list.clear()
    void reset(generation)
  }

  function patch(updated: Account) {
    const index = accounts.value.findIndex(row => row.id === updated.id)
    if (index < 0) return
    // Keep in-place status changes on the same row so the quota cell retains its reauthorization message.
    const current = accounts.value[index]
    const next = current === updated ? current : mergeRuntimeFields(current, updated)
    if (!accountMatchesCurrentFilters(next, query)) {
      invalidate()
      const count = Math.max(0, total.value - 1)
      const pageCount = Math.ceil(count / pageSize)
      list.replaceLoaded({ items: accounts.value.filter(row => row.id !== updated.id), total: count, pages: pageCount },
        Math.max(1, Math.min(list.page.value, pageCount)))
      pendingSync.value = count > 0
      return 'removed'
    }
    const rows = [...accounts.value]
    rows[index] = next
    accounts.value = rows
    return 'updated'
  }

  async function refreshRates(force = false) {
    if (disposed || blocking.value || !accounts.value.length) return
    if (!force && (rateRequest.value || probing.size || paused.value || document.hidden)) return
    if (force) { auto.cancel(); cancelRates() }
    const request = ++readSequence
    const controller = new AbortController()
    rateRequest.value = controller
    const { signal } = controller
    const filters = snapshot()
    const pageCount = Math.max(1, list.page.value)
    const stale = () => signal.aborted || blocking.value || request < lastApplied || pageCount !== list.page.value
    try {
      const items: UpstreamBillingRatesResponse['items'] = []
      let changed = false
      let count = 0
      for (let page = 1; page <= pageCount; page++) {
        const cached = rates.get(page)
        const result = await adminAPI.accounts.getUpstreamBillingRatesWithEtag(page, pageSize, filters,
          { etag: cached?.etag ?? null, signal })
        if (stale()) return
        const data = result.notModified ? cached?.data : result.data
        if (!data) return
        rates.set(page, { etag: result.etag ?? null, data })
        changed ||= !result.notModified
        items.push(...data.items)
        count = data.total
        if (page * pageSize >= count) break
      }
      rateError.value = false
      if (!changed) return
      const current = new Map(accounts.value.map(row => [row.id, row]))
      if (filters.sort_by === 'current_concurrency' || count !== total.value || items.length !== current.size ||
        items.some(item => !current.has(item.account_id)) || new Set(items.map(item => item.account_id)).size !== current.size) {
        // Reconcile membership and concurrency order without remounting the table.
        const rows: AccountListItem[] = []
        for (let page = 1; page <= pageCount; page++) {
          const data = await adminAPI.accounts.list(page, pageSize, listParams(), { signal })
          if (stale()) return
          rows.push(...data.items)
          if (page === pageCount || data.pages <= page) {
            lastApplied = request
            cancelPoll()
            list.replaceLoaded({ ...data, items: reconcileRows(accounts.value, rows) }, page)
            pendingSync.value = false
            break
          }
        }
      } else {
        const next = items.map(item => withBillingRate(current.get(item.account_id)!, item))
        if (next.every((row, index) => row === accounts.value[index])) return
        lastApplied = request
        if (pollRequest.value !== null && pollRequest.value < request) cancelPoll()
        accounts.value = next
      }
      now.value = Date.now()
    } catch (cause) {
      if (stale()) return
      rates.clear()
      const e = cause as { name?: string; code?: string }
      if (e.name !== 'AbortError' && e.name !== 'CanceledError' && e.code !== 'ERR_CANCELED') {
        rateError.value = true
        console.error('Failed to refresh upstream billing rates:', cause)
      }
    } finally {
      if (rateRequest.value === controller) rateRequest.value = undefined
    }
  }

  function refreshVisibleStats() {
    if (disposed || document.hidden || blocking.value || paused.value) return
    void today.refresh()
    void refreshRates()
  }
  useIntervalFn(refreshVisibleStats, 30_000)
  useIntervalFn(() => { now.value = Date.now() }, 60_000)
  useEventListener(document, 'visibilitychange', () => {
    if (document.hidden) auto.cancelDiscovery()
    else refreshVisibleStats()
  })
  watch(loading, busy => { if (!busy) now.value = Date.now() })
  onMounted(() => { void reload() })
  onScopeDispose(() => { disposed = true; capabilityRequest++; invalidate() })

  return {
    accounts, total, hasFilters, error, hasMore, initialLoading, loading, blocking, pendingSync, concurrencyUpgradeEnabled,
    query, snapshot, filter, sort, revision, patch, reload, loadMore, retry, today, auto, usageRefresh,
    billing: { now, probing, error: rateError, refreshing: computed(() => !!rateRequest.value), refresh: refreshRates }
  }
}
