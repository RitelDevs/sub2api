// 管理员编辑和撤销授权只影响此处的副本，个人授权页的样本保持不变。
import keyRoutes from './10-keys.mjs'

const base = '/admin/oauth-apps'
const rows = structuredClone(keyRoutes({ path: base, role: 'admin', method: 'GET' }))
const grants = structuredClone(keyRoutes({ path: '/user/app-grants', role: 'user', method: 'GET' }))
let rotation = 0
const issue = () => ({ client_secret: `demo-only-${++rotation}` })
export default ({ path, method, body, role }) => {
  if (path !== base && !path.startsWith(base + '/')) return
  if (role !== 'admin') return { __status: 403 }
  if (path === base) {
    if (method === 'GET') return rows
    if (method !== 'POST') return { __status: 405 }
    if (rows.some(r => r.app.client_id === body.client_id)) return { __status: 409, message: '此 Client ID 已存在' }
    rows.push({ app: body, requests: 0, grants: 0, app_actual_cost: '0' })
    return issue()
  }
  const [client, op, id] = path.slice(base.length + 1).split('/')
  const row = rows.find(r => r.app.client_id === client)
  if (!row) return { __status: 404 }
  if (op === 'grants') {
    if (method === 'GET') return grants.filter(g => g.client_id === client)
    const index = grants.findIndex(g => g.client_id === client && g.id === Number(id))
    if (method !== 'DELETE' || index < 0) return { __status: 404 }
    grants.splice(index, 1)
    row.grants--
    return {}
  }
  if (op === 'rotate' && method === 'POST') return issue()
  if (method === 'PUT') {
    if (op === 'icon') row.app.icon = body.icon
    else row.app = body
    return row.app
  }
  if (!op && method === 'DELETE') {
    rows.splice(rows.indexOf(row), 1)
    for (let i=grants.length-1; i>=0; i--) if (grants[i].client_id === client) grants.splice(i,1)
    return {}
  }
  return { __status: 405 }
}
