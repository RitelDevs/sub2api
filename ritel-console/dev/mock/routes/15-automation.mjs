// 仅供本地管理界面使用。状态随 mock 模块重新加载而重置。
import { ago, groups, models, paged } from '../fixtures.mjs'

const accounts = ['Astra 主账号', 'Astra 备用', 'Terra 中转']
let auto = { revision: '1', platform: 'openai', enabled: true, priority: 1, concurrency: 5, base_rpm: 200, load_factor: 1, group_ids: [10], selected_models: models.slice(0, 2), auto_proxy_enabled: false, static_proxy_ids: [], upgrade_enabled: true, upgrade_group_ids: [10], successes_per_step: 20, upgrade_step: 1, max_concurrency: 15, cooldown_seconds: 300 }
const events = accounts.map((account_name, i) => ({ id: 10-i, account_id: 401+i, account_name, platform: 'openai', kind: ['concurrency_upgraded','initial_applied','failure_cooldown'][i], created_at: ago(i*45+4), details: { priority: 1, load_factor: 1, previous_concurrency: 5, concurrency: i ? 5 : 6, group_ids: [10], cooldown_seconds: 300 } }))
let config = { performance_scope: 'account', enabled: true, mode: 'balanced', group_ids: [10], models: [models[0]], window_minutes: 60, min_samples: 5, target_ttft_ms: 3000, target_tps: 30, max_load_percent: 80, min_quality_percent: 90, quality_max_age_hours: 24, quality_weight: 30, latency_weight: 25, load_weight: 25, cost_weight: 20, error_rate_weight: 25, cache_weight: 15 }
const bindings = new Map()
function analysis(query) {
  const common = { at: ago(0), model: query.get('model') || models[0], group_id: Number(query.get('group_id')) || null, config_revision: '1' }
  const candidates = accounts.map((account_name, i) => {
    const account_id = 401+i, samples = 180-40*i, ttft = 580+240*i
    const performance = { account_id, avg_tps: 56-i*8, avg_cache_percent: 87-i*7, cache_samples: samples, avg_ttft_ms: ttft, degradation_percent: i, tps_samples: samples, ttft_samples: samples, quality_samples: 20, config: {}, revision: 1, paused: false, pause_generation: 0, paused_at: null, reason: '', window_start: ago(60), window_end: ago(0), upstream_error: { source: 'process_local_http_responses', failures: i, total: samples, percent: i*100/samples, observed_since: ago(60), window_complete: true } }
    return { account_id, account_name, performance, score: 96-i*6, base_score: 96-i*5, tier: 'eligible', reasons: [], priority: 1, concurrency: 10, load_factor: 1, load_percent: 60-20*i, waiting: 0, rate: .1, revenue: 5, theoretical_cost: 1, profit: 4, margin: .8, economics_source: 'usage', profit_samples: samples, samples, p90_ttft_ms: ttft*2, quality_samples: 20, quality_passed: 20-i }
  })
  const snapshot = { ...common, mode: config.mode, performance_scope: config.performance_scope, performance_source: 'account_performance', selection_policy: 'read_only_analysis', history_ready: true, history_status: 'ready', window_minutes: Number(query.get('minutes')) || 60, candidates }
  return { snapshot, latency: { ...common, bucket_minutes: 5, accounts: candidates.map(({account_id,account_name,samples,p90_ttft_ms}) => ({ account_id,account_name,samples,p90_ttft_ms,p50_ttft_ms:p90_ttft_ms/2,p99_ttft_ms:p90_ttft_ms*2,slow_samples:0,error_samples:0,error_rate:0,buckets:[] })) } }
}

let settings = { enabled: true, api_enabled: true, max_items: 30, auto_cleanup: true, retention_days: 30 }
let bank = { revision: 1, questions: [{ id: 'harbor', prompt: '用 SVG 画一只站在码头上的鹈鹕。', criteria: ['能看清鹈鹕的长喙和脚下的码头。'] }] }
const plans = [], results = []
function plan(input, id) {
  const group = groups.find(g => g.id === input.group_id)
  return { id, group_id: group.id, group_name: group.name, group_status: group.status, group_platform: group.platform, today_cost_usd: 0, total_cost_usd: 0, today_cost_incomplete: false, total_cost_incomplete: false, model_id: input.model_id, enabled: input.enabled, cron_expression: input.cron_expression, pelican_config: { prompt_mode: input.prompt_mode, prompt: input.prompt, reasoning_effort: input.reasoning_effort, parallel_count: input.parallel_count, model_id: input.model_id }, last_run_at: null, next_run_at: input.enabled ? ago(-30) : null, created_at: ago(4000), updated_at: ago(0) }
}
function runTest(p, minutes, failed = false) {
  const created_at = ago(minutes)
  const result = { id: 101+results.length, plan_id: p.id, group_id: p.group_id, group_name: p.group_name, account_id: 401, account_name: accounts[0], attempts: [], status: failed ? 'failed' : 'success', error_message: failed ? '上游请求超时' : '', latency_ms: failed ? 30000 : 1850, cost_usd: failed ? null : .012, cost_incomplete: failed, pelican_config: p.pelican_config, started_at: created_at, finished_at: created_at, created_at }
  results.unshift(result)
  p.last_run_at = created_at
  p.last_result = result
  p.today_cost_usd += result.cost_usd || 0
  p.total_cost_usd += result.cost_usd || 0
}
for (const i of [0,1]) plans.push(plan({ group_id: 10, enabled: !i, model_id: models[i], cron_expression: '0 * * * *', prompt_mode: 'custom', prompt: bank.questions[0].prompt, reasoning_effort: 'medium', parallel_count: 1 }, i+1))
runTest(plans[0], 66); runTest(plans[1], 45, true); runTest(plans[0], 6)
let nextPlan = 3
export default ({path, method, query, body}) => {
  if (path === '/admin/account-ops/auto-config') {
    if (method === 'PUT') auto = { ...auto, ...body, revision: String(Number(auto.revision)+1) }
    return auto
  }
  if (path === '/admin/account-ops/auto-config/events') return { items: events.filter(e => !query.get('kind') || query.get('kind') === e.kind), has_more: false }
  if (path.startsWith('/admin/priority-scheduling/')) {
    const group_id = Number(query.get('group_id') || body?.group_id)
    switch (path.slice('/admin/priority-scheduling/'.length)) {
      case 'config': if (method === 'PUT') config = body; return config
      case 'models': return { models: models.slice(0,3) }
      case 'snapshot': case 'analysis': return analysis(query)
      case 'latency': return analysis(query).latency
      case 'recompute': { const { snapshot } = analysis(query); return { before: snapshot, after: snapshot, diff: [], timed_out: false } }
      case 'sticky-bindings': case 'sticky-bindings/clear': {
        const rows = bindings.get(group_id) ?? [{ account_id: 401, count: 3 }, { account_id: 403, count: 1 }]
        const by_account = method === 'POST' ? rows.filter(r => !body.account_ids.includes(r.account_id)) : rows
        const total = by_account.reduce((sum, r) => sum+r.count, 0)
        if (!body?.dry_run) bindings.set(group_id, by_account)
        return { group_id, by_account, total, remaining: total, deleted: rows.reduce((sum,r) => sum+r.count,0)-total, dry_run: body?.dry_run }
      }
    }
  }
  if (path === '/admin/pelican-showcase/settings') { if (method === 'PUT') settings = body; return settings }
  if (path === '/admin/pelican-question-bank') { if (method === 'PUT') bank = { ...body, revision: bank.revision+1 }; return bank }
  if (path === '/admin/pelican-group-tests') {
    if (method === 'POST') { plans.unshift(plan(body,nextPlan++)); return plans[0] }
    return plans
  }
  const match = path.match(/^\/admin\/pelican-group-tests\/(\d+)(\/run)?$/)
  if (match) {
    const index = plans.findIndex(p => p.id === Number(match[1]))
    if (index < 0) return { __status: 404 }
    if (method === 'DELETE') { plans.splice(index,1); return {} }
    if (match[2] && method === 'POST') runTest(plans[index],0)
    if (method === 'PUT') {
      const updated = plan(body, plans[index].id)
      Object.assign(plans[index], { enabled: updated.enabled, model_id: updated.model_id, cron_expression: updated.cron_expression, pelican_config: updated.pelican_config, next_run_at: updated.next_run_at })
    }
    return plans[index]
  }
  if (path === '/admin/pelican-group-test-results') return paged(results.filter(r => !Number(query.get('plan_id')) || r.plan_id === Number(query.get('plan_id'))), query)
  if (path.startsWith('/admin/pelican-group-test-results/')) return { ...results.find(r => path.endsWith('/'+r.id)), response_text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="lightblue"/><path stroke="saddlebrown" stroke-width="10" d="M20 160H300"/><path stroke="orange" stroke-width="5" d="M172 120V155M202 120V155"/><ellipse cx="185" cy="108" rx="64" ry="37" fill="white"/><circle cx="142" cy="68" r="27" fill="white"/><path fill="orange" d="M130 60L42 68Q86 105 130 76Z"/><circle cx="136" cy="55" r="4"/></svg>' }
}
