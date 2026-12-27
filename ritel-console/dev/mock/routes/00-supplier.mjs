import { ago, day } from '../fixtures.mjs'

const name = '北岸供应商'
const supplier = { id: 9, name, status: 'active', contact_name: '林夏', settlement_note: '月结', source: 'invite', default_settlement_rate: 0.8 }
const account = { id: 901, name: '北岸线路', platform: 'openai', status: 'active', review_status: 'approved', settlement_rate: 0.8,
  schedulable: true, supply_allow_distillation_group: false, supply_forbid_distillation: true, supply_forbid_coding_annotation: false }
const accounts = [account]
const today = { requests: 120, accrued_amount: 3.25 }
const groups = [{ id: 10, name: '标准线路', platform: 'openai', supply_distillation: false, supply_coding_annotation: false }]
let bindings = { rules: [{ platform: 'openai', model_pattern: 'gpt-', group_ids: [10] }], overrides: {} }
let revision = 1

// Supplier handlers return raw objects, including 201 for imports and 204 for settings.
export default ({ path, method, role, body, response }) => {
  const send = (data, status = 200) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
  if (role === 'admin') {
    if (path === '/admin/suppliers' && method === 'GET') return send({ items: [supplier] })
    if (path === '/admin/supplier-groups' && method === 'GET') return send({ items: groups })
    if (path === '/admin/supplier-board' && method === 'GET') {
      const member = { account_id: account.id, account_name: account.name, supplier_id: supplier.id, supplier_name: name,
        platform: account.platform, status: account.status, schedulable: true, supplier_paused: false, effective_rate: account.settlement_rate }
      return send({ groups: [{ group_id: 10, group_name: groups[0].name, accounts: [member] }],
        unbound: [{ ...member, account_id: 801, account_name: '西岸备用', reason: 'no_rule_matched' }] })
    }
    if (path === '/admin/supplier-settings') {
      if (method === 'GET') return send(bindings)
      if (method === 'PUT') {
        bindings = { rules: body.rules, overrides: body.overrides }
        return send(undefined, 204)
      }
    }
    if (path === '/admin/supplier-invite/regenerate' && method === 'POST') revision++
    else if (path !== '/admin/supplier-invite' || method !== 'GET') return
    const token = `fixture-invite-${revision}`
    return send({ token, register_path: `/register?supplier_invite=${token}` })
  }
  if (role !== 'supplier') return
  if (path === '/supplier/accounts' && method === 'POST') {
    const rows = (body.items ?? [body]).map(item => {
      const receipt = { id: 901 + accounts.length, review_status: 'approved', schedulable: true }
      accounts.unshift({ ...account, ...receipt, name: item.name, platform: item.platform, declared_rate: item.declared_rate })
      return receipt
    })
    return send(body.items ? { items: rows } : rows[0], 201)
  }
  if (method !== 'GET') return
  if (path === '/supplier/overview') return send({
    profile: { name, today, counts: { approved: accounts.length, pending: 0, rejected: 0 } },
    items: [{ platform: account.platform, rpm: 8, tpm: 3600, concurrency: 2 }],
  })
  if (path === '/supplier/accounts') return send({ items: accounts })
  if (path === '/supplier/rate-changes') return send({
    items: [{ id: 1, account_name: account.name, created_at: ago(45), old_rate: 1, new_rate: account.settlement_rate }],
  })
  if (path === '/supplier/usage' || path === '/supplier/billing') {
    return send({ items: [{ ...today, day: day(), account_name: account.name, model: 'demo-model' }] })
  }
}
