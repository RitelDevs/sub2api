import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  affiliatesAPI, type AffiliateAdminEntry, type UpdateAffiliateUserRequest,
} from '@/api/admin/affiliates'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'

export type AffiliateEditorTarget =
  | { mode: 'add' }
  | { mode: 'edit'; entry: AffiliateAdminEntry }
  | { mode: 'batch'; ids: number[] }

type ResetTarget = { id: number; email: string }
const pageSize = 50

export function useAffiliateUsers(props: Readonly<{ active: boolean; enabled: boolean }>) {
  const { t } = useI18n()
  const app = useAppStore()
  const search = ref('')
  const selected = ref<number[]>([])
  const editor = shallowRef<AffiliateEditorTarget>()
  const resetTarget = shallowRef<ResetTarget>()
  const active = computed(() => props.active && props.enabled)
  const action = useConfirmedAction(() => ({ active: active.value, identity: selected.value }))
  const report = (error: unknown) => app.showError(extractApiErrorMessage(error, t('common.error')))

  // Appended pages always use the last submitted search, even while typing a new one.
  let query = ''
  const list = useInfiniteList<AffiliateAdminEntry>({
    pageSize,
    keyOf: entry => entry.user_id,
    async fetchPage(page, signal) {
      try {
        return await affiliatesAPI.listUsers({ page, page_size: pageSize, search: query }, { signal })
      } catch (error) {
        if (!signal.aborted) report(error)
        throw error
      }
    },
  })

  function reload() {
    if (!props.enabled) return
    query = search.value
    selected.value = []
    return list.reset()
  }

  watch(() => props.enabled, enabled => {
    if (enabled) void reload()
    else list.cancel()
  }, { immediate: true, flush: 'sync' })

  watch([active, selected], () => {
    resetTarget.value = undefined
    if (!active.value || editor.value?.mode === 'batch') editor.value = undefined
  }, { deep: true, flush: 'sync' })

  function canOpen() {
    return active.value && !action.busy.value && !editor.value && !resetTarget.value
  }
  function edit(entry?: AffiliateAdminEntry) {
    if (canOpen()) editor.value = entry ? { mode: 'edit', entry: { ...entry } } : { mode: 'add' }
  }
  function editBatch() {
    if (canOpen() && selected.value.length) editor.value = { mode: 'batch', ids: [...selected.value] }
  }
  function askReset(entry: AffiliateAdminEntry) {
    if (canOpen()) resetTarget.value = { id: entry.user_id, email: entry.email || `#${entry.user_id}` }
  }
  function close() {
    if (action.busy.value) return
    editor.value = undefined
    resetTarget.value = undefined
  }

  // Keep the dialog and its draft on failure. Leaving the tab invalidates the
  // result, but must not unlock another mutation while this one is in flight.
  function commit(write: () => Promise<unknown>) {
    return action.run(async isCurrent => {
      try {
        await write()
        if (!isCurrent()) return
        editor.value = undefined
        resetTarget.value = undefined
        app.showSuccess(t('common.saved'))
        await reload()
      } catch (error) {
        if (isCurrent()) report(error)
      }
    })
  }
  function confirmReset() {
    const target = resetTarget.value
    if (target) void commit(() => affiliatesAPI.clearUserSettings(target.id))
  }

  function save(userId: number | undefined, code: string, rawRate: number | string) {
    const target = editor.value
    if (!target || action.busy.value || !active.value) return
    const rate = String(rawRate).trim() === '' ? null : Number(rawRate)
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
      app.showError(t('admin.settings.features.affiliate.modal.errorBadRate'))
      return
    }
    if (target.mode === 'batch') {
      const user_ids = target.ids
      void commit(() => affiliatesAPI.batchSetRate(rate === null
        ? { user_ids, clear: true }
        : { user_ids, aff_rebate_rate_percent: rate }))
      return
    }
    const id = target.mode === 'edit' ? target.entry.user_id : userId
    const payload: UpdateAffiliateUserRequest = {}
    if (code.trim()) payload.aff_code = code.trim().toUpperCase()
    if (rate !== null) payload.aff_rebate_rate_percent = rate
    else if (target.mode === 'edit' && target.entry.aff_rebate_rate_percent != null) payload.clear_rebate_rate = true
    if (id == null || !Object.keys(payload).length) {
      app.showError(t('admin.settings.features.affiliate.modal.errorEmpty'))
      return
    }
    void commit(() => affiliatesAPI.updateUserSettings(id, payload))
  }

  return {
    search, selected, list, reload, busy: action.busy, editor, resetTarget,
    edit, editBatch, askReset, confirmReset, close, save,
  }
}
