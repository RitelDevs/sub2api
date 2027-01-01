// 各页面共用的虚构数据。日期都相对今天，图表因此总有内容。
export const now = () => Date.now()
export const ago = (minutes) => new Date(now() - minutes * 60_000).toISOString()
export const day = (offset = 0) => { const date = new Date(now() - offset * 86_400_000); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
// Calendar filters refer to the viewer's day. Rolling windows carry an exact timestamp.
export function withinUsageRange(rows, query) {
  const start = query.get('start_date'), end = query.get('end_date')
  if (!start || !end) return rows
  if (start.includes('T') && end.includes('T')) {
    const from = Date.parse(start), until = Date.parse(end)
    return rows.filter(row => Date.parse(row.created_at) >= from && Date.parse(row.created_at) <= until)
  }
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: query.get('timezone') || undefined })
  return rows.filter(row => {
    const day = date.format(new Date(row.created_at))
    return day >= start && day <= end
  })
}

/** 固定的伪随机数，同一个种子每次结果一样，截图可以对比。 */
export const noise = (seed) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x) }

export function paged(items, query, search = ['name', 'email', 'title', 'model']) {
  const term = (query.get('search') || query.get('q') || '').toLowerCase()
  let rows = term ? items.filter(item => search.some(key => String(item[key] ?? '').toLowerCase().includes(term))) : items
  const status = query.get('status')
  if (status && rows.some(item => 'status' in item)) rows = rows.filter(item => String(item.status) === status)
  const page = Number(query.get('page')) || 1
  const size = Number(query.get('page_size') || query.get('limit')) || 20
  return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size, pages: Math.ceil(rows.length / size) }
}

export const models = ['gpt-6-astra', 'gpt-6.1-terra', 'gpt-6.2-sol', 'claude-opus-5-6', 'claude-sonnet-5-6', 'gemini-3-pro', 'deepseek-v4']
export const groups = [
  { name: '主站通用', platform: 'openai', rate_multiplier: 1 },
  { name: 'Claude 专线', platform: 'anthropic', rate_multiplier: 1.2 },
  { name: 'Gemini', platform: 'gemini', rate_multiplier: .8 },
  { name: '国产模型', platform: 'deepseek', rate_multiplier: .6 },
  { name: 'Visora 生图', platform: 'openai', rate_multiplier: 1, allow_image_generation: true },
].map((group, index) => ({
  id: 10 + index, description: '', status: 'active', is_exclusive: false, subscription_type: 'standard', sort_order: index,
  daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null, allow_messages_dispatch: false, allow_image_generation: false,
  account_count: 6 - index, active_account_count: 5 - index, rate_limited_account_count: index % 2, created_at: ago(200_000), updated_at: ago(5_000), ...group,
}))
export const keys = [
  { name: '主站', quota: 200, quota_used: 74.1 },
  { name: 'Visora 生图', quota: 0, quota_used: 38.4 },
  { name: '客服机器人', quota: 50, quota_used: 41.2, rate_limit_5h: 10, usage_5h: 3.2 },
  { name: '夜间批处理', quota: 100, quota_used: 26.4 },
  { name: '旧版移动端', quota: 20, quota_used: 20, status: 'quota_exhausted' },
  { name: '临时测试', quota: 5, quota_used: 1.1, status: 'inactive' },
].map((key, index) => ({
  id: 801 + index, user_id: 37, key: `sk-demo-not-a-real-key-${1000 + index}`, group_id: groups[index % groups.length].id, group: groups[index % groups.length], group_ids: [groups[index % groups.length].id],
  status: 'active', ip_whitelist: [], ip_blacklist: [], last_used_at: ago(3 + index * 90), last_used_ip: null, expires_at: index === 3 ? ago(-60 * 24 * 12) : null,
  created_at: ago(60 * 24 * (10 + index * 9)), updated_at: ago(300), current_concurrency: index < 2 ? 2 - index : 0, concurrency_limit: 8,
  rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0, usage_5h: 0, usage_1d: 0, usage_7d: 0,
  window_5h_start: ago(100), window_1d_start: ago(600), window_7d_start: ago(3000), reset_5h_at: ago(-200), reset_1d_at: ago(-800), reset_7d_at: ago(-7000), ...key,
}))
export const person = (role) => ({
  usage_wrapped_enabled: role !== 'supplier',
  ...(role === 'supplier' ? { supplier_id: 9 } : {}),
  id: role === 'admin' ? 1 : 37, role: role === 'admin' ? 'admin' : 'user', username: 'Ritel', email: 'demo@example.test', status: 'active', balance: 1284.6, frozen_balance: 0, concurrency: 8,
  allowed_groups: groups.map(group => group.id), balance_notify_enabled: false, balance_notify_extra_emails: [], created_at: ago(400_000), updated_at: ago(600), run_mode: 'standard',
})
export const users = ['林一', '周慕', '陈砚', 'Ada', '许望', 'Grace', '白川', '苏禾', '季风', 'Linus', '沈知', '顾南'].map((username, index) => ({
  ...person('user'), id: 100 + index, username, email: `user${index + 1}@example.test`, balance: Math.round(noise(index + 1) * 40_000) / 100, status: index === 6 ? 'disabled' : 'active', created_at: ago(60 * 24 * (index * 11 + 2)), last_active_at: ago(index * 300 + 4),
}))
export const accounts = ['Astra 主账号', 'Astra 备用', 'Claude 团队', 'Gemini 企业', 'DeepSeek 直连', 'Terra 中转', '归档账号'].map((name, index) => ({
  id: 401 + index, name, platform: ['openai', 'openai', 'anthropic', 'gemini', 'deepseek', 'openai', 'openai'][index], type: index % 3 ? 'apikey' : 'oauth', status: index === 6 ? 'inactive' : index === 5 ? 'error' : 'active', error_message: index === 5 ? '上游返回 401' : '', schedulable: index < 5,
  concurrency: 10, current_concurrency: index < 5 ? 5 - index : 0, priority: index + 1, rate_multiplier: 1, proxy_id: null, notes: '', extra: {}, credentials: {}, credentials_status: {}, group_ids: [groups[index % 5].id], groups: [groups[index % 5]],
  account_groups: [{ account_id: 401 + index, group_id: groups[index % 5].id }], last_used_at: ago(index * 40 + 2), expires_at: null, created_at: ago(90_000), updated_at: ago(50),
}))
export const usage = Array.from({ length: 180 }, (_, index) => {
  const input = Math.round(400 + noise(index + 3) * 9000), output = Math.round(60 + noise(index + 9) * 2200), cached = index % 3 ? Math.round(input * .6) : 0
  const cost = Math.round((input * 1.2 + output * 6) / 1e6 * 1e6) / 1e6, key = keys[index % 4], model = models[Math.floor(noise(index + 5) * models.length)]
  return {
    id: 90_000 - index, user_id: 37, user: users[index % users.length], api_key_id: key.id, api_key: key, account_id: accounts[index % 5].id, account: accounts[index % 5], group_id: key.group_id, group: key.group, request_id: `req_demo_${90_000 - index}`,
    model, requested_model: model, upstream_model: model, response_model: model, inbound_endpoint: '/v1/responses', upstream_endpoint: '/v1/responses', input_tokens: input, output_tokens: output, cache_creation_tokens: 0, cache_read_tokens: cached,
    input_cost: cost * .3, output_cost: cost * .6, cache_creation_cost: 0, cache_read_cost: cost * .1, total_cost: cost, actual_cost: cost, rate_multiplier: 1, billing_type: 0, billing_mode: 'token', stream: index % 4 !== 0, request_type: index % 4 ? 'stream' : 'sync', reasoning_effort: ['low', 'medium', 'high'][index % 3],
    duration_ms: Math.round(900 + noise(index) * 9000), first_token_ms: Math.round(200 + noise(index + 1) * 900), image_count: 0, image_size: null, user_agent: 'codex-cli/1.0', ip_address: '192.0.2.10', created_at: ago(index * 47 + 3),
  }
})
// 单次客户倍率与两次计费分开，回执按保存的快照展示。
Object.assign(usage[0], {
  model: models[0], requested_model: models[0], upstream_model: models[0], response_model: models[0],
  service_tier: 'priority', free_fast_applied: true, rate_multiplier: .6, total_cost: .024, actual_cost: .0072,
  input_cost: .008, output_cost: .016, cache_read_cost: 0,
  customer_cost_details: {
    version: 1, free_fast: true, image_input_cost: 0, image_output_cost: 0, cache_creation_cost: 0, cache_read_cost: 0,
    input_cost: .002, output_cost: .004, total_cost: .006, multiplier: 1.2, actual_cost: .0072,
    model_sale: { multiplier: .6, original_cost: .01, discount_amount: .004, sale_cost: .006, submissions: 2 },
  },
})
export const trend = (days = 30) => Array.from({ length: days }, (_, index) => {
  const back = days - 1 - index, value = .25 + noise(back + 2) * .75, requests = Math.round(value * 5200), total = requests * 17_000
  return { date: day(back), requests, input_tokens: Math.round(total * .34), output_tokens: Math.round(total * .09), cache_creation_tokens: Math.round(total * .05), cache_read_tokens: Math.round(total * .52), total_tokens: total, cost: Math.round(value * 6400) / 100, actual_cost: Math.round(value * 5600) / 100 }
})
