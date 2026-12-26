// 管理页使用独立副本，编辑、复制和排序不会改变其他页面的共享样本。
import { ago, groups, models, paged, users } from '../fixtures.mjs'

const rows = groups.map(group => ({ ...group, ...(group.id === 11 ? {
  subscription_type: 'subscription', is_exclusive: true, daily_limit_usd: 100, monthly_limit_usd: 2400,
} : {}) }))
let nextId = Math.max(...rows.map(row => row.id)) + 1
const overrides = new Map()
const policies = new Map()
const fields = { 'rate-multipliers': 'rate_multiplier', 'rpm-overrides': 'rpm_override', 'user-denied-models': 'denied_models' }
function member(user) {
  return { user_id: user.id, user_name: user.username, user_email: user.email, user_notes: '', user_status: user.status }
}
function create(input) {
  const row = { status: 'active', is_exclusive: false, subscription_type: 'standard', account_count: 0, active_account_count: 0, rate_limited_account_count: 0,
    ...input, id: nextId++, sort_order: rows.length, created_at: ago(0), updated_at: ago(0) }
  rows.push(row)
  return row
}
export default function groupRoute({ path, method, query, body }) {
  if (!path.startsWith('/admin/groups')) return
  if (path === '/admin/groups' && method === 'POST') return create(body)
  if (path === '/admin/groups' || path === '/admin/groups/all') {
    const all = path.endsWith('/all')
    const matches = rows.filter(row => (!query.get('platform') || query.get('platform') === row.platform) &&
      (!query.has('is_exclusive') || String(row.is_exclusive) === query.get('is_exclusive')))
    const key = query.get('sort_by') || 'sort_order'
    const direction = query.get('sort_order') === 'desc' ? -1 : 1
    matches.sort((a, b) => direction * String(a[key]).localeCompare(String(b[key]), 'zh', { numeric: true }))
    return all ? matches : paged(matches, query, ['name', 'description'])
  }
  if (path === '/admin/groups/sort-order') {
    for (const { id, sort_order } of body.updates) {
      const row = rows.find(group => group.id === id)
      if (row) row.sort_order = sort_order
    }
    return { message: 'OK' }
  }
  if (path === '/admin/groups/live-capability') return { supported: true }
  if (path === '/admin/groups/usage-summary') return rows.map(({ id }, i) => ({ group_id: id, today_cost: 110 / (i + 1), yesterday_cost: 98 / (i + 1), total_cost: 965 / (i + 1) }))
  if (path === '/admin/groups/capacity-summary') return rows.map(({ id, account_count }, i) => ({ group_id: id, concurrency_used: i + 1, concurrency_max: account_count * 10, sessions_used: i, sessions_max: account_count * 5, rpm_used: (i + 1) * 10, rpm_max: account_count * 100 }))
  const match = path.match(/^\/admin\/groups\/(\d+)(?:\/([\w-]+))?$/)
  if (!match) return
  const id = Number(match[1]), action = match[2]
  const row = rows.find(group => group.id === id)
  if (action === 'model-allowlist-candidates') {
    const platform = query.get('platform') || row?.platform
    const prefix = { openai: 'gpt-', anthropic: 'claude-', gemini: 'gemini-', deepseek: 'deepseek-' }[platform]
    return { models: prefix ? models.filter(model => model.startsWith(prefix)) : models }
  }
  if (!row) return { __status: 404 }
  if (action === 'duplicate') return create({ ...row, name: `${row.name} 副本` })
  if (action === 'anti-distillation') {
    if (method === 'PUT') policies.set(id, body)
    return policies.get(id) ?? { enabled: false, pause_minutes: 30 }
  }
  if (Object.hasOwn(fields, action)) {
    if (!overrides.has(id)) overrides.set(id, [{ ...member(users[0]), rate_multiplier: .85, rpm_override: 90, denied_models: [models[0]] }])
    const entries = overrides.get(id), field = fields[action]
    if (method === 'GET') return entries
    for (const entry of entries) entry[field] = null
    for (const input of body?.entries ?? []) {
      let entry = entries.find(value => value.user_id === input.user_id)
      if (!entry) {
        const user = users.find(value => value.id === input.user_id)
        if (!user) continue
        entry = member(user)
        entries.push(entry)
      }
      entry[field] = input[field]
    }
    return { message: 'OK' }
  }
  if (action) return
  if (method === 'DELETE') { rows.splice(rows.indexOf(row), 1); return { message: 'OK' } }
  if (method === 'PUT') Object.assign(row, body, { id, updated_at: ago(0) })
  return row
}
