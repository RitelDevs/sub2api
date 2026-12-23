import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { onScopeDispose, reactive, ref, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { Account, AccountListItem } from '@/types'

export function useAccountActions(accounts: Ref<AccountListItem[]>, revision: () => number,
  handleAccountUpdated: (account: Account) => void, reload: () => Promise<void>) {
  const auth = useAuthStore()
  const appStore = useAppStore()
  const { t } = useI18n()
  const syncingUpstreamGroup = reactive(new Set<number>())
  let accountViewDisposed = false
  onScopeDispose(() => { accountViewDisposed = true })
  const gatewayModelSyncIds = ref(new Set<number>())
  const syncGatewayModels = async (account: AccountListItem) => {
    if (!auth.isAdmin || account.type !== 'gateway' || gatewayModelSyncIds.value.has(account.id)) return
    gatewayModelSyncIds.value.add(account.id)
    try {
      const result = await adminAPI.accounts.syncUpstreamModels(account.id, { apply: true, whitelist_only: true })
      if (!result.applied || result.skipped) {
        appStore.showWarning(t('admin.accounts.syncUpstreamModelsUnverified'))
        return
      }
      appStore.showSuccess(t('admin.accounts.batchUpstream.saved'))
      reload()
    } catch (error) {
      appStore.showError(extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed')))
    } finally {
      gatewayModelSyncIds.value.delete(account.id)
    }
  }

  // Only compare connection settings here. The server guard also covers secrets
  // omitted from lite rows and checks the row version inside the write transaction.
  const upstreamGroupSource = (account: AccountListItem) => JSON.stringify({
    platform: account.platform, type: account.type, proxy_id: account.proxy_id ?? null,
    credentials: account.credentials
  })
  const syncUpstreamGroup = async (account: AccountListItem) => {
    if (syncingUpstreamGroup.has(account.id)) return
    const original = { name: account.name, notes: account.notes, source: upstreamGroupSource(account) }
    const contextVersion = revision()
    syncingUpstreamGroup.add(account.id)
    try {
      const fields = await adminAPI.accounts.previewUpstreamGroup({ account_id: account.id })
      const current = accounts.value.find(item => item.id === account.id)
      if (accountViewDisposed || contextVersion !== revision() || !current || upstreamGroupSource(current) !== original.source) return
      if (!fields.name && !fields.notes) {
        appStore.showInfo(t('admin.accounts.upstreamBilling.groupUnavailable'))
        return
      }
      if (current.name !== original.name || fields.name === current.name) delete fields.name
      if (current.notes !== original.notes || fields.notes === current.notes) delete fields.notes
      if (fields.name || fields.notes) {
        // An older server cannot provide concurrency protection; never fall back
        // to the unconditional PATCH that caused delayed previews to overwrite edits.
        if (!fields.upstream_group_guard) {
          appStore.showError(t('admin.accounts.upstreamBilling.groupFailed'))
          return
        }
        const updated = await adminAPI.accounts.update(account.id, fields)
        if (accountViewDisposed || contextVersion !== revision()) return
        if (accounts.value.find(item => item.id === account.id) === current) handleAccountUpdated(updated)
      }
      appStore.showSuccess(t('admin.accounts.upstreamBilling.groupSynced'))
    } catch (error) {
      if (!accountViewDisposed && contextVersion === revision()) appStore.showError(extractApiErrorMessage(error, t('admin.accounts.upstreamBilling.groupFailed')))
    } finally {
      syncingUpstreamGroup.delete(account.id)
    }
  }
  const duplicatingAccountIDs = new Set<number>()
  const handleDuplicateAccount = async (a: Account) => {
    if (duplicatingAccountIDs.has(a.id)) return
    duplicatingAccountIDs.add(a.id)
    try {
      const duplicate = await adminAPI.accounts.duplicate(a.id)
      appStore.showSuccess(t('admin.accounts.duplicateSuccess', { name: duplicate.name }))
      reload()
    } catch (error: any) {
      console.error('Failed to duplicate account:', error)
      appStore.showError(error?.message || t('admin.accounts.duplicateFailed'))
    } finally {
      duplicatingAccountIDs.delete(a.id)
    }
  }
  const lastManualRefreshAt = new Map<number, number>()
  const MANUAL_REFRESH_WARN_INTERVAL_MS = 60_000

  const handleRefresh = async (a: Account) => {
    // 只提醒不阻拦：短时间内反复手动刷新可能与后台自动刷新竞争同一份轮换令牌
    const lastAt = lastManualRefreshAt.get(a.id) ?? 0
    if (Date.now() - lastAt < MANUAL_REFRESH_WARN_INTERVAL_MS) {
      appStore.showWarning(t('admin.accounts.refreshTokenFrequentWarning'))
    }
    lastManualRefreshAt.set(a.id, Date.now())
    try {
      const result = await adminAPI.accounts.refreshCredentials(a.id)
      handleAccountUpdated(result.account)
      if (result.warning) appStore.showWarning(result.message)
    } catch (error) {
      console.error('Failed to refresh credentials:', error)
    }
  }
  const handleRecoverState = async (a: Account) => {
    try {
      const updated = await adminAPI.accounts.recoverState(a.id)
      handleAccountUpdated(updated)
      appStore.showSuccess(t('admin.accounts.recoverStateSuccess'))
    } catch (error: any) {
      console.error('Failed to recover account state:', error)
      appStore.showError(error?.message || t('admin.accounts.recoverStateFailed'))
    }
  }
  const handleResetQuota = async (a: Account) => {
    try {
      const updated = await adminAPI.accounts.resetAccountQuota(a.id)
      handleAccountUpdated(updated)
      appStore.showSuccess(t('common.success'))
    } catch (error) {
      console.error('Failed to reset quota:', error)
    }
  }

  const privacyResultMessageKey = (account: Account): { type: 'success' | 'error'; key: string } => {
    const mode = typeof account.extra?.privacy_mode === 'string' ? account.extra.privacy_mode : ''
    if (account.platform === 'openai') {
      switch (mode) {
        case 'training_off':
          return { type: 'success', key: 'admin.accounts.privacyTrainingOff' }
        case 'training_set_cf_blocked':
          return { type: 'error', key: 'admin.accounts.privacyCfBlocked' }
        default:
          return { type: 'error', key: 'admin.accounts.privacyFailed' }
      }
    }
    if (account.platform === 'antigravity') {
      if (mode === 'privacy_set') {
        return { type: 'success', key: 'admin.accounts.privacyAntigravitySet' }
      }
      return { type: 'error', key: 'admin.accounts.privacyAntigravityFailed' }
    }
    return { type: 'error', key: 'admin.accounts.privacyFailed' }
  }

  const handleSetPrivacy = async (a: Account) => {
    try {
      const updated = await adminAPI.accounts.setPrivacy(a.id)
      handleAccountUpdated(updated)
      const result = privacyResultMessageKey(updated)
      if (result.type === 'success') {
        appStore.showSuccess(t(result.key))
      } else {
        appStore.showError(t(result.key))
      }
    } catch (error: any) {
      console.error('Failed to set privacy:', error)
      appStore.showError(error?.response?.data?.message || t('admin.accounts.privacyFailed'))
    }
  }
  const onRevertFallback = async (a: Account) => {
    try {
      await adminAPI.accounts.revertProxyFallback(a.id)
      appStore.showSuccess(t('admin.accounts.revertProxySuccess'))
      reload()
    } catch (error: any) {
      console.error('Failed to revert proxy fallback:', error)
      appStore.showError(error?.response?.data?.message || t('admin.accounts.revertProxyFailed'))
    }
  }

  const commands = {
    duplicate: handleDuplicateAccount,
    'refresh-token': handleRefresh,
    'recover-state': handleRecoverState,
    'reset-quota': handleResetQuota,
    'set-privacy': handleSetPrivacy
  }
  return { commands, gatewayModelSyncIds, syncGatewayModels, syncingUpstreamGroup, syncUpstreamGroup, onRevertFallback }
}
