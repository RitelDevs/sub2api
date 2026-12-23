import { computed, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { getAutoConfig, saveOAuthProxyPool } from '@/api/admin/autoConfig'
import { useAppStore } from '@/stores/app'
import { changeOAuthPool } from '@/utils/oauthProxyPool'
import { collectProxies, hasProxyFilters, type ProxyQuery } from './proxyQuery'

export type PoolAction = 'add' | 'remove' | 'cleanup'

function cancelled(error: unknown) {
  return error && typeof error === 'object' && (
    ('name' in error && error.name === 'AbortError') || ('code' in error && error.code === 'ERR_CANCELED')
  )
}

async function findMissing(ids: number[], signal: AbortSignal) {
  const missing = new Set<number>()
  // Only a top-level numeric 404 from the individual lookup is authoritative.
  for (const id of new Set(ids)) {
    signal.throwIfAborted()
    try {
      await adminAPI.proxies.getById(id, { signal })
    } catch (error) {
      if (cancelled(error) || !error || typeof error !== 'object' || !('status' in error) || error.status !== 404) throw error
      missing.add(id)
    }
  }
  signal.throwIfAborted()
  return missing
}

export function useProxyPool() {
  const app = useAppStore()
  const { t } = useI18n()
  const members = ref(new Set<number>())
  const missingCount = ref(0)
  const loading = ref(false)
  const failed = ref(false)
  const saving = ref(false)
  const notice = ref('')
  const unavailable = computed(() => loading.value || saving.value || failed.value)
  const lifetime = new AbortController()
  let generation = 0
  onScopeDispose(() => {
    generation++
    lifetime.abort()
  })

  async function read(signal = lifetime.signal) {
    const request = ++generation
    loading.value = true
    try {
      const config = await getAutoConfig()
      signal.throwIfAborted()
      if (request === generation) {
        members.value = new Set(config.static_proxy_ids ?? [])
        failed.value = false
      }
      return config
    } catch (error) {
      if (request === generation && !signal.aborted) failed.value = true
      throw error
    } finally {
      if (request === generation) loading.value = false
    }
  }

  async function loadMembers(query: ProxyQuery, signal: AbortSignal) {
    const config = await read(signal)
    const ids = new Set(config.static_proxy_ids ?? [])
    const rows = await collectProxies(query, signal)
    if (!hasProxyFilters(query)) {
      const existing = new Set(rows.map(row => row.id))
      const missing = await findMissing([...ids].filter(id => !existing.has(id)), signal)
      signal.throwIfAborted()
      missingCount.value = missing.size
    }
    return rows.filter(row => ids.has(row.id))
  }

  async function change(action: PoolAction, selected: number[], query: ProxyQuery, poolOnly: boolean) {
    if (unavailable.value) return false
    saving.value = true
    notice.value = ''
    const signal = lifetime.signal
    const selection = new Set(selected)
    try {
      // Re-read the revision and revalidate the captured scope, including every cleanup candidate.
      const config = await read(signal)
      const current = config.static_proxy_ids ?? []
      let ids: number[]
      if (action === 'cleanup') {
        const missing = await findMissing(current, signal)
        if (!missing.size) return true
        ids = current.filter(id => !missing.has(id))
      } else {
        const filters = selection.size ? { sort_by: query.sort_by, sort_order: query.sort_order } : query
        const rows = await collectProxies(filters, signal)
        const original = new Set(current)
        const candidates = rows.filter(row => (!selection.size || selection.has(row.id)) && (!poolOnly || original.has(row.id)))
        ids = changeOAuthPool(current, candidates, action)
        if (action === 'add' && ids.length === original.size) {
          app.showError(t('autoConfig.oauthPool.noEligible'))
          return false
        }
      }
      signal.throwIfAborted()
      if (config.auto_proxy_enabled && !ids.length) {
        app.showError(t('autoConfig.oauthPool.emptyEnabled'))
        return false
      }
      const saved = await saveOAuthProxyPool(ids, config.revision)
      signal.throwIfAborted()
      generation++
      loading.value = false
      failed.value = false
      members.value = new Set(saved.static_proxy_ids ?? [])
      notice.value = t('autoConfig.oauthPool.saved', { count: members.value.size })
      return true
    } catch (error) {
      if (!signal.aborted && !cancelled(error)) app.showError(t('autoConfig.oauthPool.saveFailed'))
      return false
    } finally {
      saving.value = false
    }
  }

  return { members, missingCount, loading, failed, unavailable, notice, read, loadMembers, change }
}
