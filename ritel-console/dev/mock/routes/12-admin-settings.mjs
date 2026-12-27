// Isolated in-memory fixtures. Never persist credentials or contact external services.
import { ago, day, paged } from '../fixtures.mjs'
import { settings } from './00-shared.mjs'

const system = {
  ...settings, site_subtitle: '模型服务与用量管理', frontend_url: 'https://console.example.test',
  email_provider: 'smtp', smtp_host: 'smtp.example.test', smtp_port: 587, smtp_use_tls: true,
  smtp_username: 'mail@example.test', smtp_password_configured: true, smtp_from_name: settings.site_name,
  smtp_from_email: 'mail@example.test', email_verify_enabled: true, passkey_configured: true,
  passkey_rp_id: 'example.test', passkey_rp_origins: ['https://console.example.test'], totp_encryption_key_configured: true,
  github_oauth_client_id: 'demo-github', google_oauth_client_id: 'demo-google',
  github_oauth_client_secret_configured: true, google_oauth_client_secret_configured: true,
  paofu_ops_enabled: true, smart_ops_hidden_menu_items: [], request_capture_enabled: true, plugin_management_enabled: true, support_ticket_enabled: true,
  channel_monitor_mode: 'v3', model_plaza_mode: 'v2', api_key_multi_group_enabled: true,
  default_concurrency: 8, default_balance: 5, quick_key_default_groups: { openai: 10 },
  payment_enabled_types: ['stripe', 'alipay'], payment_min_amount: 5, payment_max_amount: 500,
  payment_daily_limit: 1500, payment_order_timeout_minutes: 30, payment_max_pending_orders: 3,
  catfk_shop_url: 'https://shop.example.test', openai_fast_policy_settings: { rules: [] },
  login_agreement_documents: [{ id: 'terms', title: '服务条款', content: '请妥善保管密钥，遵守服务使用规则。' }],
}
const config = new Map(Object.entries({
  '/admin/settings': system,
  '/admin/settings/overload-cooldown': { enabled: true, cooldown_minutes: 5 },
  '/admin/settings/rate-limit-429-cooldown': { enabled: true, cooldown_seconds: 60 },
  '/admin/settings/panel-rate-limit': { enabled: true, user_rpm: 180, heavy_rpm: 30, exempt_admin: true, public_ip_rpm: 90 },
  '/admin/settings/request-failover': { enabled: false, first_output_seconds: 30, high_effort_first_output_seconds: 120, max_timeout_switches: 2 },
  '/admin/settings/stream-timeout': { enabled: true, action: 'temp_unsched', temp_unsched_minutes: 5, threshold_count: 3, threshold_window_minutes: 10 },
  '/admin/settings/openai-response-header-timeout': { enabled: false, seconds: 120, image_group_ids: [], image_seconds: 300 },
  '/admin/settings/account-performance': { window_minutes: 60 },
  '/admin/settings/rectifier': { enabled: true, thinking_signature_enabled: true, thinking_budget_enabled: true, apikey_signature_enabled: false, apikey_signature_patterns: [] },
  '/admin/settings/beta-policy': { rules: [] },
  '/admin/settings/web-search-emulation': { enabled: false, providers: [] },
  '/admin/accounts/upstream-billing-probe/settings': { enabled: true, interval_minutes: 30 },
  '/admin/accounts/ollama-cloud-usage/settings': { enabled: false, interval_minutes: 15, debounce_minutes: 3 },
  '/admin/accounts/opencode-go-usage/settings': { enabled: false, interval_minutes: 15, debounce_minutes: 3 },
  '/admin/backups/s3-config': { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'ritel-archive', prefix: 'backups/', access_key_id: 'demo-storage', force_path_style: false },
  '/admin/backups/image-storage': { enabled: true, reuse_backup_s3: true, bucket: '', prefix: 'images/', public_base_url: '', presign_expiry_hours: 24, max_download_bytes: 33554432, endpoint: '', region: 'auto', access_key_id: '', force_path_style: false },
  '/admin/backups/schedule': { enabled: true, cron_expr: '0 2 * * *', retain_days: 14, retain_count: 10, monthly_archive: { enabled: true, days: [1], include_month_end: false, retain_count: 6 } },
  '/admin/serverless': { enabled: false, pods: [], regions: [], affinity_scope: 'api_key', fallback_to_primary: false },
}))
let imageSecret = false
const templates = new Map()
const subjects = {
  'auth.verify_code': ['邮箱验证码', 'Verification code'], 'auth.password_reset': ['重置密码', 'Reset your password'],
  'subscription.purchase_success': ['订阅已生效', 'Subscription activated'], 'balance.low': ['余额不足', 'Low balance'],
  'balance.auto_credit_success': ['余额已到账', 'Balance credited'],
}
const placeholders = ['SiteName', 'Email', 'Code']
const providers = [{ id: 1, name: 'Stripe', provider_key: 'stripe', supported_types: ['stripe'], enabled: true, payment_mode: 'direct', config: {}, refund_enabled: true, allow_user_refund: false, limits: '{}', sort_order: 1 }]
const permissions = [ ['accounts.read', '查看账号', 'account'], ['groups.read', '查看分组', 'group'], ['dashboard.read', '查看总览', 'global'] ].map(([id, label, scope]) => ({ id, label, scope, category: '管理' }))
const keys = [{ id: 'ops', name: '用量日报', key_prefix: 'demo_ops', description: '只读', enabled: true, created_at: ago(14400), last_used_at: ago(45), last_used_ip: '192.0.2.8', policy: { rules: [], global_permissions: ['dashboard.read'] }, allowed_ips: [] }]
let legacy = false
const archive = (id, minutes, days) => ({ id, status: 'completed', backup_type: 'full', triggered_by: minutes ? 'scheduled' : 'manual', file_name: `${id}.sql`, size_bytes: 18743296, started_at: ago(minutes), finished_at: ago(minutes), expires_at: days ? ago(minutes - days * 1440) : undefined })
const backups = [archive('daily-01', 420, 14), { ...archive('monthly-01', 4700), monthly_archive: { dates: [day(3)], retain_count: 6 } }]
const people = ['lin', 'shu', 'mina'].map((username, index) => ({ username, id: index + 37, email: `${username}@example.test` }))
const affiliates = [{ ...people[0], user_id: 37, aff_count: 14, aff_code: 'LIN88', aff_code_custom: true, aff_rebate_rate_percent: 10 }]
const missing = { __status: 404, message: '记录不存在' }
function patch(target, body) {
  for (const [key, value] of Object.entries(body)) {
    if (key === 'secret_access_key') continue
    if (/(_secret|_secret_key|_secret_id|_password|_api_key|qq_connect_app_key)$/.test(key)) {
      if (value) target[`${key}_configured`] = true
    } else if (key === 'providers') {
      target.providers = value.map(({ api_key, ...provider }) => ({ ...provider, api_key: '', api_key_configured: !!api_key || provider.api_key_configured }))
    } else target[key] = value
  }
}
export default ({ path, method, body = {}, query, response }) => {
  if (config.has(path)) {
    const current = config.get(path)
    if (method === 'PUT') {
      patch(current, body)
      if (path.endsWith('/image-storage') && body.secret_access_key) imageSecret = true
    }
    if (method === 'GET' && path.endsWith('/image-storage')) return { config: current, secret_configured: imageSecret }
    if (method === 'GET' && path === '/admin/serverless') return { config: current, stats: {}, pods: [{ id: 'lon-1', endpoint: 'https://lon.example.test', region: 'GB', ready: true, version: 'v2', at: Math.floor(Date.now() / 1000) }] }
    return current
  }
  if (/^\/admin\/serverless\/pods\/[^/]+\/probe$/.test(path)) return { ready: true }
  if (path === '/admin/settings/test-smtp' || path === '/admin/settings/send-test-email' || /^\/admin\/backups\/(s3-config|image-storage)\/test$/.test(path)) return { ok: true, message: '模拟测试成功' }
  if (path === '/admin/settings/web-search-emulation/test') return { provider: body.type || 'brave', query: body.query, results: [{ title: 'API 文档', url: 'https://docs.example.test/', snippet: '示例搜索结果' }] }
  if (path === '/admin/settings/web-search-emulation/reset-usage') {
    const provider = config.get('/admin/settings/web-search-emulation').providers.find(item => item.type === body.provider_type)
    if (provider) provider.quota_used = 0
    return {}
  }
  if (path === '/admin/settings/email-templates') return { events: Object.keys(subjects), locales: ['zh', 'en'], placeholders }
  if (path === '/admin/settings/email-template-preview') {
    const render = text => text.replaceAll('{{SiteName}}', system.site_name).replaceAll('{{Email}}', 'demo@example.test').replaceAll('{{Code}}', '271803')
    return { subject: render(body.subject), html: render(body.html) }
  }
  const template = path.match(/^\/admin\/settings\/email-templates\/([^/]+)\/([^/]+)(\/restore-official)?$/)
  if (template) {
    const [, event, locale, restore] = template, key = `${event}/${locale}`
    if (restore) templates.delete(key)
    if (method === 'PUT') templates.set(key, { subject: body.subject, html: body.html, is_custom: true })
    const subject = subjects[event]?.[locale === 'zh' ? 0 : 1] || event
    return { event, locale, placeholders, subject, html: `<h2>{{SiteName}}</h2><p>{{Email}}</p><p>${subject}${event === 'auth.verify_code' ? ' {{Code}}' : ''}</p>`, ...templates.get(key) }
  }
  if (path === '/admin/settings/admin-api-key') {
    if (method === 'DELETE') legacy = false
    return { exists: legacy, masked_key: legacy ? 'demo_••••' : '' }
  }
  if (path === '/admin/settings/admin-api-key/regenerate') { legacy = true; return { key: 'demo_legacy' } }
  const keyPath = path.match(/^\/admin\/settings\/admin-api-keys(?:\/([^/]+)(\/rotate|\/record)?)?$/)
  if (keyPath) {
    if (method === 'GET') return { items: keys, permissions }
    const id = keyPath[1] || String(Date.now())
    if (!keyPath[1]) keys.unshift({ ...body, id, created_at: ago(0), key_prefix: `demo_${id}` })
    const item = keys.find(row => row.id === id)
    if (!item) return missing
    if (method === 'PUT') return Object.assign(item, body)
    if (method === 'DELETE') {
      if (keyPath[2]) keys.splice(keys.indexOf(item), 1)
      else item.revoked_at = ago(0)
      return {}
    }
    item.key_prefix = `demo_${Date.now()}`
    return { key: `${item.key_prefix}_sample`, item }
  }
  if (path === '/admin/payment/providers') {
    if (method === 'GET') return providers.toSorted((a, b) => a.sort_order - b.sort_order)
    const item = { ...body, config: {}, id: Date.now() }
    providers.push(item)
    return item
  }
  const provider = path.match(/^\/admin\/payment\/providers\/(\d+)$/)
  if (provider) {
    const item = providers.find(row => row.id === Number(provider[1]))
    if (!item) return missing
    if (method === 'DELETE') { providers.splice(providers.indexOf(item), 1); return {} }
    return Object.assign(item, body, { config: {} })
  }
  if (path === '/admin/backups') {
    if (method === 'GET') return { items: backups }
    const item = archive(`manual-${Date.now()}`, 0, body.expire_days)
    backups.unshift(item)
    return { ...item, status: 'running' }
  }
  const backup = path.match(/^\/admin\/backups\/([^/]+)(\/download-url|\/download|\/restore)?$/)
  if (backup) {
    const item = backups.find(row => row.id === backup[1])
    if (!item) return missing
    if (method === 'DELETE') { backups.splice(backups.indexOf(item), 1); return {} }
    if (backup[2] === '/download-url') return { url: `/api/v1/admin/backups/${item.id}/download` }
    if (backup[2] === '/download') { response.writeHead(200, { 'content-disposition': `attachment; filename="${item.file_name}"` }).end('-- Simulated backup\n'); return }
    if (backup[2] === '/restore') { item.restore_status = 'completed'; item.restored_at = ago(0); return { ...item, restore_status: 'running' } }
    return item
  }
  if (path === '/admin/affiliates/users') return paged(affiliates, query, ['username', 'email', 'aff_code'])
  if (path === '/admin/affiliates/users/lookup') return paged(people, query, ['username', 'email']).items
  if (path === '/admin/affiliates/users/batch-rate') {
    const selected = affiliates.filter(row => body.user_ids.includes(row.user_id))
    selected.forEach(row => { row.aff_rebate_rate_percent = body.clear ? null : body.aff_rebate_rate_percent })
    return { affected: selected.length }
  }
  const user = path.match(/^\/admin\/affiliates\/users\/(\d+)$/)
  if (user) {
    const user_id = Number(user[1]), item = affiliates.find(row => row.user_id === user_id)
    if (method === 'DELETE') { if (item) affiliates.splice(affiliates.indexOf(item), 1) }
    else {
      const value = { ...people.find(row => row.id === user_id), user_id, aff_count: 0, ...item, ...body }
      if (body.clear_rebate_rate) value.aff_rebate_rate_percent = null
      if (item) Object.assign(item, value)
      else affiliates.push(value)
    }
    return { user_id }
  }
}
