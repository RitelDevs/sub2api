import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ContentModerationAPIKeyStatus, ContentModerationTestAuditResult } from '@/api/admin/riskControl'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { auditParameters, parseApiKeys } from './riskControlRules'
import type { EngineDraft } from './types'

export function useAuditTest(profile: () => EngineDraft, testing: Ref<boolean>, refresh: () => void) {
  const app = useAppStore()
  const { t } = useI18n()
  const prompt = ref('')
  const image = ref('')
  const result = ref<ContentModerationTestAuditResult>()
  const tested = ref<ContentModerationAPIKeyStatus[]>([])
  const keys = computed(() => parseApiKeys(profile().api_keys_text))
  const hasInput = computed(() => Boolean(prompt.value.trim() || image.value))
  const canTestStored = computed(() => {
    const current = profile()
    return !current.clear_api_key && !current.pendingDeletes.length && current.api_keys_mode !== 'replace' && current.api_key_count > 0
  })
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    testing.value = false
  })
  watch(profile, () => {
    result.value = undefined
    tested.value = []
  })
  watch(() => profile().api_keys_text, () => { tested.value = [] })
  watch([prompt, image], () => { result.value = undefined })

  function clearInput() {
    prompt.value = ''
    image.value = ''
    result.value = undefined
  }

  async function test(inputKeys: boolean) {
    const current = profile()
    if (testing.value || current.clear_api_key || (!inputKeys && !canTestStored.value)) return
    if (inputKeys && !keys.value.length) {
      app.showError(t('admin.riskControl.apiKeyTestNoInput'))
      return
    }
    const partial = hasInput.value
    testing.value = true
    result.value = undefined
    tested.value = []
    try {
      const response = await adminAPI.riskControl.testAPIKeys({
        ...auditParameters(current), engine: current.engine, api_keys: inputKeys ? keys.value : [],
        prompt: prompt.value, images: image.value ? [image.value] : [],
      })
      if (disposed || profile() !== current) return
      result.value = response.audit_result
      const rows = response.items
      if (inputKeys) {
        tested.value = rows.map(row => ({ ...row, configured: false }))
      } else {
        // Content tests may exercise just one stored key. Preserve the rest of the pool.
        const updates = new Map(rows.map(row => [row.key_hash, row]))
        current.api_key_statuses = partial && current.api_key_statuses.length
          ? current.api_key_statuses.map(row => updates.get(row.key_hash) ?? row) : rows
        refresh()
      }
      if (!rows.length || rows.some(row => row.status === 'error' || row.status === 'frozen')) {
        app.showError(t('admin.riskControl.apiKeyTestFailed'))
      } else {
        app.showSuccess(t('admin.riskControl.apiKeyTestDone', { count: rows.length }))
      }
    } catch (error) {
      if (!disposed) app.showError(extractApiErrorMessage(error, t('admin.riskControl.apiKeyTestFailed')))
    } finally {
      if (!disposed) testing.value = false
    }
  }
  return { prompt, image, result, tested, keys, hasInput, canTestStored, clearInput, test }
}
