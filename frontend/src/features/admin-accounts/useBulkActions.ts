import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useConfirmation } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { useAccountSelection } from './useAccountSelection'

type Selection = Pick<ReturnType<typeof useAccountSelection>, 'selectedIds' | 'clear' | 'setSelectedIds'>
export function useBulkActions(selection: Selection, reload: () => Promise<void>) {
  const { t } = useI18n()
  const app = useAppStore()
  const confirmation = useConfirmation(() => ({ active: true, identity: selection.selectedIds.value }))
  const actions = {
    delete: { request: adminAPI.accounts.batchDelete, success: 'deleteSuccess' },
    resetStatus: { request: adminAPI.accounts.batchClearError, success: 'resetStatusSuccess' },
    refreshToken: { request: adminAPI.accounts.batchRefresh, success: 'refreshTokenSuccess' }
  }
  function confirmBatch(name: keyof typeof actions) {
    const ids = [...selection.selectedIds.value]
    if (!ids.length) return
    const label = t(`admin.accounts.bulkActions.${name}`)
    const deleting = name === 'delete'
    const count = ids.length
    return confirmation.run({
      title: label, danger: true, confirmText: deleting ? t('common.delete') : label,
      message: t(deleting ? 'admin.accounts.bulkActions.confirmDelete' : 'admin.accounts.bulkActions.selected', { count })
    }, async isCurrent => {
      const action = actions[name]
      try {
        const result = await action.request(ids)
        if (!isCurrent()) return
        const { success, failed } = result
        if (failed) {
          app.showError(t('admin.accounts.bulkActions.partialSuccess', { success, failed }))
          const failedIds = result.failed_ids?.length ? result.failed_ids : result.errors?.map(item => item.account_id)
          if (failedIds?.length) selection.setSelectedIds(failedIds)
        } else {
          app.showSuccess(t(`admin.accounts.bulkActions.${action.success}`, { count: success }))
          selection.clear()
        }
        await reload()
      } catch (error) {
        if (isCurrent()) app.showError(extractApiErrorMessage(error, t('common.error')))
      }
    })
  }
  return { confirmation, confirmBatch }
}
