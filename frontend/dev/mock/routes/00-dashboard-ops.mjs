// 管理总览和运维独立样本，日期筛选沿用请求记录的分桶。
import records from './00-records.mjs'
import shared from './00-shared.mjs'
import { ago, groups, noise, paged, users } from '../fixtures.mjs'

const stats = {
  total_users: 3842, today_new_users: 18, active_users: 562, total_api_keys: 5640, active_api_keys: 4198,
  total_accounts: 145, normal_accounts: 141, error_accounts: 4, total_requests: 17862455, today_requests: 86354,
  today_tokens: 328145679, total_tokens: 78451462541, today_actual_cost: 624.03, today_account_cost: 405.17,
  today_cost: 882.5, total_actual_cost: 128642.04, total_account_cost: 94823.61, total_cost: 154851.75,
  average_duration_ms: 2640, rpm: 348, tpm: 1291250, stats_stale: false
}
function dashboard(ctx) {
  const { path, query } = ctx
  const params = new URLSearchParams(query)
  params.set('include_stats', 'false')
  const snapshot = records({ ...ctx, query: params, path: '/admin/dashboard/snapshot-v2' })
  if (path.endsWith('/snapshot-v2')) {
    if (query.get('include_stats') !== 'false') snapshot.stats = stats
    if (query.get('include_model_stats') === 'true') snapshot.models = shared({ ...ctx, path: '/admin/dashboard/models' }).models
    return snapshot
  }
  const trend = (snapshot.trend ?? []).flatMap((point, i) => users.slice(0, 6).map(({ id, username, email }, j) => {
    const requests = Math.floor(point.requests * (.2 + noise(i * 8 + j)) / (j + 3))
    return { date: point.date, user_id: id, username, email, requests, tokens: requests * 14680, actual_cost: requests * (.009 + .002 * j), cost: requests * .021 }
  }))
  if (path.endsWith('/users-trend')) return { ...snapshot, trend }
  const total = (rows, key) => rows.reduce((sum, item) => sum + item[key], 0)
  const ranking = users.slice(0, 6).map(({ id, username, email }) => {
    const rows = trend.filter(item => item.user_id === id)
    return { user_id: id, username, email, requests: total(rows, 'requests'), tokens: total(rows, 'tokens'), actual_cost: total(rows, 'actual_cost') }
  }).sort((a,b) => b.actual_cost - a.actual_cost)
  return { ranking, total_actual_cost: total(trend, 'actual_cost'), total_requests: total(trend, 'requests'), total_tokens: total(trend, 'tokens') }
}

const qps = { current: 5.8, avg: 4.3, peak: 8.7 }, tps = { current: 21520, avg: 17621, peak: 31524 }
const metrics = { cpu_usage_percent: 38, memory_usage_percent: 54, memory_used_mb: 4424, memory_total_mb: 8192, db_ok: true, db_conn_active: 8, db_conn_idle: 18, db_conn_waiting: 0, db_max_open_conns: 100, redis_ok: true, redis_conn_total: 12, redis_conn_idle: 8, redis_pool_size: 50, goroutine_count: 387 }
const logging = { level: 'info', caller: true, persist_access_logs: false, enable_sampling: true, sampling_initial: 100, sampling_thereafter: 100, stacktrace_level: 'error', retention_days: 30, request_retention_days: 90 }
const platforms = [...new Set(groups.map(group => group.platform))]
function snapshot(query) {
  const end_time = query.get('end_time') || ago(0)
  const start_time = query.get('start_time') || ago(({ '5m': 5, '30m': 30, '6h': 360, '24h': 1440 })[query.get('time_range')] || 60)
  const step = (Date.parse(end_time) - Date.parse(start_time)) / 30
  const points = Array.from({ length: 30 }, (_, i) => {
    const qps = (2 + noise(4 + i) * 4) / (query.get('platform') ? 2 : 1), request_count = Math.round(step / 1000 * qps)
    const tps = Math.round(qps * (3000 + noise(i) * 1500))
    return { bucket_start: new Date(Date.parse(start_time) + step * i).toISOString(), qps, tps, request_count, token_consumed: Math.round(tps * step / 1000), switch_count: Math.round(request_count * noise(i) * .2) }
  })
  const request_count_total = points.reduce((sum, p) => sum + p.request_count, 0), token_consumed = points.reduce((sum, p) => sum + p.token_consumed, 0)
  const base = { percentile_method: 'raw_exact', sample_count: request_count_total - 23 }
  const overview = { start_time, end_time, platform: query.get('platform') || '', group_id: Number(query.get('group_id')) || null, qps, tps, request_count_total, token_consumed,
    health_score: 98, health_status: 'healthy', health_score_version: 'v2', system_metrics: metrics, job_health: [{ job_name: 'usage_rollup', state: 'healthy', reason: 'within_completion_deadline', evaluated_at: ago(1), deadline_at: ago(-4) }],
    success_count: request_count_total - 23, error_count_total: 23, business_limited_count: 5, error_count_sla: 18, request_count_sla: request_count_total - 5,
    sla: 1 - 18 / (request_count_total - 5), error_rate: 23 / request_count_total, upstream_error_rate: 9 / request_count_total, upstream_error_count_excl_429_529: 9, upstream_429_count: 2, upstream_529_count: 1,
    output_tps: { p5: 18.6, p10: 22.9, p50: 54.1, avg: 49.5, sample_count: base.sample_count },
    duration: { ...base, p50_ms: 1380, p90_ms: 2482, p95_ms: 3200, p99_ms: 4892, avg_ms: 1864, max_ms: 8765 },
    ttft: { ...base, p50_ms: 280, p90_ms: 475, p95_ms: 530, p99_ms: 839, avg_ms: 354, max_ms: 1281 } }
  const by_platform = platforms.filter(p => !overview.platform || p === overview.platform).map((platform, i) => ({ platform, request_count: Math.round(request_count_total * (4-i)/10), token_consumed: Math.round(token_consumed * (4-i)/10) }))
  const top_groups = groups.filter(g => !overview.platform || g.platform === overview.platform).map(({ id, name }, i) => ({ group_id: id, group_name: name, request_count: Math.round(request_count_total * (5-i)/15), token_consumed: Math.round(token_consumed * (5-i)/15) }))
  return { generated_at: ago(0), overview, throughput_trend: { bucket: 'minute', points, by_platform, top_groups }, error_trend: { bucket: 'minute', points: points.map(({ bucket_start }, i) => ({ bucket_start, error_count_total: i % 4, business_limited_count: +(i % 6 === 1), error_count_sla: i % 3, upstream_error_count_excl_429_529: i % 2, upstream_429_count: +(i === 7), upstream_529_count: +(i === 18) })) } }
}

export default function route(ctx) {
  const { path, query, method, body } = ctx
  if (path === '/admin/dashboard/snapshot-v2' && query.get('include_stats') === 'false' && query.get('include_model_stats') !== 'true') return
  if (/^\/admin\/dashboard\/(snapshot-v2|users-trend|users-ranking)$/.test(path)) return dashboard(ctx)
  if (path === '/admin/dashboard/realtime') return {
    enabled: true, available: true, window_start: ago(1), window_end: ago(0),
    active_requests: 38, requests_per_minute: 144, average_response_time: 810, error_rate: 0.0125,
    availability: { active_requests: 'available', requests_per_minute: 'available', average_response_time: 'available', error_rate: 'available' },
  }
  if (path === '/admin/accounts/concurrency-summary') return { current_concurrency: 38 }
  if (path === '/admin/account-ops/token-guard-v2/encryption') return { configured: true }
  if (path === '/admin/account-ops/token-guard-v2/accounts' && method === 'GET') return { probe_interval_seconds: 1800, retry_interval_seconds: 300, fail_streak_threshold: 2, relogin_cooldown_seconds: 1800, runtime_settings: { engine: 'local_worker', worker_concurrency: 2 }, accounts: ['ok','transient','pending'].map((probe_state, i) => ({ account_id: 401 + i, account_name: `North ${i + 1}`, account_status: 'active', enabled: i !== 2, auto_relogin_enabled: false, probe_state, fail_streak: i === 1 ? 1 : 0, last_probe_at: ago(8), next_probe_at: ago(-22), login_config: { configured: true, credential_mode: 'password_totp', login_email: `north${i}@example.test` } })) }
  if (!path.startsWith('/admin/ops/')) return
  switch (path.slice('/admin/ops/'.length)) {
    case 'settings/metric-thresholds': return { sla_percent_min: 99.5, ttft_p99_ms_max: 1500, request_error_rate_percent_max: 1, upstream_error_rate_percent_max: 2 }
    case 'advanced-settings': return { display_alert_events: true, display_openai_token_stats: false, auto_refresh_enabled: false, auto_refresh_interval_seconds: 30 }
    case 'dashboard/snapshot-v2': return snapshot(query)
    case 'dashboard/throughput-trend': return snapshot(query).throughput_trend
    case 'realtime-traffic': return { enabled: true, summary: { qps, tps, window: query.get('window'), start_time: ago(1), end_time: ago(0) } }
    case 'dashboard/latency-histogram': return { total_requests: 13132, buckets: [210,1560,3962,4620,2120,630,30].map((count, i) => ({ count, range: ['0–200ms','200–500ms','0.5–1s','1–2s','2–5s','5–10s','>10s'][i] })) }
    case 'dashboard/error-distribution': return { total: 23, items: [429,502,503].map((status_code, i) => ({ status_code, total: [5,11,7][i], sla: [0,11,7][i], business_limited: i ? 0 : 5 })) }
    case 'dashboard/network-series': return { points: Array.from({ length: 60 }, (_, i) => ({ at: ago(59-i), instance: 'gateway-1', egress_mbps: Math.round(36 + 10 * Math.sin(i/5) + noise(i) * 15), tcp_retrans_percent: Number((.3 * noise(i)).toFixed(2)), qdisc_drops: +(i % 13 === 4), egress_status: 'measured', tcp_status: 'measured', qdisc_status: 'measured_root_egress_qdisc', window_seconds: 60 })), body_points: [] }
    case 'concurrency': case 'account-availability': return { enabled: true, timestamp: ago(0), group: {}, account: {}, platform: Object.fromEntries(platforms.filter(p => !query.get('platform') || query.get('platform') === p).map((platform, i) => [platform, { platform, current_in_use: 17-i*5, max_capacity: 40, load_percentage: (17-i*5)*2.5, waiting_in_queue: 0, total_accounts: 8, available_count: 7, rate_limit_count: 1, error_count: 0 }])) }
    case 'user-concurrency': return { enabled: true, timestamp: ago(0), user: Object.fromEntries(users.slice(0, 4).map(({ id, email, username }, i) => [id, { user_id: id, user_email: email, username, current_in_use: 4 - i, max_capacity: 8, load_percentage: 12.5 * (4 - i), waiting_in_queue: 0 }])) }
    case 'requests': {
      const end = Date.parse(query.get('end_time') || ago(0)), start = Date.parse(query.get('start_time') || ago(60))
      const rows = users.map(({ id }, i) => ({ request_id: `req-demo-${i}`, user_id: id, kind: i === 4 ? 'error' : 'success', status_code: i === 4 ? 502 : 200,
        model: 'gpt-6-astra', platform: query.get('platform') || 'openai', group_id: Number(query.get('group_id')) || 10, created_at: new Date(end - (end-start)*(i+1)/13).toISOString(),
        duration_ms: Math.round(1800 + noise(i) * 2900), first_token_ms: Math.round(230 + noise(i+1) * 600) }))
      const sort = query.get('sort')
      if (sort === 'ttft_desc') rows.sort((a,b) => b.first_token_ms - a.first_token_ms)
      if (sort === 'duration_desc') rows.sort((a,b) => b.duration_ms - a.duration_ms)
      return paged(rows.filter(row => !query.get('kind') || query.get('kind') === 'all' || row.kind === query.get('kind')), query)
    }
    case 'runtime/logging': return method === 'PUT' ? body : logging
    case 'system-logs/health': return { queue_depth: 0, queue_capacity: 256, dropped_count: 0, write_failed_count: 0, written_count: 4321, avg_write_delay_ms: 18 }
    case 'system-logs': return paged(['Completion sent','Retry scheduled','Model selected'].map((message, i) => ({ message, id: i+1, level: i === 1 ? 'warn' : 'info', component: 'gateway', host: 'gateway-1', created_at: ago(i * 6), request_id: `demo-${i}`, platform: 'openai' })).filter(row => !query.get('level') || row.level === query.get('level')), query, ['message','request_id'])
    case 'alert-rules': case 'alert-events': return []
  }
}
