import { withinUsageRange, ago, day, groups, keys, models, noise, paged, person, trend, usage } from '../fixtures.mjs'

export const settings = {
  registration_enabled: true, registration_email_suffix_whitelist: [], email_verify_enabled: false, registration_agreement_enabled: false, password_reset_enabled: true, promo_code_enabled: true, invitation_code_enabled: false,
  backend_mode_enabled: false, payment_enabled: true, subscription_enabled: true, model_plaza_enabled: true, model_plaza_require_auth: false, public_transit_page_enabled: true, mcp_enabled: true, plugin_management_enabled: true, risk_control_enabled: true, agent_reseller_enabled: true, pelican_showcase_enabled: true, available_channels_enabled: true, channel_monitor_enabled: true,
  affiliate_enabled: true, affiliate_signup_bonus: 5, affiliate_first_recharge_bonus: 5, support_tickets_enabled: true, teams_enabled: true, lottery_enabled: true, catfk_enabled: true, allow_user_view_error_requests: true,
  account_quota_notify_enabled: false, api_base_url: 'https://api.ritel.si/v1', site_name: 'API.ritel.si', site_subtitle: '', doc_url: 'https://docs.example.test/', contact_info: 'support@example.test', custom_menu_items: [], custom_endpoints: [], compact_home_enabled: false,
  github_oauth_enabled: true, google_oauth_enabled: true, table_default_page_size: 20, table_page_size_options: [10, 20, 50, 100], login_agreement_documents: [], version: '2.32.6-ritel',
}
const range = (query) => { const start = query.get('start_date'), end = query.get('end_date') || day(); return start ? Math.min(366, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1) : 30 }
const modelRows = () => models.map((model, index) => { const requests = Math.round(9000 / (index + 1)), total = requests * 16_000; return { model, requests, input_tokens: total * .3, output_tokens: total * .1, cache_creation_tokens: total * .05, cache_read_tokens: total * .55, total_tokens: total, cost: 380 / (index + 1), actual_cost: 320 / (index + 1), account_cost: 210 / (index + 1) } })

export default ({ path, method, query, role }) => {
  if (path === '/setup/status') return { needs_setup: false, step: 'completed' }
  if (path === '/settings/public') return settings
  if (path === '/auth/me' || path === '/user/profile') return role === 'public' ? { __status: 401, message: 'unauthorized' } : person(role)
  if (path === '/auth/logout') return {}
  if (path === '/admin/compliance') return { required: false }
  if (path === '/groups/available' || path === '/admin/groups/all') return groups
  if (path === '/groups/rates') return {}
  if (path === '/keys' && method === 'GET') return paged(keys, query)
  if (path === '/keys' && method === 'POST') return { ...keys[0], id: 899, name: '新密钥' }
  if (path === '/keys/concurrency') return { queue_policy: { max_waiting: 4, timeout_seconds: 30 }, items: keys.map(key => ({ id: key.id, current_concurrency: key.current_concurrency, current_waiting: 0 })) }
  const key = path.match(/^\/keys\/(\d+)$/)
  if (key) return keys.find(item => item.id === Number(key[1])) ?? { __status: 404 }
  if (path === '/announcements') return ['夜间维护改到周四', '新模型 gpt-6.2-sol 已上线'].map((title, index) => ({ id: index + 1, title, content: '计划在 02:00 到 02:30 之间短暂重启，进行中的请求会自动重试。', read_at: index ? ago(500) : null, created_at: ago(300 + index * 2000), notify_mode: 'silent', show_in_header: index === 0 }))
  if (path === '/lottery/pools') return []
  if (path === '/lottery/pending' || path === '/lottery/summary') return { available: 0, pools: [] }
  if (path === '/subscriptions/active') return []
  if (path === '/usage' || path === '/admin/usage') {
    const rows = usage.filter(row => !query.get('api_key_id') || row.api_key_id === Number(query.get('api_key_id'))).filter(row => !query.get('model') || row.model === query.get('model'))
    return paged(path === '/usage' ? withinUsageRange(rows, query) : rows, query)
  }
  if (path === '/usage/errors') return { items: [], total: 0, page: 1, page_size: 5, pages: 0 }
  if (path.endsWith('/dashboard/trend') || path === '/usage/trend') return { trend: trend(range(query)), start_date: query.get('start_date'), end_date: query.get('end_date'), granularity: 'day' }
  if (path.endsWith('/dashboard/today-stats') || path === '/usage/dashboard/today') { const today = trend(1)[0]; return { today_requests: today.requests, today_tokens: today.total_tokens, today_actual_cost: today.actual_cost, yesterday_site_rank: { day: day(1), rank: 12 } } }
  if (path.endsWith('/dashboard/models') || path === '/usage/models') return { models: modelRows(), start_date: query.get('start_date'), end_date: query.get('end_date') }
  if (path === '/usage/dashboard/api-keys-usage' || path === '/admin/dashboard/api-keys-usage') return { stats: Object.fromEntries(keys.map((item, index) => [item.id, { api_key_id: item.id, today_actual_cost: 1.5 * noise(index + 1), total_actual_cost: item.quota_used }])) }
  if (path === '/usage/stats' || path === '/usage/dashboard/stats') {
    const month = trend(range(query)), sum = (field) => month.reduce((total, row) => total + row[field], 0)
    return { total_api_keys: 6, active_api_keys: 4, total_requests: sum('requests'), total_input_tokens: sum('input_tokens'), total_output_tokens: sum('output_tokens'), total_cache_creation_tokens: sum('cache_creation_tokens'), total_cache_read_tokens: sum('cache_read_tokens'), total_cache_tokens: sum('cache_read_tokens') + sum('cache_creation_tokens'), total_tokens: sum('total_tokens'), total_cost: sum('cost'), total_actual_cost: sum('actual_cost'), average_duration_ms: 2380, today_requests: 4816, today_tokens: 82_460_000, today_cost: 31.2, today_actual_cost: 27.67, rpm: 12, tpm: 204_000 }
  }
}
