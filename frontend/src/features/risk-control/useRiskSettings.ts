import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ContentModerationConfig, ContentModerationRuntimeStatus } from '@/api/admin/riskControl'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { createSettingsDraft, engineDefaults, engineProfile, prepareUpdate, upstreamScope } from './riskControlRules'
import type { SettingsTab } from './types'

export function useRiskSettings(props: {
  config: ContentModerationConfig
  status: ContentModerationRuntimeStatus
  startTab: SettingsTab | null
}) {
  const { t } = useI18n()
  const app = useAppStore()
  const defaultMessage = () => t('admin.riskControl.defaultBlockMessage')
  const tab = ref<SettingsTab>('basic')
  const draft = ref(createSettingsDraft(props.config, defaultMessage()))
  const profile = computed(() => draft.value.profiles[draft.value.engine])
  const saving = ref(false)
  const selecting = ref(false)
  const testing = ref(false)
  const urlWrites = ref(0)
  const busy = computed(() => saving.value || testing.value || urlWrites.value > 0)
  let disposed = false
  onScopeDispose(() => { disposed = true })

  watch(() => props.startTab, start => {
    if (!start) return
    tab.value = start
    // The upstream picker starts from persisted IDs even when the rest of the draft is resumed.
    Object.assign(draft.value.scope, upstreamScope(props.config))
  }, { immediate: true })

  watch(() => props.status, runtime => {
    if (!Array.isArray(runtime.api_key_statuses)) return
    const target = draft.value.profiles[runtime.engine ?? 'openai']
    target.api_key_statuses = [...runtime.api_key_statuses]
    const hashes = new Set(target.api_key_statuses.map(row => row.key_hash))
    target.pendingDeletes = target.pendingDeletes.filter(hash => hashes.has(hash))
  }, { immediate: true })

  async function saveKeyURL(hash: string, baseURL: string, expected: string) {
    if (saving.value) throw new Error(t('admin.riskControl.keyUrlSaveFailed'))
    urlWrites.value++
    try {
      const updated = await adminAPI.riskControl.updateConfig({ engine_configs: { typesafe: {
        key_url_updates: [{ key_hash: hash, base_url: baseURL, expected_base_url: expected }],
      } } })
      const persisted = await adminAPI.riskControl.getConfig()
      const readUrl = (config: ContentModerationConfig) => engineProfile(config, 'typesafe')
        ?.api_key_statuses?.find(row => row.key_hash === hash)?.base_url
      const saved = readUrl(persisted)
      if (!saved || saved !== readUrl(updated)) throw new Error(t('admin.riskControl.keyUrlReadbackFailed'))
      const target = draft.value.profiles.typesafe
      target.api_key_statuses = target.api_key_statuses.map(row => row.key_hash === hash ? { ...row, base_url: saved } : row)
    } finally {
      urlWrites.value--
    }
  }

  async function save() {
    if (busy.value || selecting.value) return
    const result = prepareUpdate(draft.value, defaultMessage())
    if (!result.ok) {
      tab.value = result.tab
      // Validation must not change which engine the next successful save activates.
      const message = t(result.error)
      app.showError(result.tab === 'basic' ? `${engineDefaults[result.engine].label} · ${message}` : message)
      return
    }
    saving.value = true
    try {
      const updated = await adminAPI.riskControl.updateConfig(result.payload)
      if (disposed) return
      draft.value = createSettingsDraft(updated, defaultMessage())
      app.showSuccess(t('admin.riskControl.saved'))
      return updated
    } catch (error) {
      if (!disposed) app.showError(extractApiErrorMessage(error, t('admin.riskControl.saveFailed')))
    } finally {
      saving.value = false
    }
  }
  return { tab, draft, profile, busy, saving, selecting, testing, save, saveKeyURL }
}
