import { ago, day } from '../fixtures.mjs'

const name = '北岸供应商'
const account = { id: 901, name: '北岸线路', platform: 'openai', status: 'active', review_status: 'approved', settlement_rate: 0.8,
  schedulable: true, supply_allow_distillation_group: false, supply_forbid_distillation: true, supply_forbid_coding_annotation: false }
const today = { requests: 120, accrued_amount: 3.25 }

export default ({ path, method, role }) => {
  if (method !== 'GET') return
  if (role === 'admin' && path === '/admin/suppliers') {
    return { items: [{ id: 9, name, status: 'active', contact_name: '林夏', settlement_note: '月结' }] }
  }
  if (role !== 'supplier') return
  if (path === '/supplier/overview') return {
    profile: { name, today, counts: { approved: 1, pending: 0, rejected: 0 } },
    items: [{ platform: account.platform, rpm: 8, tpm: 3600, concurrency: 2 }],
  }
  if (path === '/supplier/accounts') return { items: [account] }
  if (path === '/supplier/rate-changes') return {
    items: [{ id: 1, account_name: account.name, created_at: ago(45), old_rate: 1, new_rate: account.settlement_rate }],
  }
  if (path === '/supplier/usage' || path === '/supplier/billing') {
    return { items: [{ ...today, day: day(), account_name: account.name, model: 'demo-model' }] }
  }
}
