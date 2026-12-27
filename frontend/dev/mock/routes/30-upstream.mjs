// 上游账号、代理、账号质检、账号监控。
import { ago, day, groups, models, noise, paged } from '../fixtures.mjs'

const resets = (hours) => new Date(Date.now() + hours * 3.6e6).toISOString()
function window(utilization, hours, seed, days = 0) {
  const cost = 4 + noise(seed + 2) * 60
  return {
    utilization, resets_at: resets(hours), remaining_seconds: hours * 3600,
    window_starts_at: ago(days ? 60 * 24 * 3 : 120), window_stats_until: ago(3),
    window_stats: {
      requests: Math.round(400 + noise(seed) * 6000), tokens: Math.round(noise(seed + 1) * 9e7),
      cost, user_cost: 5 + noise(seed + 2) * 70, standard_cost: 8 + noise(seed + 2) * 90,
      reference_cost: seed === 1 ? null : cost * 1.4, reference_unpriced_requests: seed === 1 ? 2 : 0,
      reference_excluded_requests: seed === 20 ? 3 : 0,
    },
  }
}

const weeklyPlans = [
  { plan: 'pro', label: 'Pro', account_count: 2, weekly_limit: 1600, remaining: 910 },
  { plan: 'plus', label: 'Plus', account_count: 5, weekly_limit: 800, remaining: 374.5 },
]
const channel = { id: 1, code: 'north', name: '北线中转', remark: '', revision: 3, members: 4 }

const proxies = [
  ['东京 01', 'socks5', '203.0.113.11', 'JP', '日本', '东京', 128, 96, 'A'], ['新加坡 02', 'http', '203.0.113.42', 'SG', '新加坡', '新加坡', 186, 88, 'B'],
  ['洛杉矶 01', 'https', '198.51.100.7', 'US', '美国', '洛杉矶', 241, 92, 'A'], ['法兰克福', 'socks5h', '198.51.100.93', 'DE', '德国', '法兰克福', 318, 61, 'C'],
  ['伦敦备用', 'http', '192.0.2.77', 'GB', '英国', '伦敦', null, null, null], ['首尔 03', 'socks5', '192.0.2.145', 'KR', '韩国', '首尔', 142, 90, 'A'],
].map(([name, protocol, host, country_code, country, city, latency_ms, quality_score, quality_grade], index) => ({
  id: 51 + index, name, protocol, host, initial_static_eligible: index !== 3 && index !== 4, port: 1080 + index, username: index % 2 ? null : 'relay', password: index % 2 ? null : 'demo-password', status: index === 4 ? 'expired' : index === 3 ? 'inactive' : 'active',
  oauth_usage_today: index * 7, account_count: [6, 3, 2, 0, 0, 1][index], latency_ms: latency_ms ?? undefined, latency_status: latency_ms ? 'success' : 'failed', latency_message: latency_ms ? '' : '连接超时',
  ip_address: host, country, country_code, region: city, city, quality_status: quality_score === null ? 'failed' : quality_score > 85 ? 'healthy' : 'warn', quality_score: quality_score ?? 0, quality_grade: quality_grade ?? 'F', quality_summary: '', quality_checked: Math.floor(Date.now() / 1000) - 3600, latency_checked_at: ago(45),
  expires_at: index === 1 ? resets(60) : index === 4 ? ago(3000) : index === 2 ? resets(24 * 40) : null, fallback_mode: index === 1 ? 'proxy' : 'none', backup_proxy_id: index === 1 ? 51 : null, expiry_warn_days: 7, created_at: ago(90_000), updated_at: ago(400),
}))

const seeds = [
  ['Astra 主账号', 'openai', 'oauth', { credentials: { email: 'astra-main@example.test', plan_type: 'pro' }, extra: { openai_excel_bps: true, privacy_mode: 'training_off' }, current_concurrency: 6 }],
  ['Astra 备用', 'openai', 'oauth', { credentials: { email: 'astra-spare@example.test', plan_type: 'plus' }, extra: {}, rate_limit_reset_at: resets(1.4), rate_limited_at: ago(20) }],
  ['Terra 中转', 'openai', 'apikey', { credentials: { base_url: 'https://relay.example.test/v1' }, upstream_channel_binding: { account_id: 403, account_name: 'Terra 中转', deleted: false, channel_id: 1, revision: 1, channel }, rate_multiplier: .35 }],
  ['Claude 团队', 'anthropic', 'oauth', { credentials: { email: 'claude-team@example.test' }, extra: {}, current_concurrency: 3 }],
  ['Claude 直连', 'anthropic', 'apikey', { credentials: { base_url: 'https://api.example.test' } }],
  ['Gemini 企业', 'gemini', 'oauth', { credentials: { email: 'gemini@example.test' } }],
  ['DeepSeek 直连', 'deepseek', 'apikey', { rate_multiplier: .8 }],
  ['Kimi 套餐', 'kimi', 'apikey', { schedulable: false }],
  ['Grok 团队', 'grok', 'oauth', { credentials: { email: 'grok@example.test' } }],
  ['旧版中转', 'openai', 'apikey', { status: 'error', error_message: '上游返回 401：密钥已失效', schedulable: false, credentials: { base_url: 'https://old.example.test' } }],
  ['Antigravity', 'antigravity', 'oauth', { status: 'inactive', schedulable: false }],
  ['通用网关', 'gateway', 'gateway', { credentials: { base_url: 'https://gateway.example.test' } }],
]
const accounts = seeds.map(([name, platform, type, more], index) => ({
  id: 401 + index, name, platform, type, status: 'active', error_message: '', schedulable: true, notes: index === 2 ? '按量结算，周一对账' : null, concurrency: 10, current_concurrency: index % 3, priority: 1 + (index % 4) * 10, rate_multiplier: 1, load_factor: null,
  proxy_id: index % 3 === 0 ? 51 : null, proxy: index % 3 === 0 ? proxies[0] : undefined, credentials: {}, credentials_status: { has_api_key: type === 'apikey', has_access_token: type === 'oauth', has_refresh_token: type === 'oauth' }, extra: {},
  group_ids: [groups[index % 5].id, ...(index % 4 === 0 ? [groups[(index + 1) % 5].id] : [])], groups: [groups[index % 5]], last_used_at: ago(index * 37 + 1), expires_at: index === 7 ? Math.floor(Date.now() / 1000) + 86_400 * 4 : null, auto_pause_on_expired: index === 7,
  rate_limited_at: null, rate_limit_reset_at: null, overload_until: null, temp_unschedulable_until: null, temp_unschedulable_reason: '', session_window_start: null, session_window_end: null, session_window_status: null, created_at: ago(200_000 - index * 9000), updated_at: ago(40 + index), ...more,
}))
const usage = (account, index) => account.type !== 'oauth' ? { updated_at: ago(3), five_hour: null, seven_day: null, seven_day_sonnet: null }
  : account.platform === 'gemini' ? { updated_at: ago(3), five_hour: null, seven_day: null, seven_day_sonnet: null, gemini_pro_daily: window(42, 9, 5), gemini_flash_daily: window(18, 9, 6) }
  : { updated_at: ago(3), five_hour: window([38, 96, 0, 71, 0, 0, 0, 0, 24][index] ?? 12, 3, index), seven_day: window([64, 82, 0, 47, 0, 0, 0, 0, 91][index] ?? 30, 70, index + 20, 7), seven_day_sonnet: null }
const stats = (id) => ({ requests: Math.round(120 + noise(id) * 5200), tokens: Math.round(noise(id + 1) * 8e7), cost: 2 + noise(id + 2) * 80, user_cost: 3 + noise(id + 2) * 95, standard_cost: 5 + noise(id + 2) * 120, api_equivalent_cost: 6 + noise(id + 2) * 140, upstream_errors: id % 3 === 0 ? 7 : 0, updated_at: ago(1), lifetime_status: 'ready' })
const bounds = { min: null, max: null }
const performance = (id) => ({ account_id: id, statistics_status: 'ready', statistics_updated_at: ago(2), avg_cache_percent: 40 + noise(id) * 50, cache_samples: 210, avg_tps: 28 + noise(id + 4) * 60, degradation_percent: id % 4 ? 0 : 8.3, avg_ttft_ms: 420 + noise(id + 5) * 1900, tps_samples: 180, ttft_samples: 184, quality_samples: 12, config: { enabled: id % 2 === 0, tps: { min: 15, max: null }, degradation: bounds, ttft: { min: null, max: 4000 }, upstream_error: bounds }, revision: 1, paused: false, pause_generation: 0, paused_at: null, reason: '', window_start: ago(60), window_end: ago(0), upstream_error: { percent: 1.2, failures: 3, total: 250, source: 'process_local_http_responses', observed_since: ago(60), window_complete: true } })
const usageStats = () => {
  const history = Array.from({ length: 30 }, (_, i) => ({ date: day(29 - i), label: day(29 - i).slice(5), requests: Math.round(400 + noise(i) * 3000), tokens: Math.round(noise(i + 1) * 6e7), cost: 12 + noise(i) * 60, actual_cost: 9 + noise(i) * 42, user_cost: 14 + noise(i) * 66, upstream_errors: i % 5 ? 0 : 3 }))
  const sum = (key) => history.reduce((total, row) => total + row[key], 0), top = history[12]
  return { history, summary: { days: 30, actual_days_used: 30, total_cost: sum('actual_cost'), total_user_cost: sum('user_cost'), total_standard_cost: sum('cost'), total_requests: sum('requests'), total_tokens: sum('tokens'), avg_daily_cost: sum('actual_cost') / 30, avg_daily_user_cost: sum('user_cost') / 30, avg_daily_requests: sum('requests') / 30, avg_daily_tokens: sum('tokens') / 30, avg_duration_ms: 2840, total_upstream_errors: 18, today_upstream_errors: 0, today: { ...history[29], cost: history[29].actual_cost }, highest_cost_day: { ...top, cost: top.actual_cost }, highest_request_day: { ...top, cost: top.actual_cost } },
    models: models.slice(0, 4).map((model, i) => ({ model, requests: 6000 / (i + 1), input_tokens: 4e7, output_tokens: 5e6, cache_creation_tokens: 0, cache_read_tokens: 2e7, total_tokens: 6.5e7 / (i + 1), cost: 300 / (i + 1), actual_cost: 220 / (i + 1), account_cost: 220 / (i + 1) })), endpoints: [{ endpoint: '/v1/responses', requests: 5200, total_tokens: 5e7, cost: 220, actual_cost: 180 }, { endpoint: '/v1/messages', requests: 1800, total_tokens: 1.4e7, cost: 80, actual_cost: 61 }], upstream_endpoints: [{ endpoint: '/v1/responses', requests: 7000, total_tokens: 6.4e7, cost: 300, actual_cost: 241 }] }
}

const quality = (action, more = {}) => ({ expected_answer: '21', action, remove_group_ids: [10], auto_restore: true, retest_rest_minutes: 10, judge: { mode: 'exact' }, ...more })
const plans = accounts.slice(0, 6).map((account, index) => ({ id: 701 + index, account_id: account.id, account_name: account.name, model_id: models[index % 3], cron_expression: ['*/30 * * * *', '0 * * * *', '0 */6 * * *'][index % 3], enabled: index !== 4, max_results: 50, auto_recover: true, last_run_at: ago(18 + index * 6), next_run_at: resets(.2 + index * .3), running_until: null, created_at: ago(50_000), updated_at: ago(500),
  pelican_config: { rule_name: index === 0 ? '主力每半小时' : undefined, prompt: '一共有几颗糖？', reasoning_effort: 'medium', parallel_count: 3, model_ids: index ? undefined : models.slice(0, 2), question_kind: index === 5 ? 'state_probe' : 'candy', quality: quality(['remove_groups', 'remove_models', 'disable_scheduling', 'observe_only', 'remove_groups', 'isolate_models'][index], { remove_models: index === 1 ? ['gpt-6.1-terra'] : [] }) } }))
const operations = Array.from({ length: 24 }, (_, index) => { const plan = plans[index % plans.length], bad = index % 5 === 3; return { id: 9000 - index, plan_id: plan.id, account_id: plan.account_id, account_name: plan.account_name, status: bad ? 'failed' : 'success', response_text: bad ? '一共有 19 颗。' : '一共有 21 颗。', error_message: index === 8 ? '上游返回 503' : '', latency_ms: 1800 + noise(index) * 9000, started_at: ago(index * 34 + 6), finished_at: ago(index * 34 + 5), created_at: ago(index * 34 + 5), quality_round_id: `round-${index}`, quality_action: bad ? (index === 3 ? 'action_conflict' : 'groups_removed') : index % 5 === 4 ? 'restored' : 'passed', passed_count: bad ? 1 : 3, total_count: 3, skipped_count: 0, result_ids: [9000 - index], pelican_config: { ...plan.pelican_config, trigger_source: index % 4 ? 'scheduled' : 'manual', model_id: plan.model_id } } })

const watched = accounts.filter(account => ['oauth', 'apikey'].includes(account.type)).slice(0, 8).map((account, index) => ({ account_id: account.id, account_name: account.name, platform: account.platform, type: account.type, group_id: account.type === 'apikey' ? 'g-north' : `account-${account.id}`, group_name: account.type === 'apikey' ? '北线中转' : account.name, group_mode: account.type === 'apikey' ? 'manual' : 'account', balance: account.type === 'apikey' ? 18.4 + index * 21 : null, unit: 'USD', probe_enabled: true, balance_status: account.type === 'apikey' ? 'ok' : 'unsupported', received_at: ago(9),
  usage_windows: account.type === 'oauth' ? [{ window: '5h', label: '5h', used_percent: 38, status: 'ok', observed_at: ago(4), resets_at: resets(3) }, { window: '7d', label: '7d', used_percent: 64, status: 'ok', observed_at: ago(4), resets_at: resets(70) }] : [] }))
const opsConfig = { enabled: true, recipient: 'ops@example.test', email_name: '值班邮箱', balance_low: true, balance_low_disabled_account_ids: [], weekly_quota: true, cooldown_minutes: 60, webhooks: [{ id: 'hook-1', name: '运维群', provider: 'feishu', enabled: true, url_configured: true, secret_configured: true }], groups: [{ id: 'g-north', name: '北线中转', provider_id: 1, provider: 'sub2api', site: 'relay.example.test', account_ids: watched.filter(a => a.type === 'apikey').map(a => a.account_id) }], balance_thresholds: [{ account_id: 403, enabled: true, threshold: 20, unit: 'USD', notify_alert: true, notify_recovery: true }], quota_thresholds: [{ account_id: 401, enabled: true, threshold_percent: 90, window: '7d', notify_alert: true, notify_recovery: false }] }
const events = [['balance_threshold', 'alert', 403], ['quota_threshold', 'alert', 402], ['quota_threshold', 'recovery', 402], ['balance_low', 'alert', 410], ['weekly_quota', 'alert', 409]].map(([kind, phase, account_id], index) => ({ id: `ev-${index}`, phase, account_id, account_name: accounts.find(a => a.id === account_id).name, kind, signal: kind === 'weekly_quota' ? 'weekly_error_code' : 'balance_error_code', http_status: 402, first_seen: ago(90 + index * 300), last_seen: ago(80 + index * 300), occurrences: 1 + index, state: ['sent', 'sent', 'sent', 'failed', 'pending'][index], last_sent_at: ago(89), next_send_at: resets(1), attempts: 1, details: { balance: 12.4, threshold: 20, unit: 'USD', used_percent: 92, threshold_percent: 90, window: '7d' }, deliveries: { 'hook-1': { provider: 'feishu', name: '运维群', status: index === 3 ? 'failed' : 'sent', attempts: 1, last_sent_at: ago(89) } } }))
const map = (ids, make) => Object.fromEntries((ids ?? []).map(id => [id, make(Number(id))]))

const templates = [{ id: 31, account_filter: { group: '10', type: 'oauth', statuses: ['active'] }, model_id: models[0], cron_expression: '0 * * * *', enabled: true, max_results: 50, pelican_config: plans[1].pelican_config, plan_ids: [702], last_synced_at: ago(20), created_at: ago(9000), updated_at: ago(300) }]
const presets = [{ id: 1, name: '标准质检', model_id: models[0], cron_expression: '0 * * * *', enabled: true, max_results: 50, pelican_config: plans[0].pelican_config, created_at: ago(9000), updated_at: ago(300) }]
function nextId(rows) { return Math.max(0, ...rows.map(row => row.id)) + 1 }
function matches(rows, query) {
  const key = query.get('sort_by')
  if (!key) return rows
  const direction = query.get('sort_order') === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => direction * String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'zh', { numeric: true }))
}
function updateRow(rows, row, method, body) {
  if (!row) return { __status: 404 }
  if (method === 'DELETE') { rows.splice(rows.indexOf(row), 1); return { message: 'OK' } }
  if (method === 'PUT') Object.assign(row, body, { id: row.id, updated_at: ago(0) })
  return row
}
const patrol = {
  enabled: false, group_ids: [], model_id: 'gpt-6-astra', reasoning_effort: 'high',
  parallel_count: 2, min_correct: 3, min_reasoning_tokens: 100, confirm_rounds: 2,
  cron_expression: '0 */6 * * *', max_results: 20, updated_at: ago(2),
}

export default ({ path, method, query, body, response }) => {
  if (path === '/admin/account-quality-strict-patrol') {
    if (method === 'PUT') Object.assign(patrol, body, { updated_at: ago(0) })
    return patrol
  }
  if (path === '/admin/accounts/check-mixed-channel') return { has_risk: false }
  if (path === '/admin/accounts' && method === 'POST') {
    const row = { status: 'active', schedulable: true, credentials: {}, extra: {}, group_ids: [], ...body, id: nextId(accounts), created_at: ago(0), updated_at: ago(0) }
    row.groups = groups.filter(group => row.group_ids?.includes(group.id))
    accounts.push(row)
    return row
  }
  if (path === '/admin/account-ops/notification-settings' || (path === '/admin/account-ops/config' && method === 'PUT')) return Object.assign(opsConfig, body)
  if (path === '/admin/account-ops/groups' && method === 'PUT') return Object.assign(opsConfig, { groups: body.groups })
  if (/^\/admin\/account-ops\/webhooks\/[^/]+\/test$/.test(path)) return { ok: true }
  if (/^\/admin\/account-ops\/accounts\/\d+\/balance\/refresh$/.test(path)) return { account_id: Number(path.split('/')[4]), balance_status: 'ok' }
  const rule = path.match(/^\/admin\/account-ops\/rules\/(batch|\d+)$/)
  if (rule) {
    const changes = rule[1] === 'batch' ? body.groups ?? [body] : [{ account_ids: [Number(rule[1])], rule: body ?? { metric: query.get('metric') } }]
    for (const change of changes) {
      const key = change.rule.metric === 'quota' ? 'quota_thresholds' : 'balance_thresholds'
      for (const account_id of change.account_ids) {
        const existing = opsConfig[key].find(entry => entry.account_id === account_id)
        opsConfig[key] = opsConfig[key].filter(entry => entry.account_id !== account_id)
        if (method !== 'DELETE') opsConfig[key].push({ ...existing, ...change.rule, account_id })
      }
    }
    return opsConfig
  }
  const result = path.match(/^\/admin\/scheduled-test-plans\/(\d+)\/results\/(\d+)$/)
  if (result) return operations.find(item => item.plan_id === Number(result[1]) && item.id === Number(result[2])) ?? { __status: 404 }
  const qualityPlan = path.match(/^\/admin\/(?:scheduled-test-plans|account-quality-plans)\/(\d+)(?:\/(ownership|run))?$/)
  if (qualityPlan) {
    const row = plans.find(plan => plan.id === Number(qualityPlan[1]))
    if (!row) return { __status: 404 }
    if (qualityPlan[2] === 'ownership') return { plan_id: row.id, account_id: row.account_id, action: row.pelican_config?.quality?.action, fence: `demo-${row.id}`, models: [], group_ids: [], entries: [], relinquishable_count: 0, ownership_retained: false, restrictions_changed: false }
    if (qualityPlan[2] === 'run') {
      const id = nextId(operations)
      row.last_run_at = ago(0)
      operations.unshift({ id, result_ids: [id], plan_id: row.id, account_id: row.account_id, account_name: row.account_name, started_at: ago(0), finished_at: ago(0), latency_ms: 420, status: 'success', passed_count: 1, total_count: 1, quality_action: 'passed', response_text: row.pelican_config?.quality?.expected_answer || 'OK', pelican_config: { ...row.pelican_config, trigger_source: 'manual' } })
      return {}
    }
    return updateRow(plans, row, method, body)
  }
  if (path === '/admin/scheduled-test-plans' && method === 'POST') {
    const row = { ...body, id: nextId(plans), account_name: accounts.find(account => account.id === body.account_id)?.name, next_run_at: resets(1), created_at: ago(0), updated_at: ago(0) }
    plans.push(row)
    return row
  }
  const reusable = path.match(/^\/admin\/account-quality-(templates|presets)(?:\/(\d+))?$/)
  if (reusable) {
    const rows = reusable[1] === 'templates' ? templates : presets
    if (method === 'GET') return rows
    let row = rows.find(item => item.id === Number(reusable[2]))
    if (method === 'POST') {
      row = { ...body, id: nextId(rows), plan_ids: [], created_at: ago(0), updated_at: ago(0) }
      rows.push(row)
    }
    if (!row) return { __status: 404 }
    updateRow(rows, row, method, body)
    if (rows === presets) return row
    const linked = plans.filter(plan => row.plan_ids.includes(plan.id))
    if (method === 'DELETE') {
      const remove = query.get('delete_plans') === 'true'
      if (remove) for (const plan of linked) plans.splice(plans.indexOf(plan), 1)
      return { deleted: remove ? linked.length : 0 }
    }
    for (const plan of linked) Object.assign(plan, body)
    return { template: row, created: 0, updated: linked.length, failed: 0 }
  }
  if (path === '/admin/accounts' && method === 'GET') {
    let rows = accounts
    for (const key of ['platform', 'type']) if (query.get(key)) rows = rows.filter(row => row[key] === query.get(key))
    if (query.get('group')) rows = rows.filter(row => query.get('group') === 'ungrouped' ? !row.group_ids?.length : row.group_ids?.includes(Number(query.get('group'))))
    const filters = new URLSearchParams(query)
    const privacy = filters.get('privacy_mode')
    if (privacy) rows = rows.filter(row => (row.extra?.privacy_mode || '__unset__') === privacy)
    const status = filters.get('status')
    if (['rate_limited', 'temp_unschedulable', 'unschedulable'].includes(status)) {
      filters.delete('status')
      rows = rows.filter(row => status === 'unschedulable' ? !row.schedulable : Date.parse(status === 'rate_limited' ? row.rate_limit_reset_at : row.temp_unschedulable_until) > Date.now())
    }
    return paged(matches(rows, query), filters, ['name', 'notes', 'id'])
  }
  if (path === '/admin/accounts/management-capabilities') return { concurrency_upgrade_enabled: true }
  if (path === '/admin/accounts/upstream-billing-probe/settings') return { enabled: true, interval_minutes: 30 }
  if (path === '/admin/accounts/upstream-billing-rates') return { items: accounts.map(account => ({ account_id: account.id, snapshot: null })), total: accounts.length, page: 1, page_size: 50 }
  if (path === '/admin/settings/openai-weekly-quota' && method === 'PUT') {
    const tier = weeklyPlans.find(row => row.plan === body.plan)
    if (!tier || !(body.weekly_limit > 0)) return { __status: 400 }
    tier.remaining *= body.weekly_limit / tier.weekly_limit
    tier.weekly_limit = body.weekly_limit
    return tier
  }
  if (path === '/admin/accounts/openai-weekly-quota') return {
    generated_at: ago(1), included_accounts: 7, tiers: weeklyPlans,
    total_remaining: weeklyPlans.reduce((sum, tier) => sum + tier.remaining, 0),
    total_weekly_limit: weeklyPlans.reduce((sum, tier) => sum + tier.weekly_limit * tier.account_count, 0),
    excluded: { inactive: 1, expired_snapshot: 2 }, oldest_snapshot_at: ago(180), latest_snapshot_at: ago(2),
  }
  if (path === '/admin/accounts/usage/batch') return { usage: map(body?.account_ids, id => usage(accounts.find(a => a.id === id) ?? accounts[0], id - 401)), errors: {} }
  if (path === '/admin/accounts/today-stats/batch') return { stats: map(body?.account_ids, stats) }
  if (path === '/admin/accounts/performance') return map(body?.account_ids, performance)
  if (path === '/admin/accounts/openai-request-timezones') return { default: 'Asia/Shanghai', timezones: ['Asia/Shanghai', 'America/Los_Angeles', 'UTC'] }
  if (path === '/admin/account-ops/config') return { config: opsConfig, smtp_configured: true, dropped_signals: 0, storage_failures: 0, encryption_key_configured: true }
  if (path === '/admin/account-ops/threshold-accounts') return { items: watched }
  if (path === '/admin/account-ops/groups') return { groups: opsConfig.groups.map(group => ({ ...group, default_name: group.name, mode: 'manual' })) }
  if (path === '/admin/account-ops/alerts') return { items: events, has_more: false }
  if (path === '/admin/upstream-channels') return { items: [channel, { id: 2, code: 'direct', name: '官方直连', remark: '', revision: 1, members: 6 }], total: 2 }
  if (path === '/admin/upstream-channel-bindings') return { items: (query.get('account_ids') ?? '').split(',').map(Number).filter(id => id === 403).map(id => ({ account_id: id, account_name: 'Terra 中转', deleted: false, channel_id: 1, revision: 1, channel })) }
  if (path === '/admin/account-quality-plans') return plans


  if (path === '/admin/account-quality-results') return Number(query.get('before_id')) ? { items: [], next_cursor: 0 } : { items: operations, next_cursor: 0 }
  const plan = path.match(/^\/admin\/scheduled-test-plans\/(\d+)\/results$/)
  if (plan) return operations.filter(item => item.plan_id === Number(plan[1]))
  if (path === '/admin/proxies/native-ipv6' && method === 'GET') return {
    configured: false, available: false, prefix: '', interface: '', ready: 0, pending: 0, auto_assign: false,
  }
  if (path === '/admin/proxies' && method === 'GET') return paged(matches(proxies.filter(p => !query.get('protocol') || p.protocol === query.get('protocol')), query), query, ['name', 'host'])
  if (path === '/admin/proxies' && method === 'POST') {
    const row = { ...body, id: nextId(proxies), account_count: 0, status: 'active', created_at: ago(0), updated_at: ago(0) }
    proxies.push(row)
    return row
  }
  if (path === '/admin/proxies/all') return proxies
  const proxy = path.match(/^\/admin\/proxies\/(\d+)(?:\/([\w-]+))?$/)
  if (proxy) {
    const row = proxies.find(item => item.id === Number(proxy[1]))
    if (!proxy[2]) return updateRow(proxies, row, method, body)
    if (!row) return { __status: 404 }
    if (proxy[2] === 'accounts') return accounts.slice(0, row?.account_count || 0).map(({ id, name, platform, type, notes }) => ({ id, name, platform, type, notes }))
    if (proxy[2] === 'test') return { success: true, message: '', latency_ms: 142, ip_address: row.host, country: row.country, country_code: row.country_code, city: row.city, region: row.region }
    if (proxy[2] === 'quality-check') return { proxy_id: row.id, score: 88, grade: 'B', summary: '', exit_ip: row.host, country: row.country, country_code: row.country_code, base_latency_ms: 142, passed_count: 3, warn_count: 1, failed_count: 0, challenge_count: 0, checked_at: Math.floor(Date.now() / 1000), items: ['base_connectivity', 'openai', 'anthropic', 'gemini'].map((target, i) => ({ target, status: i === 3 ? 'warn' : 'pass', http_status: 200 + i, latency_ms: 140 + i * 60, message: i === 3 ? '响应偏慢' : '' })) }
  }
  const account = path.match(/^\/admin\/accounts\/(\d+)(?:\/([\w/-]+))?$/)
  if (!account) return
  const row = accounts.find(item => item.id === Number(account[1]))
  if (!row) return account[2] ? undefined : { __status: 404 }
  if (!account[2]) return updateRow(accounts, row, method, body)
  if (account[2] === 'schedulable') return Object.assign(row, { schedulable: body.schedulable })
  if (account[2] === 'test' && method === 'POST') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
    for (const event of [{ type: 'test_start', model: body.model_id }, { type: 'content', text: 'OK' }, { type: 'test_complete', success: true }]) response.write(`data: ${JSON.stringify(event)}\n\n`)
    response.end()
    return
  }
  if (account[2] === 'models/reasoning') return { supported_reasoning_levels: ['low', 'medium', 'high'], default_reasoning_level: 'medium' }
  if (account[2] === 'usage') return usage(row, row.id - 401)
  if (account[2] === 'today-stats') return stats(row.id)
  if (account[2] === 'stats') return usageStats()
  if (account[2] === 'models') return models.map(id => ({ id, type: 'model', display_name: id, created_at: ago(9000) }))
  if (account[2] === 'schedulable-timers') return { tasks: [], history: [], server_now: ago(0), poll_seconds: 30, open_grace_seconds: 900, max_delay_minutes: 10_080 }
  if (account[2] === 'scheduled-test-plans') return plans.filter(item => item.account_id === row.id)
  if (account[2] === 'performance/events') return []
  if (account[2] === 'auth-connections') return [['codex', '主授权', 'active', true], ['bps', 'Excel 插件', 'disabled', false]].map(([kind, label, status, preferred], index) => ({ id: `${row.id}-${kind}`, kind, label, status, preferred, scopes: [], capabilities: [], revision: 1 + index, expires_at: resets(240) }))
}
