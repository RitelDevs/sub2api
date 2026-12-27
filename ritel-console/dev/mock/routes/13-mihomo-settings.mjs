// Local-only IP management fixture. Only the labels and counts survive edits.
import { ago } from '../fixtures.mjs'

const status = {
  installed: true, running: true, supported: true, busy: false, phase: 'running',
  endpoint: 'http://127.0.0.1:3101', use_once: false, subscription_download_mode: 'auto',
  country_filter: { mode: 'off', codes: [], allow_unknown: false }, country_codes: ['GB', 'SG', 'JP'],
  subscription_items: [{ id: 'demo', label: '示例线路', enabled: true, nodes: 2, cached: true, updated_at: ago(20) }],
  node_states: ['GB', 'SG', 'JP'].map((country_code, index) => ({
    name: `${country_code}-0${index + 1}`, country_code, state: 'enabled', dynamic: index === 2,
    subscription_ids: index === 2 ? [] : ['demo'], country_checked_at: ago(3),
  })),
}
let serial = 1
function snapshot() {
  const rows = status.node_states
  return { ...status, nodes: rows.length, subscriptions: status.subscription_items.length, dynamic_proxies: rows.filter(row => row.dynamic).length }
}
export default ({ path, method, body = {} }) => {
  if (!path.startsWith('/admin/system/mihomo')) return
  if (path.endsWith('/download-mode')) {
    status.subscription_download_mode = body.mode
    return snapshot()
  }
  if (path.endsWith('/nodes/static-proxies')) {
    const created = [], existing = []
    for (const node of status.node_states.filter(row => body.names.includes(row.name))) {
      (node.static_proxy ? existing : created).push(node.name)
      node.static_proxy = true
    }
    return { created, existing, failed: [] }
  }
  const check = path.match(/\/nodes\/([^/]+)\/(test|quality-check)$/)
  if (check) {
    const node = status.node_states.find(row => row.name === decodeURIComponent(check[1]))
    if (!node) return { __status: 404 }
    const ip = '192.0.2.42'
    node.check = { checked_at: Math.floor(Date.now() / 1000), latency_status: 'success', latency_ms: 82, ip_address: ip, country_code: node.country_code }
    if (check[2] === 'test') return { success: true, message: 'OK', latency_ms: 82, ip_address: ip, country_code: node.country_code }
    return { score: 96, grade: 'A', summary: '模拟检查完成', exit_ip: ip, base_latency_ms: 82, country_code: node.country_code, items: [{ target: 'base_connectivity', status: 'pass', latency_ms: 82 }] }
  }
  if (path !== '/admin/system/mihomo') return
  if (method === 'GET') return snapshot()
  const [action, id] = body.action.split('/')
  const source = status.subscription_items.find(row => row.id === id)
  const node = status.node_states.find(row => row.name === id)
  if (action === 'country_filter') status.country_filter = body.country_filter
  if (action.startsWith('once_')) status.use_once = action === 'once_on'
  if (action === 'subscription_add') {
    for (const url of body.subscriptions.filter(Boolean)) {
      const key = `sample-${++serial}`
      status.subscription_items.push({ id: key, label: body.name || new URL(url).hostname, enabled: true, nodes: 1, cached: true, updated_at: ago(0) })
      status.node_states.push({ name: `SG-${serial}`, country_code: 'SG', state: 'enabled', subscription_ids: [key] })
    }
  }
  if (source) {
    if (action === 'subscription_remove') {
      status.subscription_items = status.subscription_items.filter(row => row !== source)
      status.node_states = status.node_states.filter(row => !row.subscription_ids?.includes(id))
    }
    if (action === 'subscription_rename' || action === 'subscription_update') source.label = body.name || source.label
    if (action === 'subscription_enable' || action === 'subscription_disable') source.enabled = action === 'subscription_enable'
    source.updated_at = ago(0)
  }
  if (action === 'dynamic_replace') status.node_states = status.node_states.filter(row => !row.dynamic)
  if (action === 'dynamic_replace' || action === 'dynamic_append') {
    for (let i = 0; i < body.dynamic_proxies.length; i++) status.node_states.push({ name: `Dynamic-${++serial}`, state: 'enabled', dynamic: true })
  }
  if (action === 'dynamic_remove') status.node_states = status.node_states.filter(row => row !== node)
  if (node && (action === 'recover' || action === 'disable')) node.state = action === 'disable' ? 'disabled' : 'enabled'
  return snapshot()
}
