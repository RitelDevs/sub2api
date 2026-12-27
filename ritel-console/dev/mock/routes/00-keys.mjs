import { ago, groups, keys, paged } from '../fixtures.mjs'

// 创建后接入页会按 ID 重新读取密钥。按角色保留本地改动，不修改其他页面共用的样本。
const copies = new Map()
let nextId = 899
export default ({ path, method, query, role, body }) => {
  const match = path.match(/^\/keys\/(\d+)$/)
  if (path !== '/keys' && !match) return
  if (!copies.has(role)) copies.set(role, [...keys])
  const items = copies.get(role)
  if (path === '/keys' && method === 'GET') {
    const group = Number(query.get('group_id'))
    return paged(group ? items.filter(item => item.group_ids.includes(group)) : items, query, ['name', 'key'])
  }
  const creating = path === '/keys' && method === 'POST'
  const index = items.findIndex(item => item.id === Number(match?.[1]))
  if (!creating && index < 0) return { __status: 404 }
  if (method === 'GET') return items[index]
  if (method === 'DELETE') { items.splice(index, 1); return {} }
  const base = creating ? {
    ...keys[0], id: nextId++, user_id: role === 'admin' ? 1 : 37, key: `sk-demo-not-a-real-key-${nextId}`,
    quota: 0, quota_used: 0, last_used_at: null, current_concurrency: 0, created_at: ago(0),
  } : items[index]
  const group = groups.find(item => item.id === (body?.group_id ?? base.group_id))
  if (!group) return { __status: 400 }
  const updated = { ...base, ...body, id: base.id, key: base.key, group, updated_at: ago(0),
    group_ids: body?.group_ids ?? (body?.group_id ? [group.id] : base.group_ids),
  }
  delete updated.custom_key
  if (body?.reset_quota) updated.quota_used = 0
  if (body?.reset_rate_limit) updated.usage_5h = updated.usage_1d = updated.usage_7d = 0
  if (creating) items.unshift(updated)
  else items[index] = updated
  return updated
}
