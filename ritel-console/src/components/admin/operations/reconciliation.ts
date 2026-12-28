import type { AccountOpsGroup } from '@/api/admin/accountOps'
import { listChannelCostRecords, type ChannelCostRecord } from '@/api/admin/channelCostRecords'
import { readFundsLedger, type FundsLedgerSnapshot } from '@/api/admin/fundsLedger'
import { listUserRecharges, type UserRechargeRecord } from '@/api/admin/userRecharges'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'

export type Wallet = Pick<AccountOpsGroup, 'id' | 'name' | 'provider_id'>
export type WalletState = 'ready' | 'loading' | 'failed'
export type RechargeScope = 'all' | 'refunds' | 'missing' | 'withAmount'
export type Income = UserRechargeRecord & { included?: boolean }
export type Entry = { row: Income | ChannelCostRecord; ledger: boolean }
export const statusTones = new Map<string, BadgeTone>([
  ['PAID', 'info'], ['RECHARGING', 'info'], ['COMPLETED', 'success'], ['FAILED', 'danger'],
  ['REFUND_REQUESTED', 'primary'], ['REFUNDING', 'primary'], ['REFUND_PENDING', 'warning'],
  ['PARTIALLY_REFUNDED', 'violet'], ['REFUNDED', 'violet'], ['REFUND_FAILED', 'danger'],
])
export function hasRefund(row: Income) { return row.refund_amount != null || row.status.includes('REFUND') }
export function refundLabel(status: string) {
  return status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED' ? 'userRecharges.refund' : 'accountOps.desk.refundRecord'
}
export function maskedAccount(row: Income) {
  const local = Array.from(row.user_account.split('@')[0] || row.user_name)
  return local.length > 2 ? `${local[0]}•••${local.at(-1)}` : '•••'
}
export function maskedReference(id: string | number) {
  const value = String(id).split(':').at(-1)!
  return `•••${value.length > 3 ? value.slice(-3) : ''}`
}

// One bounded read per inspection. Time only narrows the request. Never infer identity
// from amount, account, wallet name or proximity, and never scan subsequent pages.
export async function counterpart({ row, ledger }: Entry, signal: AbortSignal) {
  if (ledger && 'channel_id' in row) {
    const page = await listChannelCostRecords({ channel_id: row.channel_id, payment_method: row.payment_method, page: 1 }, signal)
    return page.items.find(item => item.id === row.id && item.channel_id === row.channel_id)
  }
  const at = Date.parse(row.recharged_at)
  const range = { from: new Date(at).toISOString(), until: new Date(at + 1).toISOString(), page_size: 20 }
  if (ledger && 'source' in row) {
    const page = await listUserRecharges({ ...range, page: 1, source: row.source, method: row.method, search: '' }, signal)
    return page.items.find(item => item.id === row.id && item.user_id === row.user_id)
  }
  const snapshot: FundsLedgerSnapshot = await readFundsLedger({ ...range, income_page: 1, cost_page: 1 }, signal)
  return 'source' in row
    ? snapshot.income.items.find(item => item.id === row.id && item.user_id === row.user_id)
    : snapshot.costs.items.find(item => item.id === row.id && item.channel_id === row.channel_id)
}
