import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { onScopeDispose, reactive, ref, type Ref } from 'vue'
import type { Account, AccountListItem } from '@/types'
import type { useAccountSelection } from './useAccountSelection'

const normalizeBulkSchedulableResult = (
  result: {
    success?: number
    failed?: number
    success_ids?: number[]
    failed_ids?: number[]
    results?: Array<{ account_id: number; success: boolean }>
  },
  accountIds: number[]
) => {
  const responseSuccessIds = Array.isArray(result.success_ids) ? result.success_ids : []
  const responseFailedIds = Array.isArray(result.failed_ids) ? result.failed_ids : []
  if (responseSuccessIds.length > 0 || responseFailedIds.length > 0) {
    return {
      successIds: responseSuccessIds,
      failedIds: responseFailedIds,
      successCount: typeof result.success === 'number' ? result.success : responseSuccessIds.length,
      failedCount: typeof result.failed === 'number' ? result.failed : responseFailedIds.length,
      hasIds: true,
      hasCounts: true
    }
  }

  const results = Array.isArray(result.results) ? result.results : []
  if (results.length > 0) {
    const successIds = results.filter(item => item.success).map(item => item.account_id)
    const failedIds = results.filter(item => !item.success).map(item => item.account_id)
    return {
      successIds,
      failedIds,
      successCount: typeof result.success === 'number' ? result.success : successIds.length,
      failedCount: typeof result.failed === 'number' ? result.failed : failedIds.length,
      hasIds: true,
      hasCounts: true
    }
  }

  const hasExplicitCounts = typeof result.success === 'number' || typeof result.failed === 'number'
  const successCount = typeof result.success === 'number' ? result.success : 0
  const failedCount = typeof result.failed === 'number' ? result.failed : 0
  if (hasExplicitCounts && failedCount === 0 && successCount === accountIds.length && accountIds.length > 0) {
    return {
      successIds: accountIds,
      failedIds: [],
      successCount,
      failedCount,
      hasIds: true,
      hasCounts: true
    }
  }

  return {
    successIds: [],
    failedIds: [],
    successCount,
    failedCount,
    hasIds: false,
    hasCounts: hasExplicitCounts
  }
}

export function useAccountScheduling(
  accounts: Ref<AccountListItem[]>,
  selection: Pick<ReturnType<typeof useAccountSelection>, 'selectedIds' | 'setSelectedIds' | 'clear'>,
  load: (options?: { refreshTodayStats: boolean }) => Promise<void>,
  enterAutoRefreshSilentWindow: () => void
) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const { selectedIds } = selection
  const togglingSchedulableIds = reactive(new Set<number>())
  const busy = ref(false)
  let disposed = false
  const updateSchedulableInList = (accountIds: number[], schedulable: boolean) => {
    if (accountIds.length === 0) return
    const idSet = new Set(accountIds)
    accounts.value = accounts.value.map((account) => (idSet.has(account.id) ? { ...account, schedulable } : account))
  }
  const timerRefreshKey = ref(0)
  let timerListRefresh: ReturnType<typeof setTimeout> | undefined
  const handleTimerExecuted = () => {
    if (timerListRefresh !== undefined) return
    timerListRefresh = setTimeout(() => {
      timerListRefresh = undefined
      void load({ refreshTodayStats: false })
    }, 150)
  }
  const handleBulkToggleSchedulable = async (schedulable: boolean) => {
    if (busy.value || !selectedIds.value.length) return
    const accountIds = selectedIds.value
    if (accountIds.some(id => togglingSchedulableIds.has(id))) return
    busy.value = true
    accountIds.forEach(id => togglingSchedulableIds.add(id))
    try {
      const result = await adminAPI.accounts.bulkUpdate(accountIds, { schedulable })
      if (disposed) return
      timerRefreshKey.value++
      enterAutoRefreshSilentWindow()
      const { successIds, failedIds, successCount, failedCount, hasIds, hasCounts } = normalizeBulkSchedulableResult(result, accountIds)
      if (!hasIds && !hasCounts) {
        appStore.showError(t('admin.accounts.bulkSchedulableResultUnknown'))
        void load()
        return
      }
      if (successIds.length > 0) {
        updateSchedulableInList(successIds, schedulable)
      }
      if (successCount > 0 && failedCount === 0) {
        const message = schedulable
          ? t('admin.accounts.bulkSchedulableEnabled', { count: successCount })
          : t('admin.accounts.bulkSchedulableDisabled', { count: successCount })
        appStore.showSuccess(message)
      }
      if (failedCount > 0) {
        const message = t('admin.accounts.bulkSchedulablePartial', { success: successCount, failed: failedCount })
        appStore.showError(message)
        if (selectedIds.value === accountIds && failedIds.length) selection.setSelectedIds(failedIds)
      } else if (hasIds && selectedIds.value === accountIds) selection.clear()
    } catch (error) {
      console.error('Failed to bulk toggle schedulable:', error)
      if (!disposed) appStore.showError(t('common.error'))
    } finally {
      busy.value = false
      accountIds.forEach(id => togglingSchedulableIds.delete(id))
    }
  }
  const handleToggleSchedulable = async (a: Account) => {
    if (togglingSchedulableIds.has(a.id)) return
    const nextSchedulable = !a.schedulable
    togglingSchedulableIds.add(a.id)
    try {
      const updated = await adminAPI.accounts.setSchedulable(a.id, nextSchedulable)
      if (disposed) return
      timerRefreshKey.value++
      updateSchedulableInList([a.id], updated?.schedulable ?? nextSchedulable)
      enterAutoRefreshSilentWindow()
    } catch (error) {
      console.error('Failed to toggle schedulable:', error)
      appStore.showError(t('admin.accounts.failedToToggleSchedulable'))
    } finally {
      togglingSchedulableIds.delete(a.id)
    }
  }

  onScopeDispose(() => { disposed = true; clearTimeout(timerListRefresh) })
  return { timerRefreshKey, busy, togglingSchedulableIds, handleToggleSchedulable, handleBulkToggleSchedulable, handleTimerExecuted }
}
