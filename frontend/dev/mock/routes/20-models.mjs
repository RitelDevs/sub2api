// 模型与状态：模型广场、可用渠道、渠道状态、鹈鹕测智、公开中转。
import { ago, groups, noise, paged } from '../fixtures.mjs'

const M = 1e-6
const price = (input, output, read = null, write = null, more = {}) => ({ billing_mode: 'token', input_price: input * M, output_price: output * M, cache_read_price: read === null ? null : read * M, cache_write_price: write === null ? null : write * M, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [], ...more })
const tier = (min, max, factor, label = '') => ({ min_tokens: min, max_tokens: max, tier_label: label, input_price: null, output_price: null, cache_read_price: null, cache_write_price: null, per_request_price: null, input_multiplier: factor, output_multiplier: factor === 1 ? 1 : 1.5, cache_read_multiplier: factor, cache_write_multiplier: factor })
const flat = (label, value) => ({ min_tokens: 0, max_tokens: null, tier_label: label, input_price: null, output_price: null, cache_read_price: null, cache_write_price: null, per_request_price: value })
const media = (billing_mode, per_request_price, intervals = []) => ({ ...price(0, 0), billing_mode, input_price: null, output_price: null, per_request_price, intervals })
const model = (name, platform, pricing, more = {}) => ({ name, platform, pricing, default_pricing: pricing, official_pricing: pricing?.billing_mode === 'token' ? { input_price: pricing.input_price, output_price: pricing.output_price, cache_read_price: pricing.cache_read_price, cache_write_price: pricing.cache_write_price, intervals: pricing.intervals } : null, ...more })
const openai = [
  model('gpt-6-astra', 'openai', price(5, 30, .5, 6.25, { cache_write_12h_price: 10 * M, intervals: [tier(0, 272_000, 1), tier(272_000, null, 2)] }), { long_context_basis: 'whole_request' }),
  model('gpt-6.1-terra', 'openai', price(1.25, 10, .125)), model('gpt-6.2-sol', 'openai', price(2.5, 15, .25, 3.125)), model('gpt-6-luna', 'openai', price(.25, 2, .025)), model('gpt-6-luna-mini', 'openai', price(.05, .4, .005)),
]
const anthropic = [
  model('claude-opus-5-6', 'anthropic', price(5, 25, .5, 6.25, { cache_write_1h_price: 10 * M })), model('claude-sonnet-5-6', 'anthropic', price(3, 15, .3, 3.75, { cache_write_1h_price: 6 * M, reasoning_effort_multipliers: { high: 1.2 } })), model('claude-haiku-5', 'anthropic', price(1, 5, .1, 1.25)),
]
const gemini = [model('gemini-3-pro', 'gemini', price(2, 12, .2, null, { intervals: [tier(0, 200_000, 1), tier(200_000, null, 2)] })), model('gemini-3-flash', 'gemini', price(.3, 2.5, .03))]
const domestic = [
  model('deepseek-v4', 'deepseek', price(.28, .42, .028), { time_pricing: { timezone: 'Asia/Shanghai', periods: [{ start_time: '00:30', end_time: '08:30', multiplier: .5 }] } }),
  model('kimi-k3', 'kimi', price(.6, 2.5, .15)), model('glm-5.3', 'zhipu', price(.5, 2, .1)), model('qwen3-max', 'qwen', price(.86, 3.4)),
]
const visora = [model('gpt-image-3', 'openai', media('image', .04, [flat('1K', .04), flat('2K', .08), flat('4K', .16)])), model('visora-video-1', 'openai', media('video', .12)), model('gpt-image-3-preview', 'openai', null)]
const plazaGroups = [openai, anthropic, gemini, domestic, visora].map((models, index) => ({
  ...groups[index], description: ['', '官方直连，支持 1 小时缓存', '', '晚间更便宜', ''][index], peak_rate_enabled: index === 1, peak_start: '14:00', peak_end: '18:00', peak_rate_multiplier: 1.5,
  image_rate_independent: index === 4, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true, models,
})).concat([{ ...groups[0], id: 21, name: '轻量池', rate_multiplier: .6, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true, is_exclusive: true, user_rate_multiplier: .5, subscription_type: 'subscription', models: [...openai.slice(1), anthropic[1], domestic[0]] }])

const plaza = (role) => ({
  mode: role === 'admin' ? 'v1' : 'v2', performance_enabled: true, usd_to_cny_rate: 7, description: '余额按美元计价，充值 1 元得 1 美元额度。',
  currency: { wallet_currency: 'USD', wallet_unit_value: 1, customer_currency: 'USD', official_currency: 'USD', official_platform_currencies: {}, official_model_currencies: {} }, groups: plazaGroups,
})
const performance = () => ({
  start: new Date(Math.floor(Date.now() / 3.6e6) * 3.6e6 - 23 * 3.6e6).toISOString(), bucket_seconds: 3600, summary: { success_rate: 99.42, avg_ttft_ms: 612, avg_latency_ms: 4380 },
  buckets: Array.from({ length: 24 }, (_, i) => i === 4 ? { success_rate: null, avg_ttft_ms: null, avg_latency_ms: null } : { success_rate: i === 9 ? 91.2 : 98 + noise(i) * 2, avg_ttft_ms: 400 + noise(i + 3) * 600, avg_latency_ms: 2600 + noise(i + 7) * 4000 }),
})

const channelGroup = (index, more = {}) => ({ id: plazaGroups[index].id, name: plazaGroups[index].name, platform: plazaGroups[index].platform, subscription_type: 'standard', rate_multiplier: plazaGroups[index].rate_multiplier, peak_rate_enabled: plazaGroups[index].peak_rate_enabled, peak_start: '14:00', peak_end: '18:00', peak_rate_multiplier: 1.5, is_exclusive: !!plazaGroups[index].is_exclusive, ...more })
const channels = [
  { name: '主力渠道', description: '覆盖日常对话和编码', platforms: [{ platform: 'openai', groups: [channelGroup(0), channelGroup(5)], supported_models: openai }, { platform: 'anthropic', groups: [channelGroup(1)], supported_models: anthropic }] },
  { name: 'Gemini 企业', description: '', platforms: [{ platform: 'gemini', groups: [channelGroup(2)], supported_models: gemini }] },
  { name: '国产直连', description: '晚间半价', platforms: [{ platform: 'deepseek', groups: [channelGroup(3)], supported_models: domestic }] },
  { name: 'Visora', description: '', platforms: [{ platform: 'openai', groups: [], supported_models: visora }] },
]

// ---------- 渠道状态 ----------
const statusOf = (seed) => { const value = noise(seed); return value > .985 ? 'failed' : value > .93 ? 'degraded' : 'operational' }
const monitors = [['主站通用', 'openai', 'gpt-6.1-terra'], ['Claude 专线', 'anthropic', 'claude-opus-5-6'], ['Gemini', 'gemini', 'gemini-3-pro'], ['DeepSeek 直连', 'deepseek', 'deepseek-v4'], ['Kimi', 'kimi', 'kimi-k3']].map(([name, provider, primary_model], index) => ({
  id: 41 + index, name, provider, group_name: name, primary_model, primary_status: index === 3 ? 'degraded' : 'operational', primary_latency_ms: 820 + index * 340, primary_ping_latency_ms: 38 + index * 21,
  availability_7d: [99.94, 99.61, 98.7, 93.42, 99.12][index], extra_models: index === 1 ? [{ model: 'claude-sonnet-5-6', status: 'operational', latency_ms: 700 }, { model: 'claude-haiku-5', status: 'operational', latency_ms: 420 }] : [],
  timeline: Array.from({ length: index === 4 ? 24 : 60 }, (_, i) => ({ status: index === 3 && i < 6 ? 'degraded' : statusOf(index * 97 + i), latency_ms: 700 + Math.round(noise(index + i) * 900), ping_latency_ms: 40, checked_at: ago(i * 2) })),
}))
const monitorDetail = (id) => { const item = monitors.find(row => row.id === id); return item && { id, name: item.name, provider: item.provider, group_name: item.group_name, models: [{ model: item.primary_model, latency_ms: 0 }, ...item.extra_models].map((entry, i) => ({ model: entry.model, latest_status: item.primary_status, latest_latency_ms: 820 + i * 90, availability_7d: item.availability_7d, availability_15d: item.availability_7d - .3, availability_30d: item.availability_7d - .8, avg_latency_7d_ms: 940 })) } }
const adminMonitors = monitors.map((item, index) => ({
  id: item.id, name: item.name, provider: item.provider, api_mode: 'chat_completions', check_mode: ['probe', 'probe', 'quota_probe', 'quota', 'probe'][index], endpoint: 'https://upstream.example.test', api_key_masked: 'sk-demo…0000', api_key_decrypt_failed: index === 4,
  primary_model: item.primary_model, extra_models: item.extra_models.map(entry => entry.model), group_name: item.group_name, enabled: index !== 4, interval_seconds: 60, jitter_seconds: 0, last_checked_at: ago(2), created_by: 1, created_at: ago(90_000), updated_at: ago(900),
  primary_status: item.primary_status, primary_latency_ms: item.primary_latency_ms, availability_7d: item.availability_7d, extra_models_status: item.extra_models, template_id: index === 0 ? 1 : null, extra_headers: {}, body_override_mode: 'off', body_override: null, account_id: null,
}))

const health = (score) => ({ overall: score === null ? 'unknown' : score > 80 ? 'healthy' : score > 55 ? 'warning' : 'critical', error_rate: score > 80 ? 'healthy' : 'warning', ttft: 'healthy', cache: 'healthy', score, error_rate_score: score, ttft_score: score, cache_score: score, minimum_sample: 5 })
const metric = (seed, error = .004) => ({ has_samples: true, success_requests: 980, error_requests: 4, request_count: 984, token_count: 9_600_000, rpm: 12 + noise(seed) * 30, tpm: 160_000 + noise(seed + 1) * 240_000, error_rate: error, cache_rate: .62 + noise(seed + 2) * .3, cache_rate_numerator: 1, cache_rate_denominator: 1,
  ttft: { sample_count: 900, p50_ms: 520 + Math.round(noise(seed) * 900), p90_ms: 1800, p95_ms: 2400, avg_ms: 760 }, duration: { sample_count: 900, p50_ms: 4200, p90_ms: 9000, p95_ms: 12000, avg_ms: 5200 } })
const rangeSpec = { '90m': [90, 300], '24h': [1440, 3600], '7d': [10_080, 21_600], '30d': [43_200, 86_400] }
const coverage = (range = '90m') => { const [minutes, step] = rangeSpec[range] ?? rangeSpec['90m'], end = Math.floor(Date.now() / step / 1000) * step * 1000, start = new Date(end - minutes * 60_000).toISOString(); return { requested_start: start, requested_end: new Date(end).toISOString(), coverage_start: start, data_through: new Date(end).toISOString(), computed_at: ago(1), aggregation_lag_seconds: 40, coverage_complete: true, bucket_seconds: step } }
const buckets = (seed, range) => { const cover = coverage(range), from = Date.parse(cover.requested_start), count = Math.round((Date.parse(cover.requested_end) - from) / cover.bucket_seconds / 1000); return Array.from({ length: count }, (_, i) => ({ i, value: noise(seed * 31 + i) })).filter(({ value }) => value > .04).map(({ i, value }) => { const score = value > .94 ? 38 : value > .82 ? 68 : 84 + value * 18; return { bucket_start: new Date(from + i * cover.bucket_seconds * 1000).toISOString(), metrics: metric(seed + i, score < 50 ? .22 : score < 80 ? .06 : .002), health: health(Math.min(100, score)) } }) }
const candy = (model, seed, minutes = 15) => ({ model, reasoning_effort: 'high', interval_minutes: minutes, history_limit: 60, results: Array.from({ length: 48 }, (_, i) => ({ checked_at: ago((47 - i) * minutes), verdict: noise(seed + i) > .96 ? 'error' : noise(seed + i) > .9 ? 'incorrect' : 'correct', latency_ms: 5200 + noise(i) * 4000, answer_preview: '21' })) })
const matrix = (query) => {
  const range = query.get('range') || '90m', by = query.get('group_by') || 'platform_group'
  const rows = [['openai', 10, '主站通用', 1, 'gpt-6.1-terra'], ['openai', 21, '轻量池', .6, 'gpt-6-luna'], ['anthropic', 11, 'Claude 专线', 1.2, 'claude-opus-5-6'], ['gemini', 12, 'Gemini', .8, 'gemini-3-pro'], ['deepseek', 13, '国产模型', .6, 'deepseek-v4']]
  return { coverage: coverage(range), group_by: by, items: rows.map(([platform, group_id, group_name, rate, name], index) => ({ platform, ...(by.includes('group') ? { group_id, group_name, group_rate_multiplier: rate } : {}), ...(by.includes('model') ? { model: name } : {}), metrics: metric(index, index === 4 ? .07 : .003), health: health(index === 4 ? 66 : 95), buckets: buckets(index + 1, range), sample_buckets: buckets(index + 9, range), candy_checks: index < 3 ? [candy(name, index), ...(index === 2 ? [candy('claude-sonnet-5-6', 40, 30)] : [])] : [] })) }
}
const v2Config = { version: 3, enabled: true, refresh_interval_seconds: 60, card_timeline_mode: 'windows', candy_history_limit: 60, candy_probes: [{ group_id: 10, enabled: true, model: 'gpt-6.1-terra', reasoning_effort: 'high', interval_minutes: 15 }], platforms: [['openai', true], ['anthropic', true], ['gemini', true], ['deepseek', true], ['grok', false], ['antigravity', false]].map(([platform, enabled]) => ({ platform, enabled, models: platform === 'openai' ? ['gpt-6.1-terra', 'gpt-6-luna'] : [] })), group_ids: [10, 11, 12, 13], group_order: [10, 11],
  health_thresholds: { minimum_sample: 5, warning_error_rate: .05, critical_error_rate: .2, target_ttft_ms: 2000, warning_ttft_ms: 6000, critical_ttft_ms: 20000, warning_cache_rate: .3, critical_cache_rate: .05, error_weight: .6, ttft_weight: .2, cache_weight: .2 }, ignored_error_categories: ['client_cancelled', 'content_policy', 'invalid_request'] }
const monitorV2 = (path, query) => {
  const range = query.get('range') || '90m', cover = coverage(range)
  if (path === 'snapshot') return { config: v2Config, coverage: cover, metrics: metric(3), health: health(95), trend: buckets(3, range) }
  if (path === 'matrix') return matrix(query)
  if (path === 'dimensions') return { platforms: ['openai', 'anthropic', 'gemini', 'deepseek'].map(value => ({ value, label: value, request_count: 900 })), groups: plazaGroups.slice(0, 4).map(group => ({ id: group.id, name: group.name, platform: group.platform, request_count: 400 })), models: [...openai, ...anthropic, ...gemini].map(entry => ({ value: entry.name, label: entry.name, platform: entry.platform, request_count: 120 })) }
  if (path === 'models') return { coverage: cover, items: [...openai, ...anthropic, ...gemini].map((entry, i) => ({ platform: entry.platform, model: entry.name, metrics: metric(i, i === 3 ? .08 : .002), health: health(i === 3 ? 62 : 94) })) }
  if (path === 'errors') return { coverage: cover, items: [['rate_or_capacity', .41, 38], ['timeout', .22, 20], ['upstream_5xx', .16, 15], ['client_cancelled', .14, 13], ['context_limit', .07, 6]].map(([category, rate, count]) => ({ category, rate, count, ignored: category === 'client_cancelled', details: [{ platform: 'openai', model: 'gpt-6.1-terra', status_code: 503, upstream_status_code: 429, message: 'Too many requests, retry after 12s', count }] })) }
  if (path === 'users') return { coverage: cover, items: ['ma***@example.test', 'Ritel', 'yu***@example.test', 'lin***@example.test'].map((display_label, i) => ({ user_id: 30 + i, rank: i + 1, display_label, is_self: i === 1, can_drilldown: false, metrics: metric(i + 50) })) }
  if (path === 'config') return v2Config
}

const v3Component = (id, name, status, availability, models, group = 10) => ({ id, name, description: '', models, multiplier: null, status, availability, requests: 48_210 - id * 900, probes: 3, last_data_at: ago(1), group_id: group,
  cells: Array.from({ length: 60 }, (_, i) => { const value = noise(id * 53 + i); if (value < .03) return null; const state = status === 'down' && i > 55 ? 'down' : status === 'degraded' && i > 53 ? 'degraded' : value > .985 ? 'down' : value > .95 ? 'degraded' : value < .05 ? 'insufficient' : 'operational'
    return { start: new Date(Math.floor(Date.now() / 3e5) * 3e5 - (59 - i) * 3e5).toISOString(), status: state, success_rate: state === 'down' ? .71 : state === 'degraded' ? .94 : .998, ttft_p50_ms: state === 'degraded' ? 15000 : 1000, top_error: state === 'down' ? 'upstream_5xx' : undefined, requests: 80, errors: state === 'down' ? 23 : 0, ignored_errors: 1 } }) })
const statusPage = () => { const slot = Math.floor(Date.now() / 3e5) * 3e5; return {
  generated_at: ago(0), interval_minutes: 5, cells: 60, availability_range: '7d', availability_since: ago(10_080), down_error_rate: .2, degraded_error_rate: .05, degraded_ttft_ms: 10000, min_requests: 3, data_through: ago(1), footer_note: '', idle_probe: true, open_incidents: 1,
  window: { start: new Date(slot - 59 * 3e5).toISOString(), end: new Date(slot + 3e5).toISOString(), latest: true, has_older: true }, featured: v3Component(1, 'Claude 专线', 'operational', 99.94, ['claude-opus-5-6', 'claude-sonnet-5-6'], 11),
  categories: [
    { id: 1, name: 'GPT', description: 'OpenAI 直连分组', availability: 99.41, components: [v3Component(2, '主站通用', 'operational', 99.82, []), v3Component(3, '轻量池', 'operational', 99.1, [], 21), v3Component(4, 'Visora 生图', 'operational', 98.7, ['gpt-image-3'], 14)] },
    { id: 2, name: 'Claude', description: '', availability: 97.3, components: [v3Component(5, 'Opus', 'operational', 99.9, ['claude-opus-5-6'], 11), v3Component(6, 'Sonnet', 'degraded', 94.7, ['claude-sonnet-5-6'], 11)] },
    { id: 3, name: '国产模型', description: '', availability: 92.8, components: [v3Component(7, 'DeepSeek', 'down', 88.6, ['deepseek-v4'], 13), v3Component(8, 'Kimi', 'operational', 99.2, ['kimi-k3'], 13)] },
  ] } }
const incidents = (query) => ({ items: [['DeepSeek', 25, null], ['Sonnet', 3200, 3110], ['Gemini', 8800, 8730]].map(([component_name, from, to], i) => ({ component_id: 7 + i, component_name, started_at: ago(from), ended_at: to === null ? null : ago(to), down_slots: 5 + i * 4, top_error: ['upstream_5xx', 'rate_or_capacity', 'timeout'][i], requests: 312, errors: 88, probes: i })), total: 3, page: Number(query.get('page')) || 1, page_size: 20, since: ago(43_200) })

// ---------- 公开中转资料 ----------
const usageWindow = (period, seed) => ({ period, input_tokens: 9_000_000, cache_creation_tokens: 4_200_000 + seed * 1e6, cache_read_tokens: 38_000_000 + seed * 9e6, cache_hit_rate: 58 + seed * 7 })
const transit = (query, passive) => {
  const range = query.get('range') || '24h'
  const list = plazaGroups.slice(0, 5).map((group, i) => ({ name: group.name, platform: group.platform, rate_multiplier: group.rate_multiplier, is_exclusive: false, cache_usage: { last_24h: usageWindow('24h', i), last_7d: usageWindow('7d', i), total: usageWindow('total', i) },
    models: group.models.filter(entry => entry.pricing).map(entry => ({ standard_model: entry.name, raw_model: entry.name, platform: entry.platform, billing_mode: entry.pricing.billing_mode === 'token' ? 'token' : 'per_request', price_source: i ? 'standard' : 'custom', supported_protocols: ['openai'], source: { disclosure: '' },
      price: { input_usd_per_token: entry.pricing.input_price, output_usd_per_token: entry.pricing.output_price, cache_read_usd_per_token: entry.pricing.cache_read_price, cache_write_usd_per_token: entry.pricing.cache_write_price, per_request_usd: entry.pricing.per_request_price } })) }))
  const base = { schema_version: '1.0', system: 'sub2api', generated_at: ago(1), monitoring_mode: passive ? 'v2' : 'v1', station: { name: 'API.ritel.si', homepage_url: '', system_type: 'sub2api' }, billing: { currency: 'USD', credit_currency: 'USD', recharge_ratio: '1:1', recharge_multiplier: 1, minimum_top_up: 5 }, groups: list,
    monitoring: passive ? [] : monitors.map(item => ({ ...item, latest_latency_ms: item.primary_latency_ms, latest_ping_latency_ms: item.primary_ping_latency_ms, availability_15d: 99, availability_30d: 98.6, avg_latency_7d_ms: 940, models: [] })), cache: { supported: true }, disclosure: { note: '' }, limits: {}, completeness: { warnings: [] }, endpoints: { discovery_url: '', snapshot_url: 'http://127.0.0.1:3100/api/public/transit/snapshot' } }
  if (!passive) return base
  const cover = coverage(range), stats = { request_count: 184_200, success_count: 183_600, error_count: 600, success_rate: .9967, avg_latency_ms: 5200, avg_ttft_ms: 760 }
  const exact = query.get('exact') !== '0'
  return { ...base, passive_monitoring: { enabled: true, mode: 'passive', source: 'usage', window: { start: cover.requested_start, end: cover.requested_end, period: range, bucket_seconds: cover.bucket_seconds, ...stats, ...(exact ? { metrics: metric(3), health: health(95) } : {}) },
    models: [...openai, ...anthropic].map((entry, i) => ({ model: entry.name, platform: entry.platform, group_name: i < 5 ? '主站通用' : 'Claude 专线', ...stats, last_request_at: ago(i), ...(exact ? { metrics: metric(i), health: health(94) } : {}) })),
    groups: list.map((group, i) => ({ name: group.name, platform: group.platform, ...stats, buckets: buckets(i + 1, range).map(bucket => ({ start: bucket.bucket_start, ...stats, success_rate: 1 - bucket.metrics.error_rate, cache_hit_rate: .4 })) })), ...(exact ? { matrix: matrix(new URLSearchParams({ range })) } : {}) } }
}

export default ({ path, role, query, method, body, response }) => {
  if (path === '/api/public/transit/snapshot') { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(transit(query, !response.req.headers.referer?.includes('probe=1')))); return response }
  const v2 = path.match(/^(?:\/admin)?\/channel-monitor-v2\/(\w+)$/)
  if (v2) return method === 'PUT' ? { ...v2Config, ...body } : monitorV2(v2[1], query)
  if (path.endsWith('/channel-monitor-v3/status')) return statusPage()
  if (path.endsWith('/channel-monitor-v3/incidents')) return incidents(query)
  if (path === '/channel-monitors') return { items: monitors }
  const one = path.match(/^\/channel-monitors\/(\d+)\/status$/)
  if (one) return monitorDetail(Number(one[1]))
  if (path === '/admin/channel-monitors' && method === 'GET') return paged(adminMonitors, query)
  if (path === '/channels/available') return channels
  if (path === '/groups/rates') return { 21: .5 }
  if (path === '/model-plaza') return plaza(role)
  if (path === '/model-plaza/performance') return performance()
}
