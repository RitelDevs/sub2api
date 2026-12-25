import type { Account } from '@/types'

// Mirrors Account.IsExcelBPSEnabled on the backend, apart from the pending
// authorization state, which callers present differently.
export function isExcelBPSEligible(account: Account | null): boolean {
  if (!account || account.platform !== 'openai' || account.type !== 'oauth' || account.parent_account_id != null ||
      account.extra?.openai_excel_bps !== true) return false
  const credential = (key: string) => {
    const value = account.credentials?.[key]
    return typeof value === 'string' ? value.trim().toLowerCase() : ''
  }
  const authMode = credential('auth_mode')
  const isPAT = (mode: string) => mode === 'personalaccesstoken' || mode === 'personal_access_token'
  if (authMode === 'agentidentity' || isPAT(authMode) || isPAT(credential('openai_auth_mode'))) return false
  return credential('plan_type') !== 'free' && account.extra.openai_siwc !== true
}
