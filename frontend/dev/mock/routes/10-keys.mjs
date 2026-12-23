import { ago, groups, models } from '../fixtures.mjs'

// 接入：MCP 授权、应用授权。全部是虚构数据。
const grant = (id, client_name, rest = {}) => ({
  id, client_id: `client_${id}`, client_name, scope: 'user', read_only: true, created_at: ago(60 * 24 * 12), expires_at: ago(-60 * 24 * 18),
  last_used_at: ago(42), revoked_at: null, invalidated: false, ...rest,
})
let mcpGrants = [
  grant('g1', 'Claude Code'),
  grant('g2', 'Codex CLI', { read_only: false, scope: 'admin', last_used_at: ago(60 * 26) }),
  grant('g3', '旧笔记本', { last_used_at: null, expires_at: ago(60 * 24 * 2), created_at: ago(60 * 24 * 32) }),
]
let appGrants = [
  { id: 9, user_id: 37, client_id: 'notes', name: '云笔记', icon: 'builtin:document:#2563eb', scope: 'profile models:read inference:invoke', key_name: '云笔记', key_last4: 'a91f', last_used_at: ago(18), app_actual_cost: '3.2814' },
  { id: 12, user_id: 37, client_id: 'board', name: '数据看板', icon: '', scope: 'profile usage:read balance:read', key_name: '', key_last4: '', last_used_at: '', app_actual_cost: '0' },
]
const app = (client_id, name, rest = {}) => ({
  client_id, name, icon: '', description: '', launch_url: 'https://app.example.test/start', default_model: 'gpt-6.2-sol', group_id: groups[0].id, quota: 20,
  display_mode: 'window', consent_mode: 'confirm', status: 'active', allowed_scopes: ['profile', 'models:read', 'inference:invoke'], required_scopes: ['profile'],
  auto_create_key: true, allowed_models: ['gpt-6.2-sol'], redirect_uris: ['https://app.example.test/callback'], allowed_parent_origins: [], ...rest,
})
const apps = [
  { app: app('notes', '云笔记', { icon: 'builtin:document:#2563eb', description: '写作和整理' }), grants: 128, requests: 9421, app_actual_cost: '86.4120' },
  { app: app('board', '数据看板', { status: 'disabled', allowed_scopes: ['profile', 'usage:read'] }), grants: 3, requests: 0, app_actual_cost: '0' },
]

// 使用密钥弹窗读取的模型目录，和网关一样不套外层。
const manifest = { models: ['gpt-6.3-astra', 'gpt-6.1-sol', 'claude-sonnet-5-5', 'gemini-4-argon', 'deepseek-v4.1-flash', ...models].map(slug => ({
  slug, context_window: 272000, max_context_window: 872000, max_output_tokens: 128000, default_reasoning_level: 'medium', input_modalities: ['text', 'image'],
  supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh', 'max', ...(slug === 'gpt-6.3-astra' ? ['ultra', 'persistent'] : [])].map(effort => ({ effort })),
  ...(slug === 'gpt-6.3-astra' ? { model_messages: { persistent_turn_budget: { budget_seconds: 86400, instructions: 'Check the clock.', deadline_template: 'Until {{ deadline }}.' } } } : {}),
})) }

export default ({ path, method, query, role, response }) => {
  if (path === '/v1/models') return void response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(manifest))
  if (path === '/user/mcp/config') return { resource: 'https://api.example.test/mcp' }
  if (path === '/user/mcp/grants' && method === 'GET') return mcpGrants
  if (path.startsWith('/user/mcp/grants/') && method === 'DELETE') { mcpGrants = mcpGrants.map(item => path.endsWith(`/${item.id}`) ? { ...item, revoked_at: ago(0) } : item); return {} }
  if (path === '/user/mcp/authorize' && method === 'GET') return { client_id: query.get('client_id'), client_name: 'Codex CLI', redirect_uri: query.get('redirect_uri'), resource: query.get('resource'), scope: 'mcp' }
  if (path === '/user/mcp/authorize') return { __status: 409, message: '模拟环境不跳转' }
  if (path === '/user/app-grants' || /^\/admin\/oauth-apps\/[^/]+\/grants$/.test(path)) return appGrants
  if (/\/(app-grants|grants)\/\d+$/.test(path) && method === 'DELETE') { appGrants = appGrants.filter(item => !path.endsWith(`/${item.id}`)); return {} }
  if (path === '/admin/oauth-apps' && method === 'GET') return role === 'admin' ? apps : { __status: 403 }
  if (path === '/admin/oauth-apps') return { client_secret: 'demo-secret-shown-once' }
  if (path === '/app-oauth/preview') return {
    name: '云笔记', icon: 'builtin:document:#2563eb', description: '写作和整理', scope: 'profile email models:read inference:invoke', quota: 20,
    default_model: 'gpt-6.2-sol', group_id: groups[0].id, request_id: 'preview-1', billing_mode: 'wallet', needs_confirmation: true,
  }
  if (path === '/app-oauth/decision') return { __status: 409, message: '模拟环境不跳转' }
}
