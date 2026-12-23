import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ContentModerationConfig, ContentModerationRuntimeStatus } from '@/api/admin/riskControl'
import type { AdminGroup, Proxy } from '@/types'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

export function useRiskControl() {
  const { t } = useI18n()
  const app = useAppStore()
  const loading = ref(true)
  const refreshing = ref(false)
  const config = shallowRef<ContentModerationConfig>()
  const status = shallowRef<ContentModerationRuntimeStatus>()
  const groups = shallowRef<AdminGroup[]>([])
  const proxies = shallowRef<Proxy[]>([])
  let revision = 0
  let disposed = false
  let timer: number | undefined

  async function load() {
    loading.value = true
    try {
      const [saved, runtime, groupItems, proxyItems] = await Promise.all([
        adminAPI.riskControl.getConfig(), adminAPI.riskControl.getStatus(),
        adminAPI.groups.getAll(), adminAPI.proxies.getAll().catch(() => []),
      ])
      if (disposed) return
      config.value = saved
      status.value = runtime
      groups.value = groupItems
      proxies.value = proxyItems
    } catch (error) {
      if (!disposed) app.showError(extractApiErrorMessage(error, t('admin.riskControl.loadFailed')))
    } finally {
      loading.value = false
    }
  }

  async function refreshStatus(silent = true, isCurrent: () => boolean = () => true) {
    const request = ++revision
    refreshing.value = true
    try {
      const next = await adminAPI.riskControl.getStatus()
      if (request === revision && isCurrent()) status.value = next
    } catch (error) {
      if (request === revision && isCurrent() && !silent) {
        app.showError(extractApiErrorMessage(error, t('admin.riskControl.statusFailed')))
      }
    } finally {
      if (request === revision) refreshing.value = false
    }
  }

  onMounted(() => {
    void load()
    timer = window.setInterval(() => {
      if (config.value && !refreshing.value) void refreshStatus()
    }, 15000)
  })
  onScopeDispose(() => {
    disposed = true
    revision++
    window.clearInterval(timer)
  })
  return { config, status, loading, refreshing, groups, proxies, load, refreshStatus }
}
