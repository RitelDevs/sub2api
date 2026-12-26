// 与其他后台页面共用人员样本，按 QQ 接口的状态枚举与筛选条件返回记录。
import people from './40-people.mjs'
import { paged } from '../fixtures.mjs'

export default context => {
  const { path, method, query } = context
  if (method !== 'GET' || !path.startsWith('/admin/qqbot/')) return
  const view = path.slice('/admin/qqbot/'.length)
  if (!['jobs', 'members', 'reward-codes', 'moderation-records'].includes(view) && !view.startsWith('records/')) return
  const sample = people({ ...context, query: new URLSearchParams({ page_size: '100' }) })
  if (!sample) return
  let rows = sample.items.map(item => ({ ...item }))
  if (view === 'jobs') {
    for (const row of rows) {
      if (row.status === 'succeeded') row.status = 'completed'
      if (row.kind === 'autonomous') row.kind = 'ambient_chat'
      if (row.kind === 'notification') row.kind = 'price_notification'
    }
    const kind = query.get('kind')
    if (kind) rows = rows.filter(row => kind === 'notifications' ? row.kind.endsWith('_notification') : row.kind === kind)
    for (const field of ['kind', 'status']) {
      const term = query.get(`query_${field}`)
      if (term) rows = rows.filter(row => row.site_query?.[field] === term)
    }
  }
  if (view.startsWith('records/')) {
    for (const row of rows) {
      if (row.status === 'pending') row.status = 'pending_reward'
      else row.rewarded_at = row.created_at
    }
    const term = query.get('search')?.trim().toLowerCase()
    if (term) rows = rows.filter(row => [row.participant, row.inviter].some(person => person &&
      [person.user_id, person.email, person.nickname, person.member_id].some(value => String(value ?? '').toLowerCase().includes(term))))
  }
  for (const key of ['group_id', 'member_id']) {
    const value = query.get(key)
    if (value) rows = rows.filter(row => row[key] === value)
  }
  const params = new URLSearchParams(query)
  if (view.startsWith('records/')) params.delete('search')
  return { ...sample, ...paged(rows, params, ['email', 'nickname', 'member_id', 'message_preview', 'id', 'app_id', 'code_hint', 'batch_name']) }
}
