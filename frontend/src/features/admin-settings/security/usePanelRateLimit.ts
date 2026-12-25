import { computed, onMounted } from 'vue'
import { adminAPI } from '@/api'
import { useSettingsResources } from '../useSettingsResources'

export function usePanelRateLimit() {
  const { source, dirty } = useSettingsResources()
  const limits = source('panelRateLimit', {
    enabled: true, user_rpm: 240, heavy_rpm: 60, exempt_admin: true, public_ip_rpm: 300,
  }, adminAPI.settings.getPanelRateLimitSettings, adminAPI.settings.updatePanelRateLimitSettings)
  onMounted(limits.load)
  const panelRateLimit = computed(() => ({
    form: limits.form, loading: !limits.ready && !limits.failed, ready: limits.ready, load: limits.load,
  }))
  return { panelRateLimit, dirty, save: limits.save, discard: limits.discard }
}
