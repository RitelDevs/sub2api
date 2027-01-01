// 用量与记录：快照、错误请求、连接、延迟、请求捕获、消费折扣、密钥用量。
// 文件名排在 00-shared 之前，因为 /usage/errors 在那里是空列表。
import { withinUsageRange, accounts, ago, day, groups, keys, models, noise, paged, trend, usage, users } from '../fixtures.mjs'

const pad = (value) => String(value).padStart(2, '0')
const wall = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:00`
const span = (query) => {
  const start = query.get('start_date') ?? day(6), end = query.get('end_date') ?? day()
  return { start, end, days: Math.min(180, Math.max(1, Math.round((Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / 86_400_000) + 1)) }
}
const hourly = ({ start, end, days }) => {
  const first = start.includes('T') ? new Date(start) : new Date(`${start}T00:00:00`), count = start.includes('T') ? 25 : days * 24
  first.setMinutes(0, 0, 0)
  const stop = Math.min(Date.now(), end.includes('T') ? Date.parse(end) : Date.parse(`${end}T23:59:59`))
  return Array.from({ length: count }, (_, index) => new Date(first.getTime() + index * 3_600_000)).filter(date => date.getTime() <= stop && ![3, 4, 5].includes(date.getHours())).map(date => {
    const requests = Math.round((.15 + noise(date.getHours() + 7) * .85) * 260), total = requests * 15_000
    return { date: wall(date), requests, input_tokens: Math.round(total * .3), output_tokens: Math.round(total * .1), cache_creation_tokens: Math.round(total * .05), cache_read_tokens: total - Math.round(total * .3) - Math.round(total * .1) - Math.round(total * .05), total_tokens: total, cost: requests * .013, actual_cost: requests * .011 }
  })
}
const exact = (row) => ({ ...row, cache_read_tokens: row.total_tokens - row.input_tokens - row.output_tokens - row.cache_creation_tokens })
const share = (items, name) => items.map((item, index) => { const requests = Math.round(8200 / (index + 1)); return { ...name(item), requests, total_tokens: requests * 15_600, cost: requests * .0132, actual_cost: requests * .0118, account_cost: requests * .0074 } })
const groupStats = () => share(groups, group => ({ group_id: group.id, group_name: group.name }))
const endpoints = (names) => share(names, endpoint => ({ endpoint }))
const empty = (query) => query.get('model') === 'none' || query.get('api_key_id') === '805'

const failures = [
  [429, 'rate_limit', '请求过于频繁，请稍后重试', 'rate_limit_exceeded'], [503, 'service_unavailable', '上游暂时没有可用账号', 'no_available_accounts'], [400, 'invalid_request', "Invalid value: 'reasoning.effort'", 'invalid_request_error'],
  [502, 'upstream', '上游连接在返回首字前中断', 'upstream_disconnected'], [403, 'quota', '密钥额度已用完', 'insufficient_quota'], [200, 'transport_error', '流式响应中途断开', 'stream_incomplete'],
]
const failure = (index) => {
  const [status_code, category, message, code] = failures[index % failures.length], key = keys[index % 4], user = users[index % users.length], account = accounts[index % 5]
  const base = { id: 7000 - index, created_at: ago(9 + index * 53), model: models[index % models.length], platform: key.group.platform, status_code, category, message, inbound_endpoint: '/v1/responses', user_agent: 'codex-cli/1.0', request_type: index % 3 ? 2 : 1, stream: index % 3 > 0, request_id: `req_demo_err_${7000 - index}`, client_ip: '192.0.2.10', group_name: key.group.name }
  return { base, user: { ...base, key_name: key.name, key_deleted: false }, admin: { ...base, phase: ['request', 'routing', 'request', 'upstream', 'auth', 'upstream'][index % 6], type: code, error_owner: 'provider', error_source: 'upstream_http', severity: index % 4 ? 'P2' : 'P1', resolved: false, client_request_id: `client-${index}`, user_id: user.id, user_email: user.email, api_key_id: key.id, api_key_name: key.name, account_id: account.id, account_name: account.name, group_id: key.group_id, upstream_endpoint: '/v1/responses', requested_model: base.model, upstream_model: base.model } }
}
const errors = Array.from({ length: 34 }, (_, index) => failure(index))
const errorBody = JSON.stringify({ error: { type: 'upstream_error', message: '上游连接在返回首字前中断', code: 'upstream_disconnected' } }, null, 2)
const bucket = (items) => items.map(([key, label], index) => ({ key: String(key), label, count: Math.round(420 / (index + 1)) }))
const insights = () => ({
  total: 1284, balance_mode: 'collapse', types: bucket(failures.map(([, category, , code]) => [category, code])), accounts: bucket(accounts.slice(0, 5).map(account => [account.id, account.name])), groups: bucket(groups.map(group => [group.id, group.name])), models: bucket(models.map(model => [model, model])),
  details: failures.map(([status, , message, code], index) => ({ key: `d${index}`, reason_key: code, platform: groups[index % 5].platform, account_id: index === 4 ? null : accounts[index % 5].id, account_name: index === 4 ? '' : accounts[index % 5].name, group_id: groups[index % 5].id, group_name: groups[index % 5].name, model: models[index], client_status: status, upstream_status: index % 2 ? 502 : null, code, code_source: 'reported_code', reason: message, class: ['provider', 'platform', 'request', 'provider', 'request', 'stream_error'][index], count: Math.round(410 / (index + 1)), first_seen: ago(1300 - index * 60), last_seen: ago(14 + index * 5), url: '/admin/usage?tab=errors' })),
  tails: [{ key: 'assigned', label: '', count: 92 }], start_time: ago(1440), end_time: ago(0), report_url: '/admin/usage?tab=errors',
})

const timing = (index) => ({ version: 2, trace_id: `trace-${9000 + index}`, started_at: ago(index * 7), total_ms: 3180, status: 200, canceled: false, client_disconnect: false, truncated: false, body_bytes: 84_200, body_expected: 84_200, body_complete: true, body_read_ms: 42, downstream_bytes: 36_800, downstream_write_ms: 38, downstream_error: false, terminal: 'completed',
  events: { body_read: 42, account_selected: 58, upstream_headers: 612, first_token: 874, completed: 3180 }, spans: [{ name: 'body_read', start_ms: 0, end_ms: 42 }, { name: 'account_selection', start_ms: 42, end_ms: 58 }, { name: 'upstream_request', start_ms: 58, end_ms: 3140, attempt: 1 }],
  attempts: [{ kind: 'http', number: 1, account_id: 401, proxy_id: 0, start_ms: 58, end_ms: 3140, status: 200, terminal: 'completed', reused: true, request_bytes: 84_900, response_bytes: 37_100, body_eof: true, events: { headers: 612, first_byte: 640, first_token: 874 } }],
  operation: { version: 2, protocol: 'responses', transport: 'sse', scope: 'gateway', final_outcome: 'completed', reason: '', content_kind: 'text', finish_class: 'stop', delivery: 'complete', evidence_status: 'observed', partial_output: false, recovered: index === 2, attempt_count: 1, failed_attempt_count: 0, ended_at: ago(index * 7), server_elapsed_ms: 3180, first_usable_ms: 874, final_first_usable_ms: 874 } })
const connections = Array.from({ length: 16 }, (_, index) => { const user = users[index % users.length], account = accounts[index % 5], state = ['completed', 'completed', 'client_disconnected', 'completed', 'failed', 'incomplete'][index % 6]; return { error_log_id: state === 'failed' ? 7000 : 0, error_type: state === 'failed' ? 'upstream_error' : '', error_status: state === 'failed' ? 502 : 0, trace_id: `trace-${9000 + index}`, request_id: `req_demo_${90_000 - index}`, client_request_id: `client-${index}`, source: ['application', 'caddy'][index % 2], host: 'api.ritel.si', scheme: 'https', method: 'POST', path: '/v1/responses', http_version: 'HTTP/2.0', tls_version: 'TLS 1.3', upstream_status: '200', network_error: '', user_id: user.id, api_key_id: 801, account_id: account.id, group_id: 10, user_name: user.username, user_email: user.email, api_key_name: '主站', account_name: account.name, group_name: groups[0].name, model: models[index % 5], client_ip: '192.0.2.10', user_agent: 'codex-cli/1.0', stream: true, started_at: ago(index * 7), state, legacy: false, detail: timing(index) } })
const latency = () => ({ end_to_end_ms: null, end_to_end_status: 'not_collected', end_to_end_source: '', client_upload_ms: null, client_upload_status: 'not_collected', scope: 'gateway', groups: Array.from({ length: 14 }, (_, index) => { const n = 40 + index * 13, base = 700 + noise(index) * 900; return { account_id: accounts[index % 5].id, model: models[index % 5], reasoning_samples: n, text_samples: n, byte_samples: n, reasoning_first_avg_ms: base * .8, visible_text_first_avg_ms: base * 1.4, response_byte_first_avg_ms: base * .5, visible_text_p50_ms: base, visible_text_p90_ms: base * 2.1, visible_text_p99_ms: base * 3.6, body_bucket: ['<64KB', '64-256KB', '>1MB'][index % 3], cache_bucket: ['0%', '50-90%', '>90%'][index % 3], reasoning_effort: ['low', 'medium', 'high'][index % 3], requests: n * 3, traces: n, attempts: n + 4, upload_samples: n, wait_samples: n, visible_samples: n, body_upload_avg_ms: 34 + index, post_upload_first_content_wait_avg_ms: base * .7, post_upload_first_visible_wait_avg_ms: base * 1.2, large_body_switches: index % 3, failover_samples: index % 2 ? 0 : 12, large_body_same_account_retries: 1, cost_samples: 8, extra_upload_component_ms: 21, extra_wait_component_ms: 180 } }) })
const breakdown = () => users.map((user, index) => { const requests = Math.round(6200 / (index + 1)), total = requests * 15_000; return { user_id: user.id, email: user.email, requests, input_tokens: total * .3, output_tokens: total * .1, cache_tokens: total * .6, total_tokens: total, cost: requests * .013, actual_cost: requests * .0116, account_cost: requests * .007 } })
const cleanup = ['running', 'succeeded', 'failed'].map((status, index) => ({ id: 12 - index, status, filters: { start_time: ago(60 * 24 * 90), end_time: ago(60 * 24 * 60), model: index ? null : models[0] }, created_by: 1, deleted_rows: [18_400, 96_020, 0][index], error_message: index === 2 ? '数据库忙，已停止' : null, created_at: ago(40 + index * 3000), updated_at: ago(3 + index * 3000), started_at: ago(39 + index * 3000), finished_at: index ? ago(20 + index * 3000) : null }))

const captures = ['running', 'completed', 'stopped'].map((status, index) => ({ id: `cap-${3 - index}`, instance_id: 'gateway-1', target_type: ['user', 'account', 'group'][index], target_id: [100, 402, 11][index], target_name: ['user1@example.test', 'Astra 备用', 'Claude 专线'][index], save_media: index === 1, created_at: ago(6 + index * 400), expires_at: ago(index ? 380 * index : -9), ended_at: index ? ago(380 * index) : undefined, status, requests: [14, 62, 8][index], partial: index, skipped: 0, bytes: [4.2e6, 38e6, 1.1e6][index] }))
const records = Array.from({ length: 9 }, (_, index) => ({ id: `rec-${index}`, task_id: 'cap-3', request_id: `req_demo_capture_${880 - index}`, instance_id: 'gateway-1', user_id: 100, group_id: 10, model: models[index % 4], path: '/v1/responses', protocol: 'http', status: index % 3 ? 502 : 200, is_error: true, partial: index === 4, reason: index === 4 ? 'client_closed' : undefined, created_at: ago(8 + index), finished_at: ago(7 + index), bytes: 182_000 + index * 9000, error_code: index % 3 ? 'upstream_disconnected' : 'basispoints_stream_incomplete', client_outcome: index % 3 ? 'failed' : 'completed',
  attempts: [{ number: 1, account_id: 401, status: 502, error: 'upstream_disconnected', error_stage: 'headers' }], parts: ['client_request', 'upstream_request', 'upstream_response', 'client_response'].map((stage, part) => ({ name: `${stage}-1.json`, stage, attempt: 1, turn: 1, content_type: 'application/json', bytes: 2400 + part * 300 })) }))

const quote = (group, index, rank) => ({ group_id: group.id, group_name: group.name, group_rate: group.rate_multiplier, floor: group.rate_multiplier * .62, accounts: 5, known_costs: index === 3 ? 3 : 5, group_spent: 90 / (index + 1) / rank, min_rate: group.rate_multiplier, max_rate: group.rate_multiplier, live_rate: index ? null : group.rate_multiplier * .95, manual_rate: index === 2 ? group.rate_multiplier * .9 : null, estimated_rate: index < 3 ? group.rate_multiplier * (.93 + index * .01) : null, margin_reduction_percent: Number((10 / rank).toFixed(2)) })
const report = () => ({ day: day(1), start_at: ago(2880), end_at: ago(1440), requests: 184_230, payers: 218, spent: 1846.32, rows: users.map((user, index) => ({ rank: index + 1, user_id: user.id, spent: 320 / (index + 1), margin_reduction_percent: Number((10 / (index + 1)).toFixed(2)), groups: groups.map((group, at) => quote(group, at, index + 1)) })) })
const draft = { revision: 7, top_n: 40, min_spend: '5', margin_reduction_bps: 1000, algorithm: 'reciprocal', group_margin_bps: { 11: 600 } }

const keyDay = (index) => { const row = exact(trend(30)[29 - index]); return { date: row.date, requests: Math.round(row.requests / 12), input_tokens: Math.round(row.input_tokens / 12), output_tokens: Math.round(row.output_tokens / 12), cache_read_tokens: Math.round(row.cache_read_tokens / 12), cache_write_tokens: Math.round(row.cache_creation_tokens / 12), cost: row.cost / 12, actual_cost: row.actual_cost / 12 } }
const keyUsage = (key, days) => {
  const total = { requests: 48_210, input_tokens: 214_000_000, output_tokens: 61_200_000, total_tokens: 640_200_000, cache_creation_tokens: 22_000_000, cache_read_tokens: 343_000_000, actual_cost: 74.1 }, today = { requests: 1204, input_tokens: 5_600_000, output_tokens: 1_420_000, total_tokens: 17_020_000, cache_creation_tokens: 800_000, cache_read_tokens: 9_200_000, actual_cost: 2.31 }
  const shared = { isValid: true, usage: { today, total, rpm: 6, tpm: 82_000, average_duration_ms: 2380 }, daily_usage: Array.from({ length: Math.min(days, 30) }, (_, index) => keyDay(index)), model_stats: models.slice(0, 5).map((model, index) => ({ model, requests: Math.round(20_000 / (index + 1)), input_tokens: 80_000_000 / (index + 1), output_tokens: 20_000_000 / (index + 1), cache_creation_tokens: 4_000_000, cache_read_tokens: 120_000_000 / (index + 1), total_tokens: 224_000_000 / (index + 1), cost: 32 / (index + 1), actual_cost: 30 / (index + 1) })) }
  if (key.includes('wallet')) return { ...shared, mode: 'unrestricted', planName: '', balance: 128.46, remaining: 128.46 }
  if (key.includes('plan')) return { ...shared, mode: 'unrestricted', planName: '团队月卡', remaining: 41.2, subscription: { daily_usage_usd: 3.2, daily_limit_usd: 10, weekly_usage_usd: 21, weekly_limit_usd: 50, monthly_usage_usd: 158, monthly_limit_usd: 200, expires_at: ago(-60 * 24 * 18) } }
  return { ...shared, mode: 'quota_limited', status: 'active', quota: { limit: 200, used: 74.1, remaining: 125.9 }, rate_limits: [{ window: '5h', limit: 10, used: 3.2, reset_at: ago(-140) }, { window: '1d', limit: 30, used: 27.4, reset_at: ago(-600) }], expires_at: ago(-60 * 24 * 12), days_until_expiry: 12 }
}

export default ({ path, method, query, body, response }) => {
  if (path === '/usage/dashboard/snapshot-v2' || (path === '/admin/dashboard/snapshot-v2' && query.get('include_stats') === 'false')) {
    const range = span(query), none = empty(query)
    return { generated_at: ago(0), start_date: range.start, end_date: range.end, granularity: query.get('granularity') ?? 'day', ...(query.get('include_trend') === 'false' ? {} : { trend: none ? [] : query.get('granularity') === 'hour' ? hourly(range) : trend(range.days).map(exact) }), ...(query.get('include_group_stats') === 'true' ? { groups: none ? [] : groupStats() } : {}) }
  }
  if (path === '/usage/wrapped') {
    const year = Number(query.get('year')) || 2026
    const tz = query.get('timezone') || query.get('tz') || 'Asia/Shanghai'
    if (year <= 2024) {
      return {
        scope: 'site_only', year, timezone: tz, generated_at: ago(0),
        summary: { total_tokens: 0, input_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, output_tokens: 0, cache_hit_rate: 0, requests: 0, active_days: 0, longest_streak: 0, total_cost: 0, actual_cost: 0, wallet_debit: 0, subscription_cost: 0, image_count: 0, video_count: 0, first_request_at: null, peak_day: null, peak_day_tokens: 0, peak_month: 0 },
        monthly: Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, tokens: 0, requests: 0, total_cost: 0, actual_cost: 0, top_model: '' })),
        top_models: [],
      }
    }
    const monthly = [
      { month: 1, tokens: 142000000, requests: 980, total_cost: 112.4, actual_cost: 44.96, top_model: 'claude-opus-4.5' },
      { month: 2, tokens: 318000000, requests: 2120, total_cost: 268.2, actual_cost: 107.28, top_model: 'claude-opus-4.6' },
      { month: 3, tokens: 640000000, requests: 4180, total_cost: 512.8, actual_cost: 205.12, top_model: 'claude-opus-4.6' },
      { month: 4, tokens: 520000000, requests: 3610, total_cost: 398.5, actual_cost: 159.4, top_model: 'gpt-5.4' },
      { month: 5, tokens: 410000000, requests: 2890, total_cost: 302.1, actual_cost: 120.84, top_model: 'gpt-5.5' },
      { month: 6, tokens: 790000000, requests: 5120, total_cost: 564.0, actual_cost: 225.6, top_model: 'gpt-5.5' },
      { month: 7, tokens: 980000000, requests: 6420, total_cost: 712.3, actual_cost: 284.92, top_model: 'gpt-5.6-sol' },
      { month: 8, tokens: 1960000000, requests: 12140, total_cost: 1388.4, actual_cost: 555.36, top_model: 'gpt-5.6-sol' },
      { month: 9, tokens: 2420000000, requests: 14820, total_cost: 1692.15, actual_cost: 676.86, top_model: 'gpt-5.6-sol' },
      { month: 10, tokens: 3890000000, requests: 22910, total_cost: 2485.0, actual_cost: 894.6, top_model: 'gpt-6.1-sol' },
      { month: 11, tokens: 4780000000, requests: 28120, total_cost: 3192.6, actual_cost: 1149.34, top_model: 'gpt-6.2-astra' },
      { month: 12, tokens: 7235000000, requests: 39550, total_cost: 4792.4, actual_cost: 1488.12, top_model: 'gpt-6.3-astra' },
    ]
    return {
      scope: 'site_only', year, timezone: tz, generated_at: ago(0),
      summary: { total_tokens: 24085000000, input_tokens: 1412000000, cache_read_tokens: 22190000000, cache_creation_tokens: 345000000, output_tokens: 138000000, cache_hit_rate: 92.7, requests: 142860, active_days: 218, longest_streak: 64, total_cost: 16420.85, actual_cost: 5912.4, wallet_debit: year === 2025 ? 0 : 3128.125, subscription_cost: 2104.8, image_count: 184, video_count: 0, first_request_at: `${year}-01-12T04:22:10Z`, peak_day: `${year}-12-23`, peak_day_tokens: 1185000000, peak_month: 12 },
      monthly,
      top_models: [
        { model: 'gpt-6.3-astra', tokens: 7820000000, share: 32.5, requests: 41820, total_cost: 5420.1, actual_cost: 1680.4 },
        { model: 'gpt-6.1-sol', tokens: 5940000000, share: 24.7, requests: 36110, total_cost: 2680.4, actual_cost: 1024.15 },
        { model: 'gpt-5.6-sol', tokens: 4680000000, share: 19.4, requests: 29450, total_cost: 3240.9, actual_cost: 1296.36 },
        { model: 'gpt-6.2-astra', tokens: 2810000000, share: 11.7, requests: 15820, total_cost: 2490.2, actual_cost: 896.47 },
        { model: 'claude-opus-4.6', tokens: 1320000000, share: 5.5, requests: 8410, total_cost: 1512.0, actual_cost: 604.8 },
      ],
    }
  }
  if (path === '/usage/dashboard/models' && empty(query)) return { models: [] }
  if (path === '/usage/stats' && empty(query)) return { total_requests: 0, total_input_tokens: 0, total_output_tokens: 0, total_cache_tokens: 0, total_cache_creation_tokens: 0, total_cache_read_tokens: 0, total_tokens: 0, total_cost: 0, total_actual_cost: 0, average_duration_ms: 0 }
  if (path === '/admin/usage/stats') {
    const rows = trend(span(query).days).map(exact), sum = (field) => rows.reduce((total, row) => total + row[field], 0)
    return { total_requests: sum('requests'), total_input_tokens: sum('input_tokens'), total_output_tokens: sum('output_tokens'), total_cache_tokens: sum('cache_creation_tokens') + sum('cache_read_tokens'), total_cache_creation_tokens: sum('cache_creation_tokens'), total_cache_read_tokens: sum('cache_read_tokens'), total_tokens: sum('total_tokens'), total_cost: sum('cost'), total_actual_cost: sum('actual_cost'), total_account_cost: sum('actual_cost') * .62, average_duration_ms: 2380, endpoints: endpoints(['/v1/responses', '/v1/chat/completions', '/v1/messages']), upstream_endpoints: endpoints(['/v1/responses', '/v1/messages']), endpoint_paths: endpoints(['/v1/chat/completions -> /v1/responses', '/v1/messages -> /v1/messages']) }
  }
  if (path === '/admin/dashboard/user-breakdown') return { users: breakdown(), start_date: query.get('start_date'), end_date: query.get('end_date') }
  if (path === '/admin/usage/search-users') return users.filter(user => user.email.includes(query.get('q') ?? '')).map(({ id, email }) => ({ id, email, deleted: false }))
  if (path === '/admin/usage/search-api-keys' || path === '/usage/filter-options') return keys.map(({ id, name }) => ({ id, name, user_id: 100 }))
  if (path === '/admin/usage/cleanup-tasks') return method === 'POST' ? cleanup[0] : paged(cleanup, new URLSearchParams())
  if (path === '/admin/usage/connections') return { items: connections, has_more: false, page: 1, page_size: 20, retention_days: 7, operation_summary: { status: 'observed', coverage: 'complete', window_basis: 'started_at', start_time: ago(60), end_time: ago(0), sample_count: 482, outcomes: { completed: 461, failed: 13, client_disconnected: 8 }, recovered_count: 6, writer: { enqueued: 482, dropped: 0, write_failed: 0, scope: 'process' } } }
  if (path === '/admin/usage/latency-report' || path === '/admin/ops/dashboard/latency-report') return latency()
  if (/^\/(admin\/)?usage\/\d+\/timing$/.test(path)) return { traces: [timing(1)], retention_days: 7 }

  if (path === '/usage/errors' && Number(query.get('page_size')) > 5) {
    const rows = errors.map(item => item.user).filter(row => !query.get('category') || row.category === query.get('category')).filter(row => !query.get('status_code') || row.status_code === Number(query.get('status_code'))).filter(row => !query.get('model') || row.model.includes(query.get('model')))
    return paged(empty(query) ? [] : withinUsageRange(rows, query), query)
  }
  const error = path.match(/^\/usage\/errors\/(\d+)$/)
  if (error) {
    const entry = errors.find(item => item.user.id === Number(error[1]))
    return entry ? { ...entry.user, error_body: errorBody, upstream_status_code: 502 } : { __status: 404, message: 'Request not found' }
  }
  if (path === '/admin/ops/errors' && query.get('usage_insights')) return { ...paged(errors.map(item => item.admin), query), insights: insights() }
  if (path === '/admin/ops/errors' && query.get('view') === 'all') return paged(errors.map(item => item.admin), query)
  const adminError = path.match(/^\/admin\/ops\/errors\/(\d+)$/)
  if (adminError && method === 'GET') return { ...(errors.find(item => item.admin.id === Number(adminError[1])) ?? errors[0]).admin, error_body: errorBody, upstream_status_code: 502, upstream_error_message: 'connection reset by peer' }
  const record = path.match(/^\/usage\/(\d+)$/)
  if (record) return usage.find(row => row.id === Number(record[1])) ?? { __status: 404, message: '找不到这条记录' }

  if (path === '/admin/request-captures') return method === 'POST' ? { ...captures[0], target_id: body?.target_id } : { items: captures, stats: { instance_id: 'gateway-1', used_bytes: 43.3e6, buffer_bytes: 2.1e6, peak_buffer_bytes: 9e6, active_requests: 2, admission_skipped: 0, storage_error: false }, has_more: false }
  if (/^\/admin\/request-captures\/[^/]+\/requests$/.test(path)) return { items: records.filter(row => row.request_id.includes(query.get('request_id') ?? '')), has_more: false }
  if (/^\/admin\/request-captures\/[^/]+\/requests\/[^/]+\/content\//.test(path)) return { text: JSON.stringify({ model: models[0], input: '把这段日志归类', stream: true, reasoning: { effort: 'medium' } }, null, 2), next_offset: 512, has_more: true }
  const capture = path.match(/^\/admin\/request-captures\/[^/]+\/requests\/([^/]+)$/)
  if (capture) return records.find(row => row.id === capture[1])

  if (path === '/admin/usage/discount-draft') return method === 'PUT' ? { ...draft, ...body, revision: draft.revision + 1 } : draft
  if (path === '/admin/usage/discount-status') return { revision: 3, draft_revision: 7, count: 40, enabled: true, ends_at: ago(-600) }
  if (path === '/admin/usage/discount-preview') return query.get('viewer_id') ? { day: day(1), rank: 4, chart: { top_percent: 5, own_bin: 3, bars: [3, 6, 9, 4], points: [.4, 1.2, 2.4, 3.8] } } : report()

  if (path === '/v1/usage') { response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(keyUsage(query.get('mode') ?? response.req.headers.authorization ?? '', Number(query.get('days')) || 30))); return }
}
