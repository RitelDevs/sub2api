import { ago, paged } from '../fixtures.mjs'

// 旧渠道维护页仍可单独挂载。目录改动仅在对应渠道内生效。
const catalogs = new Map()
function catalog(id) {
  if (!catalogs.has(id)) catalogs.set(id, {
    revision: 1, nextId: 2, upstreams: [{ id: 1, name: '北线中转' }],
    accounts: ['Astra 主账号', 'Terra 中转'].map((name, i) => ({ id: i ? 403 : 401, name, platform: 'openai', status: 'active', schedulable: true, concurrency: 10, upstream_id: i, eligible: true })),
  })
  return catalogs.get(id)
}
function edit(data, body) {
  if (body.revision !== data.revision) return { __status: 409 }
  const member = data.accounts.find(a => a.id === body.account_id)
  const item = data.upstreams.find(u => u.id === body.upstream_id)
  switch (body.action) {
    case 'assign': case 'detach':
      if (!member || member.upstream_id !== body.expected_upstream_id || (body.action === 'assign' && !item)) return { __status: 409 }
      member.upstream_id = body.action === 'assign' ? item.id : 0
      break
    case 'create_upstream': data.upstreams.push({ id: data.nextId++, name: body.name }); break
    case 'update_upstream': if (!item) return { __status: 404 }; item.name = body.name; break
    case 'delete_upstream':
      if (!item || data.accounts.some(a => a.upstream_id === item.id)) return { __status: 409 }
      data.upstreams.splice(data.upstreams.indexOf(item), 1)
      break
    default: return { __status: 400 }
  }
  return { revision: ++data.revision }
}
export default ({ path, method, body, query }) => {
  const match = path.match(/^\/admin\/channels\/(\d+)\/operations$/)
  if (match) {
    const data = catalog(Number(match[1]))
    if (method === 'POST') return edit(data, body)
    const membership = query.get('membership')
    const accounts = paged(data.accounts.filter(a => !membership || membership === 'all' || Boolean(a.upstream_id) === (membership === 'assigned')),query)
    const upstreams = paged(data.upstreams, new URLSearchParams({ page: query.get('upstream_page') || '1', search: query.get('upstream_search') || '' }))
    return { revision: data.revision, accounts: accounts.items, total: accounts.total, upstreams: upstreams.items.map(u => ({...u,members:data.accounts.filter(a => a.upstream_id === u.id).length})), upstream_total: upstreams.total }
  }
  if (path !== '/admin/channels/operations/snapshot') return
  const scope = Object.fromEntries(query)
  for (const k of ['channel_id','upstream_id','account_id','group_id']) scope[k] = Number(scope[k]) || 0
  const section = data => ({status:'ready',queried_at:ago(0),data})
  const metrics = {requests:420,samples:412,unknown_samples:8,duration_samples:420,p50_ms:420,p90_ms:908,p95_ms:1290,duration_p90_ms:3750,latest_sample_at:ago(2)}
  const data = catalog(scope.channel_id)
  const items = scope.dimension === 'channel' ? [{id:100,name:'通用模型'}] : scope.dimension === 'account' ? data.accounts.filter(a => !scope.account_id || a.id === scope.account_id) : data.upstreams
  const rows = items.map(item => ({...metrics, dimension_id:item.id,name:item.name}))
  const summary = {...metrics}
  for (const k of ['requests','samples','unknown_samples','duration_samples']) summary[k] *= rows.length
  return {scope,from:scope.from,until:scope.until,model_scope:scope.model_scope,
    usage:section({source:'usage_logs',attribution:'current',latency_measurement:'legacy_forward',summary,rows,total:rows.length,lineage:[],lineage_total:0,error_rate:null,error_scope:'unsupported'}),
    capacity:section({source:'accounts',scope:'current',accounts:2,schedulable:2,configured_concurrency:20}),
    quality:section({source:'scheduled_test_results',scope:'current',summary:{rounds:0,passed:0,degraded:0,inconclusive:0,latest_sample_at:null},rows:[],has_more:false}),
    errors:section({source:'ops_error_logs',scope:'current',records:0,upstream_5xx:0,latest_sample_at:null,rows:[],bucket_total:0,error_rate:null}) }
}
