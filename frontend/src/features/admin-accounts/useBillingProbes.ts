import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { onMounted, onScopeDispose, ref } from 'vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { Account, UpstreamBillingProbeSnapshot } from '@/types'
import type { useAccountList } from './useAccountList'

export function useBillingProbes({ accounts, billing, auto: { silence } }: Pick<ReturnType<typeof useAccountList>, 'accounts' | 'billing' | 'auto'>,
  patch: (account: Account) => void) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const batchBusy = ref(false)
  let disposed = false
  onScopeDispose(() => { disposed = true })
  const probingUpstreamBilling = billing.probing
  const upstreamBillingProbeGloballyEnabled = ref<boolean>()
  const loadUpstreamBillingProbeGlobalState = async () => {
    try {
      const settings = await adminAPI.accounts.getUpstreamBillingProbeSettings()
      upstreamBillingProbeGloballyEnabled.value = settings.enabled
    } catch (error) {
      console.error('Failed to load upstream billing probe settings:', error)
    }
  }

  const patchUpstreamBillingSnapshot = (accountID: number, snapshot: UpstreamBillingProbeSnapshot) => {
    const account = accounts.value.find(item => item.id === accountID)
    if (!account) return
    billing.now.value = Date.now()
    patch({
      ...account,
      ...(typeof snapshot.synced_rate_multiplier === 'number'
        ? { rate_multiplier: snapshot.synced_rate_multiplier }
        : {}),
      extra: { ...account.extra, upstream_billing_probe: snapshot }
    })
  }
  const refreshAccountsAfterUpstreamBillingProbe = async () => {
    silence()
    // Cost may change even when the active sort does not depend on upstream rates.
    await billing.refresh(true)
  }
  const handleProbeUpstreamBilling = async (account: Account) => {
    if (probingUpstreamBilling.has(account.id)) return
    probingUpstreamBilling.add(account.id)
    try {
      const result = await adminAPI.accounts.probeUpstreamBilling(account.id)
      if (disposed) return
      if (result.snapshot) {
        patchUpstreamBillingSnapshot(account.id, result.snapshot)
        await refreshAccountsAfterUpstreamBillingProbe()
      }
    } catch (error) {
      console.error('Failed to probe upstream billing:', error)
      appStore.showError(extractApiErrorMessage(error, t('admin.accounts.upstreamBilling.probeFailed')))
    } finally {
      probingUpstreamBilling.delete(account.id)
    }
  }
  const handleBulkProbeUpstreamBilling = async (accountIDs: number[]) => {
    if (accountIDs.some(id => probingUpstreamBilling.has(id))) return
    if (accountIDs.length === 0) {
      appStore.showError(t('admin.accounts.upstreamBilling.noEligibleAccounts'))
      return
    }
    if (accountIDs.length > 20) {
      appStore.showError(t('admin.accounts.upstreamBilling.batchLimit'))
      return
    }
    if (batchBusy.value) return
    batchBusy.value = true
    accountIDs.forEach(id => probingUpstreamBilling.add(id))
    try {
      const results = await adminAPI.accounts.probeUpstreamBillingBatch(accountIDs)
      if (disposed) return
      let patched = false
      results.forEach(result => {
        if (result.snapshot) {
          patchUpstreamBillingSnapshot(result.account_id, result.snapshot)
          patched = true
        }
      })
      if (patched) await refreshAccountsAfterUpstreamBillingProbe()
      const failed = results.filter(result => result.error).length
      if (failed > 0) {
        appStore.showError(t('admin.accounts.upstreamBilling.batchPartial', { success: results.length - failed, failed }))
      } else {
        appStore.showSuccess(t('admin.accounts.upstreamBilling.batchCompleted', { count: results.length }))
      }
    } catch (error) {
      console.error('Failed to probe upstream billing in batch:', error)
      appStore.showError(extractApiErrorMessage(error, t('admin.accounts.upstreamBilling.probeFailed')))
    } finally {
      batchBusy.value = false
      accountIDs.forEach(id => probingUpstreamBilling.delete(id))
    }
  }

  onMounted(loadUpstreamBillingProbeGlobalState)
  return { probingUpstreamBilling, upstreamBillingProbeGloballyEnabled, batchBusy, handleBulkProbeUpstreamBilling, handleProbeUpstreamBilling, loadUpstreamBillingProbeGlobalState }
}
