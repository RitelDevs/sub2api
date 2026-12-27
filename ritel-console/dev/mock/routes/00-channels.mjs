// 虚构数据只在当前 mock 进程中保留，供编辑、保存后回读和下钻使用。
import { ago, groups, models, paged } from '../fixtures.mjs'
import modelRoutes from './20-models.mjs'
import recordRoutes from './00-records.mjs'
import { settings } from './00-shared.mjs'

const prices = models.map((model, i) => ({
  model, source: ['synced', 'manual', 'builtin', 'file'][i % 4], litellm_provider: ['openai', 'openai', 'openai', 'anthropic', 'anthropic', 'gemini', 'deepseek'][i],
  input_cost_per_token: (i + 1) * 1e-6, output_cost_per_token: (i + 1) * 4e-6,
  cache_read_input_token_cost: (i + 1) * 1e-7, cache_creation_input_token_cost: i === 3 ? 5e-6 : 0,
}))
const inherited = new Map(prices.map(row => [row.model, { ...row, source: row.source === 'manual' ? 'builtin' : row.source }]))
const reference = 'https://models.dev/api.json'
const status = { revision: 1, url: 'https://basellm.github.io/llm-metadata/api/newapi/ratio_config-v1-base.json', minutes: 60, hash: 'b496129af658', pending_hash: '', checked_at: ago(33), applied_at: ago(1470), result: '' }
const catalog = { managed: true, status, rows: prices, changes: [], reference_urls: [reference], reference_sources: [{ url: reference, hash: 'f6e81f742c90' }] }
function preview() {
  status.checked_at = ago(0)
  status.result = `OK · ${prices.length} models · 0 unsupported`
  status.pending_hash = `catalog-${status.revision}`
  catalog.changes = prices.slice(0, 2).map((before, i) => {
    const after = { ...before, source: 'synced', output_cost_per_token: Number((before.output_cost_per_token * 1.25).toPrecision(12)) }
    const verification = i ? 'different' : 'matched'
    return { model: before.model, before, after, kind: 'changed', conflict: before.source === 'manual', verification, evidence: [{ url: reference, status: verification, price: i ? { ...after, output_cost_per_token: Number((after.output_cost_per_token * .9).toPrecision(12)) } : after }] }
  })
}
preview()
function setPrice(model, row) {
  const at = prices.findIndex(item => item.model === model)
  if (at < 0) { if (row) prices.push(row) }
  else if (row) prices[at] = row
  else prices.splice(at, 1)
}
const conflict = { __status: 409, message: '版本已更新，请重新读取。' }
function updateCatalog(action, body) {
  if (body.revision !== status.revision) return conflict
  if (action === 'apply' && body.hash !== status.pending_hash) return conflict
  status.revision++
  if (action === 'preview') { preview(); return {} }
  if (action === 'source') Object.assign(status, { url: body.url, minutes: body.minutes, result: '' })
  if (action === 'model') setPrice(body.model, body.reset ? inherited.get(body.model) : {
    model: body.model, source: 'manual', litellm_provider: body.provider, input_cost_per_token: body.input / 1e6,
    output_cost_per_token: body.output / 1e6, cache_read_input_token_cost: body.read / 1e6, cache_creation_input_token_cost: body.write / 1e6,
  })
  if (action === 'apply') {
    for (const change of catalog.changes) {
      const selection = body.selections[change.model]
      if (!selection) continue
      const row = selection === 'primary' ? change.after : change.evidence.find(item => item.url === selection)?.price
      if (row) { setPrice(change.model, row); inherited.set(change.model, row) }
    }
    status.hash = status.pending_hash
    status.applied_at = ago(0)
  }
  status.pending_hash = ''
  catalog.changes = []
  return {}
}

function rule(model, billing_mode = 'token', per_request_price = null) {
  const source = prices.find(row => row.model === model)
  return { platform: source?.litellm_provider ?? 'openai', models: [model], billing_mode, intervals: [], time_pricing: null,
    input_price: source?.input_cost_per_token ?? null, output_price: source?.output_cost_per_token ?? null,
    cache_read_price: source?.cache_read_input_token_cost ?? null, cache_write_price: source?.cache_creation_input_token_cost ?? null,
    image_input_price: null, image_output_price: null, per_request_price }
}
let nextId = 100
const createChannel = data => ({ id: nextId++, status: 'active', group_ids: [], description: '', model_pricing: [], model_mapping: {}, billing_model_source: 'requested', restrict_models: false, apply_pricing_to_account_stats: false, account_stats_pricing_rules: [], created_at: ago(0), updated_at: ago(0), ...data })
const sale = {
  ...rule(models[0]), platform: 'openai', input_price: 4.8e-6, output_price: 24e-6,
  cache_write_price: 6e-6, cache_write_12h_price: 12e-6, cache_read_price: .24e-6,
  sale_discount: { multiplier: .6, input_price: 8e-6, output_price: 40e-6, cache_write_price: 10e-6, cache_write_12h_price: 20e-6, cache_read_price: .4e-6 },
}
const channels = [
  createChannel({ name: '通用模型', description: '文本与推理', group_ids: [10], model_pricing: [sale, rule(models[1])], created_at: ago(52000) }),
  createChannel({ name: 'Claude 专线', description: '按 Token 计费', group_ids: [11], model_pricing: [rule(models[3])], created_at: ago(28000) }),
  createChannel({ name: 'Visora', description: '图片和视频', group_ids: [14], model_pricing: [rule('gpt-image-2', 'image', .05), rule('minimax-h3', 'video', .12), rule('seedance-2.5', 'video', .09)], created_at: ago(5100) }),
  createChannel({ name: 'Gemini 备用', status: 'disabled', group_ids: [12], model_pricing: [rule(models[5])], created_at: ago(3200) }),
]
const upstreams = [{ id: 1, name: '北线中转', code: 'north', revision: 3, members: 4, remark: '' }, { id: 2, name: '官方直连', code: 'direct', revision: 1, members: 6, remark: '' }]
const accounts = ['Astra 主账号','Astra 备用','Terra 中转','Claude 团队','Claude 直连','Gemini 企业','DeepSeek 直连','Kimi 套餐','Grok 团队','旧版中转'].map((name, i) => ({ id: 401 + i, name, channel_id: [2, 4, 6, 9].includes(i) ? 1 : 2, model: models[[0, 0, 1, 3, 4, 5, 6, 2, 2, 1][i]], group_id: 10 + i % 5, requests: 2100 - 159 * i, updated_at: ago(100), deleted: false }))
function profit(query) {
  const scope = Object.fromEntries(query)
  for (const key of ['channel_id','account_id','group_id','page','page_size']) scope[key] = Number(scope[key] || 0)
  const catalog = upstreams.map(c => ({ key: `channel:${c.id}`, name: c.name, channel_id: c.id, channel_code: c.code, accounts: c.members, assignment: 'explicit' }))
  const members = accounts.filter(a => (!scope.channel_id || a.channel_id === scope.channel_id) && (!scope.account_id || a.id === scope.account_id) && (!scope.group_id || a.group_id === scope.group_id) && (!scope.model || a.model.includes(scope.model)) && (!scope.upstream || `channel:${a.channel_id}` === scope.upstream))
  const metrics = items => {
    const requests = items.reduce((sum, a) => sum + a.requests, 0)
    const cost = items.reduce((sum, a) => sum + a.requests * (a.channel_id === 1 ? .004 : .006), 0)
    const income = requests * .009
    return { requests, standard_charge: requests * .012, request_income: income, upstream_cost: cost, gross_profit: income - cost, gross_margin: income ? (income - cost) / income : null, cost_source: 'account_usage', supplier_requests: requests }
  }
  const items = scope.dimension === 'upstream' ? catalog : scope.dimension === 'account' ? members.map(a => ({ key: String(a.id), name: a.name })) : models.map(model => ({ key: model, name: model }))
  const rows = items.map(item => ({ ...item, ...metrics(members.filter(a => scope.dimension === 'upstream' ? item.channel_id === a.channel_id : scope.dimension === 'account' ? item.key === String(a.id) : item.key === a.model)) })).filter(row => row.requests)
  const key = scope.sort || 'requests'
  rows.sort((a,b) => (scope.direction === 'desc' ? -1 : 1) * (key === 'name' ? a.name.localeCompare(b.name) : a[key] - b[key]))
  return { scope, queried_at: ago(0), currency: 'USD', attribution: 'account_usage', usage: { basis: 'account_usage', summary: metrics(members), rows: paged(rows, query).items, total: rows.length, catalog, catalog_total: catalog.length, accounts: members, members, member_total: members.length, capacity: { accounts: members.length, schedulable: members.length, configured_concurrency: members.length * 10 } }, quality: { status: 'ready', data: null }, errors: { status: 'ready', data: null } }
}

const monitors = modelRoutes({ path: '/admin/channel-monitors', method: 'GET', query: new URLSearchParams() }).items
const templates = [{ id: 1, name: '标准请求', provider: 'openai', api_mode: 'chat_completions', description: '', extra_headers: {}, body_override_mode: 'off', body_override: null, associated_monitors: 1, created_at: ago(540), updated_at: ago(32) }]
const v3 = {
  config: { version: 1, interval_minutes: 5, cells: 60, availability_range: '7d', down_error_rate: .2, degraded_error_rate: .05, degraded_ttft_ms: 5000, min_requests: 5, ignored_error_categories: [], featured_component_id: null, footer_note: '', updated_at: ago(30) },
  categories: [{ id: 1, name: '常用模型', description: '', sort_order: 0, created_at: ago(300), updated_at: ago(30) }],
  components: groups.slice(0, 3).map((g,i) => ({ id: i + 1, category_id: 1, name: g.name, group_id: g.id, group_name: g.name, group_platform: g.platform, group_status: g.status, group_rate_multiplier: g.rate_multiplier, model: '', models: [], description: '', degraded_ttft_ms: 0, show_multiplier: true, visibility: 'public', enabled: true, group_deleted: false, sort_order: i, created_at: ago(500), updated_at: ago(40) })),
  idle_probe: { enabled: false, groups: [] }, idle_probe_stats: [], error_categories: ['invalid_request', 'content_policy'], data_through: ago(1),
}
const provider = {
  id: 1, name: '北线中转', site_type: 'sub2api', base_url: 'https://relay.example.test', status: 'connected', revision: 3,
  metrics: { currency: 'USD', balance: 236, today_spend: 28, total_spend: 712, total_recharge: 948 },
  auth_mode: 'token', account: '', user_id: '41', has_credential: true, refresh_interval_seconds: 300,
  notes: '', cost_multiplier: 1, low_balance_threshold: 20, suppress_low_balance_alert: false, observed_at: ago(1), updated_at: ago(60),
}
const connection = { channel_id: 1, channel_name: '北线中转', cost_mode: 'estimate' }

// 共享账号只用于本地演示。仅在请求中匹配三个固定值，不保存密钥或请求体。
const providers = [{ ...provider, max_concurrency: 6 }, { ...provider, id: 2, name: '北线备用', max_concurrency: null, has_credential: false, status: 'unknown' }]
let nextProviderId = 3, nextMemberId = 35
const member = (id, name, concurrency, platform = 'openai') => ({ id, name, platform, status: 'active', schedulable: true, concurrency, in_use: 0 })
const membersByProvider = {
  1: [{ ...member(31, 'North', 5), in_use: 1, remote_group: 'VIP' }, member(32, 'Performance-2', 0, 'anthropic')],
  2: [member(33, '备用账号', 4)],
}
function providerRoutes({ method, query, body }, [, id, action, accountId]) {
  if (id === 'usage' && method === 'GET') {
    const ids = (query.get('ids') || '').split(',').map(Number)
    if (ids.some(id => !Number.isSafeInteger(id) || id < 1) || ids.length > 100) return { __status: 400 }
    return { items: ids.map(provider_id => {
      const accounts = membersByProvider[provider_id] ?? []
      // #32 的两个请求只占用服务商槽位。
      const in_use = provider_id === 2 ? null : accounts.reduce((sum, row) => sum + (row.id === 32 ? 2 : row.in_use), 0)
      return { provider_id, in_use, accounts }
    }) }
  }
  if (!id && method === 'GET') return paged(providers, query, ['name'])
  if (!id && method === 'POST') {
    if (!/^https:\/\/[^@?#]+$/.test(body.base_url)) return { __status: 400 }
    const site = { ...provider, id: nextProviderId++, name: body.name, site_type: body.site_type, base_url: body.base_url,
      revision: 1, max_concurrency: body.max_concurrency || null, has_credential: false, user_id: '', status: 'unknown' }
    providers.unshift(site); return site
  }
  const site = providers.find(row => row.id === Number(id))
  if (!site) return { __status: 404 }
  if (!action && method === 'PUT') {
    if (body.revision !== site.revision) return conflict
    if (body.max_concurrency != null) site.max_concurrency = body.max_concurrency || null
    return Object.assign(site, { name: body.name ?? site.name, revision: site.revision + 1, updated_at: ago(0) })
  }
  if (!action && method === 'DELETE' && body?.confirm) {
    providers.splice(providers.indexOf(site), 1); delete membersByProvider[site.id]
    return { deleted: site.id }
  }
  if (action === 'refresh' && method === 'POST') return Object.assign(site, { observed_at: ago(0) })
  const members = membersByProvider[site.id] ??= []
  if (!accountId && method === 'POST' && action === 'accounts') return { items: body.items.map((row, index) => {
    if (row.api_key === 'mock-elsewhere') return { index, status: 'failed', reason: 'PROVIDER_ACCOUNT_ELSEWHERE', account_id: 33 }
    if (row.api_key === 'mock-member') return { index, status: 'member', account_id: 31 }
    const link = row.api_key === 'mock-link'
    const account = link ? member(34, '待关联账号', 8) : member(nextMemberId++, row.name, row.concurrency || body.concurrency || site.max_concurrency || 0, body.platform)
    if (!members.some(item => item.id === account.id)) members.push(account)
    return { index, status: link ? 'linked' : 'created', account_id: account.id }
  }) }
  if (action === 'accounts' && accountId && method === 'DELETE') {
    const index = members.findIndex(item => item.id === Number(accountId))
    return index < 0 ? { __status: 404 } : { removed: members.splice(index, 1)[0].id }
  }
  return { __status: 404 }
}

function observations(query) {
  const result = profit(query)
  const { usage } = result
  for (const item of [...usage.rows, usage.summary]) Object.assign(item, {
    attributed_requests: item.requests, unknown_upstream_requests: 0, samples: item.requests, unknown_samples: 0,
    p50_ms: 390, p90_ms: 1210, p95_ms: 1780, duration_p90_ms: 4500, latest_config_updated_at: ago(40), oldest_config_updated_at: ago(800),
  })
  usage.account_details_limit = 100
  result.quality.data = { summary: { rounds: 9, passed: 8, degraded: 1, inconclusive: 0 }, total: 0, rows: [] }
  result.errors.data = { records: 2, upstream_5xx: 2, rows: [{ error_type: 'timeout', error_phase: 'upstream', status_code: 504, records: 2 }] }
  return result
}
let discountDraft, discountStatus, monitorMode
const credit = {
  id: 'payment:1', user_id: 37, user_account: 'demo@example.test', user_name: 'Ritel', source: 'payment',
  kind: 'balance', amount: '100.00', currency: 'CNY', amount_basis: 'paid', credited_amount: '100.00',
  method: 'alipay', method_detail: '', status: 'COMPLETED', refund_amount: null, refund_currency: null, recharged_at: ago(3),
}
const debit = {
  id: 1, channel_id: String(provider.id), channel_name: provider.name, amount: '70.00', currency: 'CNY',
  payment_method: 'wechat', recharged_at: ago(4), created_at: ago(3),
}

export default function channelRoutes(context) {
  const { path, method, query, body } = context
  if (path === '/settings/public' && monitorMode) return { ...settings, channel_monitor_mode: monitorMode }
  if (path === '/admin/channel-monitor-mode') { monitorMode = body.mode; return { mode: monitorMode } }
  if (path === '/admin/channel-monitor-v3/reorder') {
    for (const [list, ids] of [[v3.categories, body.category_ids], [v3.components, body.component_ids]]) {
      if (Array.isArray(ids)) list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).forEach((row, i) => { row.sort_order = i })
    }
    return {}
  }
  if (path === '/admin/channel-monitor-v3/settings') return v3
  if (path === '/admin/channel-monitor-v3/config') return Object.assign(v3.config, body)
  if (path === '/admin/channel-monitor-v3/idle-probe') return Object.assign(v3.idle_probe, body)
  if (path === '/admin/channel-costs') return { ...paged([debit], query), channels: [{ id: debit.channel_id, name: debit.channel_name }] }
  if (path === '/admin/user-recharges') return { ...paged([credit], query), queried_at: ago(0), unlinked_legacy_card_orders: 0 }
  if (path === '/admin/funds-ledger') return {
    from: query.get('from'), until: query.get('until'), queried_at: ago(0), currency: 'CNY', unlinked_legacy_card_orders: 0,
    summary: { income: '100', cost: '70', profit: '30', margin: '30', complete: true, unknown_income: 0, book_value_income: 0, refunded_orders: 0 },
    income: paged([{ ...credit, included: true }], query), costs: paged([debit], query),
  }
  if (path === '/admin/channel-costs/targets') return { items: [{ id: String(provider.id), name: provider.name, platform_url: provider.base_url }] }
  if (path === '/admin/price-catalog') return catalog
  if (path.startsWith('/admin/price-catalog/')) return updateCatalog(path.split('/').pop(), body)
  if (path === '/admin/channels/model-pricing') {
    const model = query.get('model')
    return prices.some(p => p.model === model) ? { ...rule(model), found: true } : { found: false }
  }
  if (path === '/admin/channels/pricing/sync-models') return { models: prices.filter(p => p.litellm_provider === query.get('platform')).map(p => p.model) }
  if (path === '/admin/channels' && method === 'GET') {
    const key = query.get('sort_by') || 'created_at'
    return paged([...channels].sort((a,b) => (query.get('sort_order') === 'asc' ? 1 : -1) * String(a[key]).localeCompare(String(b[key]))), query)
  }
  if (path === '/admin/channels' && method === 'POST') { const row = createChannel(body); channels.push(row); return row }
  if (path === '/admin/profit-operations/snapshot') return profit(query)
  if (path === '/admin/profit-operations/channel-accounts') return { account_ids: accounts.filter(a => a.channel_id === Number(query.get('channel_id'))).map(a => a.id) }
  if (path === '/admin/upstream-operations/snapshot') return observations(query)
  const providerPath = path.match(/^\/admin\/providers(?:\/(usage|\d+)(?:\/(refresh|accounts)(?:\/(\d+))?)?)?$/)
  if (providerPath) return providerRoutes(context, providerPath)
  if (path === '/admin/providers/1/profit-channel') {
    connection.channel_id = body.channel_id || null
    connection.channel_name = upstreams.find(c => c.id === body.channel_id)?.name ?? null
    connection.cost_mode = body.cost_mode ?? connection.cost_mode
    provider.revision++
    return {}
  }
  if (path === '/admin/profit-operations/providers') return paged([{ ...provider, ...connection, provider_id: provider.id, provider_name: provider.name }], query)
  if (path === '/admin/usage/discount-preview' && !query.has('viewer_id')) {
    const report = recordRoutes(context)
    report.rows = report.rows.filter(row => row.spent >= Number(body.min_spend)).slice(0, body.top_n)
    for (const row of report.rows) {
      const progress = Math.max(0, row.rank - 5) / Math.max(1, body.top_n - 5)
      const weight = body.algorithm === 'linear'
        ? (row.rank <= 5 ? (9 - row.rank) / 8 : .5 - .4 * progress)
        : (row.rank <= 5 ? 4 / (row.rank + 3) : .5 / (1 + 4 * progress))
      const reduction = bps => Number((weight * bps / 100).toFixed(4))
      row.margin_reduction_percent = reduction(body.margin_reduction_bps)
      for (const quote of row.groups) {
        const percent = reduction(body.group_margin_bps?.[quote.group_id] ?? body.margin_reduction_bps)
        quote.margin_reduction_percent = percent
        const estimate = Math.ceil((quote.group_rate - (quote.group_rate - quote.floor) * percent / 100) * 1e4) / 1e4
        quote.estimated_rate = quote.known_costs === quote.accounts && estimate < (quote.manual_rate ?? quote.group_rate) ? estimate : null
      }
    }
    return report
  }
  const members = path.match(/^\/admin\/upstream-channels\/(\d+)\/members$/)
  if (members) return paged(accounts.filter(a => a.channel_id === Number(members[1])).map(a => ({ account_id: a.id, account_name: a.name, channel_id: a.channel_id, deleted: false, revision: 1 })), query)
  if (path === '/admin/usage/discount-draft') {
    discountDraft ??= recordRoutes({ ...context, method: 'GET' })
    if (method === 'PUT') discountDraft = { ...body, revision: discountDraft.revision + 1 }
    return discountDraft
  }
  if (path === '/admin/usage/discount-status') {
    discountStatus ??= recordRoutes({ ...context, method: 'GET' })
    if (method === 'PUT') discountStatus = { ...body, revision: discountStatus.revision + 1, count: body.enabled ? discountDraft?.top_n ?? 40 : 0, ends_at: ago(-600) }
    return discountStatus
  }
  const match = path.match(/^\/admin\/(channels|upstream-channels|channel-monitors|channel-monitor-templates|channel-monitor-v3\/(?:components|categories))(?:\/(\d+))?(?:\/(run|duplicate|apply|monitors))?$/)
  if (!match) return
  const [, resource, id, action] = match
  const items = { channels, 'upstream-channels': upstreams, 'channel-monitors': monitors, 'channel-monitor-templates': templates, 'channel-monitor-v3/components': v3.components, 'channel-monitor-v3/categories': v3.categories }[resource]
  const fields = { ...body }
  delete fields.api_key
  if (!id) {
    if (method === 'POST') {
      const row = { id: nextId++, created_at: ago(0), updated_at: ago(0), revision: 1, members: 0, extra_models: [], extra_models_status: [], associated_monitors: 0, ...fields }
      items.push(row); return row
    }
    const filtered = items.filter(row => ['provider', 'enabled', 'api_mode'].every(key => !query.get(key) || String(row[key]) === query.get(key)))
    return paged(filtered, query, ['name','code','primary_model'])
  }
  const row = items.find(item => item.id === Number(id))
  if (!row) return { __status: 404 }
  if (action === 'run') return { results: [row.primary_model, ...row.extra_models].map(model => ({ model, status: 'operational', latency_ms: 820, ping_latency_ms: 43, checked_at: ago(0), message: '' })) }
  if (action === 'duplicate') { const copy = { ...row, id: nextId++, name: `${row.name} · 副本`, enabled: false }; items.push(copy); return copy }
  if (action === 'monitors') return { items: monitors.filter(item => item.template_id === row.id) }
  if (action === 'apply') return { affected: monitors.filter(item => item.template_id === row.id).length }
  if (method === 'DELETE') { items.splice(items.indexOf(row), 1); return {} }
  if (method === 'PUT') Object.assign(row, fields, { updated_at: ago(0), revision: (row.revision || 0) + 1 })
  return row
}
