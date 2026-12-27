import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useIntersectionObserver, useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Account, AccountUsageInfo, GeminiCredentials } from '@/types'
import { buildAccountUsageRefreshKey } from '@/utils/accountUsageRefresh'
import { isOfficialGeminiBaseUrl } from '@/utils/geminiExplicitCache'
import { enqueueUsageRequest } from '@/utils/usageLoadQueue'
import { isMultiProtocolApiKeyPlatform } from '../credentialsBuilder'

export interface UsageRequestProps {
  account: Account
  manualRefreshToken?: number
  batchedUsage?: AccountUsageInfo | null
  batchedUsageError?: string | null
  batchedUsageLoading?: boolean
  requestBatchedUsage?: ((account: Account, options?: { force?: boolean }) => void) | null
}

// One decision controls both presentation and eligibility for the generic /usage endpoint.
function usageMode({ platform, type, credentials }: Account) {
  const token = type === 'oauth' || type === 'setup-token'
  if (platform === 'anthropic' && token) return 'claude'
  if (platform === 'openai' && token) return type === 'oauth' ? 'openai' : 'tickets'
  if (platform === 'antigravity' && type === 'oauth') return 'antigravity'
  if (platform === 'grok' && type === 'oauth') return 'grok'
  if (platform === 'gemini') {
    if (type === 'service_account') return 'vertex'
    const baseUrl = (credentials as GeminiCredentials | undefined)?.base_url
    return type === 'apikey' && !isOfficialGeminiBaseUrl(baseUrl) ? 'local' : 'gemini'
  }
  if (type === 'apikey' && (platform === 'deepseek' || platform === 'ollama_cloud')) return 'local'
  if (isMultiProtocolApiKeyPlatform(platform)) return 'provider'
  return token ? 'empty' : 'local'
}

const cacheTTL = 5 * 60 * 1000
type Read = 'auto' | 'refresh' | 'active' | 'probe'

export function useCellUsage(props: UsageRequestProps) {
  const { t } = useI18n()
  const root = shallowRef<HTMLElement | null>(null)
  const mode = computed(() => usageMode(props.account))
  const canRead = computed(() => ['claude', 'openai', 'gemini', 'antigravity', 'grok'].includes(mode.value))
  const identity = computed(() => `${props.account.id}:${props.account.platform}:${props.account.type}:${mode.value}`)
  const refreshKey = computed(() => canRead.value ? buildAccountUsageRefreshKey(props.account) : '')
  const managed = computed(() => typeof props.requestBatchedUsage === 'function')
  const usage = ref<AccountUsageInfo | null>(null)
  const error = ref<string | null>(null)
  const reading = ref<Read | null>(null)
  const loading = computed(() => {
    if (reading.value) return reading.value !== 'active'
    return canRead.value && managed.value && !!props.batchedUsageLoading
  })
  const busy = computed(() => loading.value || reading.value === 'active')

  // The parent owns the cross-row batch cache. Direct results belong to this cell only.
  const cache = new Map<string, { data: AccountUsageInfo; at: number; key: string }>()
  let revision = 0
  onScopeDispose(() => { revision++ })

  function syncBatch() {
    if (!managed.value || !canRead.value) return
    usage.value = props.batchedUsage ?? null
    error.value = props.batchedUsageError ?? null
  }
  watch([() => props.batchedUsage, () => props.batchedUsageError, () => props.batchedUsageLoading], syncBatch)

  const desktop = useMediaQuery('(min-width: 768px)')
  const entered = ref(false)
  const pending = ref(false)
  useIntersectionObserver(
    computed(() => pending.value ? root.value : null),
    entries => { if (entries.some(entry => entry.isIntersecting)) entered.value = true },
    { rootMargin: '200px 0px', threshold: 0.01 }
  )
  watch(desktop, wide => { if (!wide) entered.value = false })
  // Let a simultaneous manual refresh or handoff to the parent consume pending work first.
  watch([desktop, entered], ([wide, visible]) => {
    if (pending.value && (wide || visible)) void read('auto')
  }, { flush: 'post' })

  async function read(reason: Read, forceBatch = false) {
    if (reason === 'active' && busy.value) return
    pending.value = false
    const current = ++revision
    reading.value = null
    if (!canRead.value) return
    const account = props.account
    const { id } = account
    const row = identity.value
    const key = refreshKey.value
    // A query button goes straight upstream. A completed Grok probe only needs a
    // fresh snapshot, which can still travel through the desktop batch manager.
    if (props.requestBatchedUsage && reason !== 'active') {
      props.requestBatchedUsage(account, forceBatch || reason !== 'auto' ? { force: true } : undefined)
      return
    }
    if (reason === 'auto' && !desktop.value && !entered.value && typeof IntersectionObserver === 'function') {
      pending.value = true
      return
    }
    error.value = null
    const cached = cache.get(row)
    if (reason === 'auto' && cached?.key === key && Date.now() - cached.at < cacheTTL) {
      usage.value = cached.data
      return
    }
    reading.value = reason
    const source = reason === 'active' || reason === 'probe' ? 'active' : mode.value === 'claude' ? 'passive' : undefined
    const fetch = () => source
      ? adminAPI.accounts.getUsage(id, source, reason !== 'auto')
      : adminAPI.accounts.getUsage(id)
    try {
      const data = await (reason === 'active' ? fetch() : enqueueUsageRequest(account, fetch))
      if (current !== revision) return
      usage.value = data ?? null
      if (data) cache.set(row, { data, at: Date.now(), key })
    } catch (cause) {
      if (current !== revision) return
      error.value = t('common.error')
      console.error('Failed to load usage:', cause)
    } finally {
      if (current === revision) reading.value = null
    }
  }

  onMounted(() => {
    syncBatch()
    void read('auto')
  })

  // Coalesce a row replacement, snapshot change and manual refresh in one render.
  // Grok and Antigravity have no refresh key, so identity must be tracked separately.
  watch([identity, refreshKey, managed, () => props.manualRefreshToken],
    ([row, key, batch, token], [previousRow, previousKey, wasBatch, previousToken]) => {
      const changedRow = row !== previousRow
      const manual = token !== previousToken
      if (changedRow) {
        usage.value = null
        error.value = null
        entered.value = false
      }
      if (manual || (!changedRow && key !== previousKey) || batch !== wasBatch) cache.delete(row)
      if (batch && (changedRow || !wasBatch)) syncBatch()
      const force = !changedRow && !!previousKey && key !== previousKey && mode.value === 'openai'
      void read(manual ? 'refresh' : 'auto', force)
    }
  )

  return {
    root, identity, mode, usage, error, loading, busy,
    query: () => read('active'),
    retry: () => read('refresh'),
    afterProbe: () => read('probe')
  }
}
