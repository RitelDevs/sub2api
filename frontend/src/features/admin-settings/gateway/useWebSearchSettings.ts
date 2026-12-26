import { computed, onMounted, onScopeDispose, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { WebSearchEmulationConfig, WebSearchProviderConfig } from '@/api/admin/settings'
import { useConfirmation } from '@/composables/useConfirmation'
import { useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { useAppStore } from '@/stores'
import type { Proxy } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'

const draftId = 'webSearch'

// GET may omit the key and dates. Keep the same draft shape for loaded and new rows.
function providerDraft(values: Partial<WebSearchProviderConfig>): WebSearchProviderConfig {
  return {
    type: 'brave', api_key: '', api_key_configured: false, quota_limit: null,
    subscribed_at: null, proxy_id: null, expires_at: null, ...values,
  }
}

export function formatSubscribedAt(seconds: number | null): string {
  if (seconds == null) return ''
  const date = new Date(seconds * 1000)
  if (!Number.isFinite(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function parseSubscribedAt(value: string, original: number | null): number | null {
  // Re-selecting the displayed day must preserve the exact quota reset time.
  if (value === formatSubscribedAt(original)) return original
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const seconds = new Date(`${value}T00:00:00`).getTime() / 1000
  return formatSubscribedAt(seconds) === value ? seconds : null
}

export function useWebSearchSettings(active: () => boolean) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const drafts = useSettingsDrafts()
  const webSearchConfig = reactive<WebSearchEmulationConfig>({ enabled: false, providers: [] })
  const proxies = ref<Proxy[]>([])
  const loading = ref(false)
  const loadingProxies = ref(false)
  const proxyLoadFailed = ref(false)
  const saving = ref(false)
  let disposed = false
  onScopeDispose(() => { disposed = true })

  drafts.register(draftId, {
    read: () => webSearchConfig,
    write: value => Object.assign(webSearchConfig, value),
  })
  const ready = computed(() => drafts.has(draftId))
  const dirty = drafts.anyDirty
  const confirmation = useConfirmation(() => ({
    active: active() && webSearchConfig.enabled && !saving.value,
    identity: webSearchConfig.providers.map(provider => provider.type),
  }))

  async function load() {
    if (loading.value || ready.value) return
    loading.value = true
    try {
      const config = await adminAPI.settings.getWebSearchEmulationConfig()
      if (disposed) return
      webSearchConfig.enabled = config.enabled
      webSearchConfig.providers = (config.providers ?? []).map(providerDraft)
      drafts.mark(draftId)
    } catch (error) {
      if (disposed) return
      const failure = error as { status?: number; response?: { status?: number } } | null
      if ((failure?.status ?? failure?.response?.status) === 404) {
        // Only a missing configuration authorizes creating one from defaults.
        drafts.mark(draftId)
      } else {
        appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToLoad')))
      }
    } finally {
      loading.value = false
    }
  }

  async function loadProxies() {
    if (loadingProxies.value) return
    loadingProxies.value = true
    proxyLoadFailed.value = false
    try {
      const result = await adminAPI.proxies.list()
      proxies.value = result.items ?? []
    } catch {
      proxyLoadFailed.value = true
    } finally {
      loadingProxies.value = false
    }
  }

  onMounted(() => {
    void load()
    void loadProxies()
  })

  function addProvider() {
    const { providers } = webSearchConfig
    providers.push(providerDraft({ quota_limit: 1000 }))
    return providers[providers.length - 1]
  }

  function discard() {
    if (!saving.value) drafts.discard(draftId)
  }

  async function save(): Promise<boolean> {
    if (!ready.value || saving.value || confirmation.busy.value) return false
    if (!dirty.value) return true

    const submitted = drafts.capture<WebSearchEmulationConfig>(draftId)
    const providers: WebSearchProviderConfig[] = []
    for (const provider of submitted.providers) {
      const limit = Number(provider.quota_limit)
      if (!Number.isSafeInteger(limit) || limit < 0) {
        appStore.showError(t('admin.settings.webSearchEmulation.quotaLimitMustBePositive'))
        return false
      }
      providers.push({ ...provider, quota_limit: limit || null })
    }

    // Keep the submitted rows by identity so a late response cannot clear a replacement key.
    const rows = [...webSearchConfig.providers]
    saving.value = true
    try {
      const updated = await adminAPI.settings.updateWebSearchEmulationConfig({ enabled: submitted.enabled, providers })
      if (disposed) return false
      const saved = providers.map((provider, index) => {
        const remote = updated?.providers?.find(item => item.type === provider.type)
        const metadata = {
          api_key_configured: !!provider.api_key || (remote?.api_key_configured ?? provider.api_key_configured),
          quota_used: remote ? remote.quota_used ?? 0 : provider.quota_used,
        }
        const row = rows[index]
        if (row.type === provider.type) {
          if (row.api_key === provider.api_key) row.api_key = ''
          if (row.quota_limit === submitted.providers[index].quota_limit) row.quota_limit = provider.quota_limit
          Object.assign(row, metadata)
        }
        return { ...provider, ...metadata, api_key: '' }
      })
      drafts.rebase(draftId, { enabled: submitted.enabled, providers: saved })
      appStore.showSuccess(t('admin.settings.settingsSaved'))
      return !dirty.value
    } catch (error) {
      if (!disposed) appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToSave')))
      return false
    } finally {
      saving.value = false
    }
  }

  function resetUsage(type: WebSearchProviderConfig['type']) {
    return confirmation.run({
      title: t('common.reset'), message: t('admin.settings.webSearchEmulation.resetUsageConfirm'),
      confirmText: t('common.reset'), danger: true,
    }, async isCurrent => {
      try {
        await adminAPI.settings.resetWebSearchUsage({ provider_type: type })
        if (!isCurrent()) return
        // Usage is committed immediately. Discard must only undo edits to the configuration.
        const baseline = drafts.baseline<WebSearchEmulationConfig>(draftId)
        for (const provider of [...baseline.providers, ...webSearchConfig.providers]) {
          if (provider.type === type) provider.quota_used = 0
        }
        drafts.rebase(draftId, { providers: baseline.providers })
        appStore.showSuccess(t('admin.settings.webSearchEmulation.resetUsageSuccess'))
      } catch (error) {
        if (isCurrent()) appStore.showError(extractApiErrorMessage(error, t('common.error')))
      }
    })
  }

  return {
    webSearchConfig, ready, loading, load, proxies, loadingProxies, proxyLoadFailed, loadProxies,
    addProvider, confirmation, resetUsage, saving, dirty, save, discard,
  }
}
