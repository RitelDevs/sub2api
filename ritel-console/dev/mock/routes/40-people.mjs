// 用户、订阅、订单、兑换码、抽奖、公告、邀请返利和 QQ 机器人。
import { ago, day, groups, keys, noise, paged, trend, users } from '../fixtures.mjs'

const cents = value => Math.round(value * 100) / 100
const subscriptionGroups = [
  { ...groups[0], id: 21, name: 'Codex 月卡', subscription_type: 'subscription', daily_limit_usd: 20, weekly_limit_usd: 90, monthly_limit_usd: 300 },
  { ...groups[1], id: 22, name: 'Claude 团队卡', subscription_type: 'subscription', daily_limit_usd: null, weekly_limit_usd: 200, monthly_limit_usd: 700 },
]
const allGroups = [...groups, ...subscriptionGroups]

const subscriptions = users.slice(0, 11).map((user, index) => {
  const group = subscriptionGroups[index % 2]
  const status = index === 5 ? 'revoked' : index === 8 ? 'expired' : 'active'
  return {
    id: 3001 + index, user_id: user.id, user, group_id: group.id, group, status, starts_at: ago(60 * 24 * 20),
    daily_usage_usd: cents(noise(index + 2) * 20), weekly_usage_usd: cents(noise(index + 5) * 88), monthly_usage_usd: cents(noise(index + 8) * 290),
    daily_window_start: ago(300), weekly_window_start: ago(3000), monthly_window_start: ago(15_000), created_at: ago(60 * 24 * 20), updated_at: ago(90),
    revoked_at: status === 'revoked' ? ago(2000) : null, expires_at: index === 3 ? null : ago(-60 * 24 * (status === 'expired' ? -3 : 2 + index * 3)),
  }
})
const people = users.map((user, index) => ({
  ...user, role: index === 3 ? 'observer' : 'user', notes: ['', '合作方，按月结算', '', '', '测试账号', ''][index % 6], last_used_at: index === 9 ? null : ago(index * 170 + 6),
  rpm_limit: index % 4 ? 0 : 120, current_rpm: index < 4 ? 12 - index * 3 : 0, current_concurrency: index < 3 ? 3 - index : 0, concurrency_available: true,
  frozen_balance: index === 1 ? 4.2 : 0, allowed_groups: index % 3 ? null : [groups[0].id, groups[1].id], group_rates: {}, observer_group_ids: index === 3 ? [groups[0].id] : null,
  subscriptions: subscriptions.filter(item => item.user_id === user.id && item.status === 'active'), email_bound: true, auth_bindings: {}, auto_credit_outstanding: index === 2 ? '12.50' : undefined,
}))

const statuses = ['COMPLETED', 'COMPLETED', 'PENDING', 'COMPLETED', 'REFUND_REQUESTED', 'COMPLETED', 'FAILED', 'EXPIRED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED', 'REFUND_PENDING']
const orders = Array.from({ length: 46 }, (_, index) => {
  const status = statuses[index % statuses.length], user = users[index % users.length], amount = [50, 100, 200, 30, 500][index % 5]
  const paid = !['PENDING', 'EXPIRED', 'CANCELLED'].includes(status)
  return {
    id: 7046 - index, user_id: user.id, user_email: user.email, user_name: user.username, amount, bonus_amount: index % 5 === 4 ? 25 : 0, pay_amount: cents(amount * (index % 3 ? 7.1 : 1.02)), currency: index % 3 ? 'CNY' : 'USD', fee_rate: index % 3 ? 0 : 2,
    payment_type: index % 3 ? ['alipay', 'wxpay'][index % 2] : 'stripe', out_trade_no: `sub2_2026122200${7046 - index}`, status, order_type: index % 4 === 3 ? 'subscription' : 'balance',
    created_at: ago(index * 260 + 12), expires_at: ago(index * 260 - 18), paid_at: paid ? ago(index * 260 + 9) : undefined, completed_at: status === 'COMPLETED' ? ago(index * 260 + 8) : undefined,
    refund_amount: status.includes('REFUND') ? (status === 'PARTIALLY_REFUNDED' ? 10 : amount) : 0, refund_requested_at: status === 'REFUND_REQUESTED' ? ago(40) : undefined, refund_requested_by: status === 'REFUND_REQUESTED' ? user.id : undefined, refund_request_reason: status === 'REFUND_REQUESTED' ? '充错账号了' : undefined,
  }
})
const plans = [
  { name: 'Codex 月卡', price: 19.9, original_price: 29.9, features: '每天 $20 额度\n支持 gpt-6 全系列' },
  { name: 'Codex 季卡', price: 54, original_price: 0, validity_days: 3, validity_unit: 'months', features: '每天 $20 额度' },
  { name: 'Claude 团队卡', price: 499, original_price: 599, currency: 'CNY', group_id: 22, features: '每周 $200 额度\n五个席位' },
  { name: '旧版体验卡', price: 5, for_sale: false, group_id: 404, validity_days: 7, features: '' },
].map((plan, index) => ({ id: index + 1, group_id: 21, description: '按月续订', validity_days: 1, validity_unit: 'months', for_sale: true, sort_order: index, currency: '', ...plan }))

const redeemCodes = Array.from({ length: 26 }, (_, index) => {
  const type = ['balance', 'subscription', 'concurrency', 'invitation', 'balance'][index % 5], used = index % 4 === 1, user = users[index % users.length]
  return {
    id: 900 - index, code: `DEMO-${(4096 + index * 377).toString(16).toUpperCase()}-${(9000 + index * 91).toString(16).toUpperCase()}`, type, value: type === 'balance' ? [10, 50, 100][index % 3] : type === 'concurrency' ? 5 : 0, status: used ? 'used' : index % 9 === 6 ? 'expired' : index % 11 === 8 ? 'disabled' : 'unused',
    used_by: used ? user.id : null, used_at: used ? ago(index * 90) : null, user: used ? user : undefined, group_id: type === 'subscription' ? 21 : null, group: type === 'subscription' ? subscriptionGroups[0] : undefined, validity_days: type === 'subscription' ? 30 : 0,
    expires_at: index % 3 ? null : ago(-60 * 24 * 30), notes: index % 6 ? '' : '十二月活动', created_at: ago(index * 600 + 90),
  }
})
const promoCodes = ['WINTER2026', 'HELLO5', 'PARTNER-LIN', 'OLDFRIEND', 'TEST01'].map((code, index) => ({ id: 60 - index, code, bonus_amount: [10, 5, 20, 8, 1][index], max_uses: [200, 0, 50, 100, 1][index], used_count: [83, 412, 12, 100, 0][index], status: index === 4 ? 'disabled' : 'active', expires_at: index === 0 ? ago(-60 * 24 * 9) : index === 3 ? ago(5000) : null, notes: index === 2 ? '给合作方' : '', created_at: ago(index * 9000 + 500), updated_at: ago(400) }))

const prize = (id, pool_id, name, kind, weight, extra = {}) => ({ id, pool_id, name, kind, weight, stock: -1, enabled: true, available: true, sort_order: id, amount: 0, plan_id: 0, plan_name: '', group_id: 0, validity_days: 0, probability: weight / 100, updated_at: ago(500), ...extra })
const pool = extra => ({ threshold: 50, grant_enabled: true, draw_enabled: true, rule_locked: false, sort_order: 0, available: 0, debt: 0, progress: 0, ...extra })
const pools = [
  pool({ id: 1, name: '冬日充值抽奖', mode: 'single', prizes: [prize(1, 1, '$1 余额', 'balance', 60, { amount: 1 }), prize(2, 1, '$10 余额', 'balance', 30, { amount: 10 }), prize(3, 1, 'Codex 月卡', 'subscription', 8, { plan_id: 1, plan_name: 'Codex 月卡', group_id: 21, validity_days: 30, stock: 12 }), prize(4, 1, '机械键盘', 'text', 2, { stock: 1, text: '联系客服领取' })] }),
  pool({ id: 2, name: '邀请好友', mode: 'invite_recharge', threshold: 20, sort_order: 1, draw_enabled: false, invite_config: { reward_to: 'both', tickets: 1, daily_limit: 10, ip_daily_limit: 2, blocked_ips: [], blocked_countries: [], deny_unknown_country: false }, prizes: [prize(5, 2, '$5 余额', 'balance', 100, { amount: 5 })] }),
]
const draws = Array.from({ length: 34 }, (_, index) => ({ id: 500 - index, pool_id: 1, user_id: users[index % 12].id, prize: { ...pools[0].prizes[index % 7 === 0 ? 1 : 0], pool_name: pools[0].name }, created_at: ago(index * 77 + 5) }))
const ledger = Array.from({ length: 24 }, (_, index) => ({ id: 800 - index, pool_id: 1, user_id: users[index % 12].id, action: ['recharge', 'draw', 'refund', 'invite'][index % 4], source_type: ['payment', 'draw', 'payment', 'invite_signup'][index % 4], source_id: String(7000 - index), amount: index % 4 ? 0 : 100, ticket_delta: [2, -1, -1, 1][index % 4], created_at: ago(index * 90 + 5) }))
const invitations = Array.from({ length: 8 }, (_, index) => ({ id: 300 - index, pool_id: 2, inviter_id: users[index % 3].id, invitee_id: index % 4 === 3 ? null : users[index + 3].id, ip_address: '192.0.2.' + (10 + index), country: ['SI', 'SG', 'US'][index % 3], amount: index * 10, qualified: index % 2 === 0, inviter_awarded: index % 2 === 0, invitee_awarded: index % 2 === 0, created_at: ago(index * 400) }))

const announcements = [
  { title: '夜间维护改到周四', status: 'active', notify_mode: 'popup', show_in_header: true, content: '计划在 02:00 到 02:30 之间短暂重启，进行中的请求会自动重试。' },
  { title: '新模型 gpt-6.2-sol 已上线', status: 'active', notify_mode: 'silent', content: '主站通用分组可用。' },
  { title: '订阅用户续费提醒', status: 'draft', notify_mode: 'popup', content: '月卡将在三天后到期。', targeting: { any_of: [{ all_of: [{ type: 'subscription', operator: 'in', group_ids: [21] }] }] } },
  { title: '国庆期间客服安排', status: 'archived', notify_mode: 'silent', content: '值班时间 10:00 到 18:00。', ends_at: ago(90_000) },
].map((item, index) => ({ id: 40 - index, targeting: {}, starts_at: ago(3000 + index * 4000), created_at: ago(3100 + index * 4000), updated_at: ago(3000 + index * 4000), ...item }))

const affiliateRow = index => { const inviter = users[index % 3], invitee = users[3 + index % 9]; return { inviter_id: inviter.id, inviter_email: inviter.email, inviter_username: inviter.username, invitee_id: invitee.id, invitee_email: invitee.email, invitee_username: invitee.username } }
const invites = Array.from({ length: 23 }, (_, index) => ({ ...affiliateRow(index), aff_code: ['LIN88', 'ZHOU66', 'CHEN01'][index % 3], total_rebate: cents(noise(index) * 60), created_at: ago(index * 1300 + 20) }))
const rebates = Array.from({ length: 27 }, (_, index) => ({ ...affiliateRow(index), order_id: 7000 - index, out_trade_no: `sub2_20261222${7000 - index}`, order_amount: 100, pay_amount: 710, rebate_amount: cents(2 + noise(index) * 9), payment_type: 'alipay', order_status: 'COMPLETED', created_at: ago(index * 900 + 20) }))
const transfers = Array.from({ length: 14 }, (_, index) => ({ ledger_id: 640 - index, action: index % 3 === 2 ? 'withdraw' : 'transfer', user_id: users[index % 5].id, user_email: users[index % 5].email, username: users[index % 5].username, amount: cents(5 + noise(index) * 40), balance_after: 120.5, available_quota_after: 3.2, frozen_quota_after: 0, history_quota_after: 64.1, snapshot_available: index !== 4, created_at: ago(index * 2100 + 20) }))
const agents = users.slice(0, 5).map((user, index) => ({ user_id: user.id, email: user.email, username: user.username, is_agent: index < 3, aff_code: 'AGENT' + (10 + index) }))
const agentLedger = Array.from({ length: 9 }, (_, index) => ({ id: 70 - index, kind: index === 4 ? 'refund' : 'accrual', original_id: index === 4 ? 60 : null, request_id: 'req_demo_' + index, user_id: users[5 + index % 4].id, user_email: users[5 + index % 4].email, group_id: 10, group_name: '主站通用', actual_cost: cents(4 + noise(index) * 20), purchase_multiplier: .7, sell_multiplier: 1, purchase_amount: 6, commission_amount: cents(1 + noise(index) * 5), settlement_status: index > 5 ? 'settled' : 'pending', created_at: ago(index * 700), settled_at: index > 5 ? ago(200) : null, settlement_batch_id: index > 5 ? 3 : null }))

const coupons = [
  { id: 1, name: '满 100 减 10', kind: 'fixed', currency: 'CNY', min_amount: 100, value: 10, max_discount: 0, valid_days: 7, max_issues: 1000, issued_count: 214 },
  { id: 2, name: '充值九折', kind: 'percent', currency: 'CNY', min_amount: 200, value: 10, max_discount: 50, valid_days: 30, max_issues: 0, issued_count: 62 },
  { id: 3, name: '送 $5', kind: 'bonus', currency: 'USD', min_amount: 20, value: 5, max_discount: 0, valid_days: 14, max_issues: 100, issued_count: 100, enabled: false },
].map(item => ({ stackable: false, enabled: true, per_user_limit: 1, ...item }))
const userCoupons = Array.from({ length: 25 }, (_, index) => { const template = coupons[index % 3], status = ['available', 'used', 'expired', 'reserved', 'revoked'][index % 5]; return { id: 420 - index, template_id: template.id, user_id: users[index % 12].id, user_email: users[index % 12].email, snapshot: template, source: ['admin', 'lottery', 'checkin'][index % 3], status, order_id: status === 'used' ? 7000 - index : null, order_status: status === 'used' ? 'COMPLETED' : '', discount_amount: status === 'used' ? 10 : 0, bonus_amount: 0, expires_at: ago(-60 * 24 * 6), used_at: status === 'used' ? ago(index * 80) : null, created_at: ago(index * 300) } })

const qqGroups = ['G-1001', 'G-1002', 'G-1003']
const reward = (type = 'balance', amount = 1) => ({ type, amount, quantity: 1, prize_name: '', claim_instructions: '' })
const checks = [['gateway', true, 'QQ 网关已连接'], ['chat', true, '对话模型可用'], ['image', true, '生图模型可用'], ['email', false, '邮件服务未配置，绑定码不能发到邮箱']].map(([code, ok, message]) => ({ code, ok, message }))
const jobs = Array.from({ length: 23 }, (_, index) => ({ id: 'job-' + (900 - index), group_id: qqGroups[index % 3], member_id: 'M-' + (200 + index % 6), kind: ['chat', 'image', 'autonomous', 'notification'][index % 4], status: ['succeeded', 'succeeded', 'failed', 'running', 'succeeded'][index % 5], error: index % 5 === 2 ? '上游超时' : '', trigger_reason: index % 4 === 2 ? 'topic' : '', decision_reason: '', input_tokens: 420 + index * 11, output_tokens: 90 + index, created_at: ago(index * 14 + 2) }))
const qqConfig = {
  enabled: true, app_id: 'demo-app', app_secret: '', app_secret_set: true, sandbox: false, allowed_groups: qqGroups.slice(0, 2), base_url: 'https://api.example.test/v1', api_key: '', api_key_set: true, ai_connection: 'external', image_ai_connection: 'reuse_chat',
  custom_commands: [{ command: '官网', reply: 'https://example.test', enabled: true }, { command: '教程', reply: '看群文件', enabled: false }], site_knowledge: { enabled: true, content: '', entries: [{ id: 'k1', title: '充值到账时间', category: '账务', content: '支付后一分钟内到账。', url: '', keywords: ['充值', '到账'], enabled: true, updated_at: ago(9000) }] },
  group_admins: [{ app_id: 'demo-app', group_id: qqGroups[0], member_id: 'M-201', nickname: '小林' }], price_notifications: { enabled: true, scheduled: false, mention_all: false, groups: [qqGroups[0]] },
  chat_model: 'gpt-6-astra', chat_protocol: 'responses', image_enabled: true, image_base_url: '', image_api_key: '', image_api_key_set: false, image_model: 'gpt-image-2', image_size: '1024x1024', image_output_format: '', system_prompt: '回答简短，不确定就说不知道。', max_output_tokens: 1200, history_messages: 12, daily_chat_limit: 30, daily_image_limit: 5, total_daily_chat_limit: 2000, total_daily_image_limit: 200, cooldown_seconds: 5,
  checkin_reward: 1, invite_enabled: true, invite_reward: 2, invite_daily_limit: 5, reward_budget_daily: 100, reward_alert_daily: 80, section_versions: {},
  group_policies: [{ group_id: qqGroups[0], label: '用户交流群', disable_chat: false, disable_images: false, disable_activities: false, disable_notifications: false, chat_daily_limit: null, image_daily_limit: 50 }, { group_id: qqGroups[1], label: '内测群', disable_chat: false, disable_images: true, disable_activities: false, disable_notifications: true, chat_daily_limit: 300, image_daily_limit: null }],
}
const checkin = { enabled: true, min_amount: .1, max_amount: 1, min_recharge_total: 0, min_recharge_30d: 0, recharge_window_days: 30, streak_days: 7, streak_chances: 1, streak_reward: reward('chances', 1), growth: { binding_chances: 1, first_usage_chances: 1, checkin_30_chances: 3, tasks: [{ id: 't1', name: '绑定账号', kind: 'binding', target: 1, chances: 0, enabled: true, period: 'once', reward: reward() }], periodic_tasks: [{ id: 'p1', name: '每日十次请求', kind: 'usage_count', target: 10, chances: 0, enabled: true, period: 'daily', reward: reward('chances') }] }, milestones: [{ id: 'm1', name: '连续签到 30 天', kind: 'checkin_streak', days: 30, repeat: true, enabled: true, reward: reward('balance', 5) }], reward_distribution: { lower_half_bps: 7000, next_quarter_bps: 2000, upper_quarter_bps: 1000 } }
const qqLottery = { enabled: true, title: '充值抽奖', recharge_step: 50, chances_per_step: 1, prizes: [{ name: '$1 余额', amount: 1, probability_bps: 8000 }, { name: '$10 余额', amount: 10, probability_bps: 1900 }, { name: '谢谢参与', amount: 0, probability_bps: 100 }], guarantee_enabled: true, guarantee_every: 10, guarantee_prizes: [{ name: '$5 余额', amount: 5, probability_bps: 10_000 }] }
const invite = { enabled: true, invite_reward: 2, invite_daily_limit: 5, min_recharge_total: 0, min_recharge_30d: 0, recharge_window_days: 30 }
const ranking = { enabled: true, rewards_enabled: true, effective_day: day(), token_rewards: [{ rank: 1, reward: reward('balance', 10) }, { rank: 2, reward: reward('balance', 5) }], amount_rewards: [{ rank: 1, reward: reward('balance', 10) }] }
const bundle = { version: 'v1', checkin, lottery: qqLottery, invite, ranking, budget: 100 }
const participant = index => ({ member_id: 'M-' + (200 + index), user_id: users[index % 12].id, email: users[index % 12].email, nickname: users[index % 12].username, bound: true, user_status: 'active', user_deleted: false })
const setupGroups = groups.map(group => ({ id: group.id, name: group.name, platform: group.platform, models: ['gpt-6-astra', 'gpt-6.1-terra'], chat_protocols: ['responses', 'chat_completions'] }))

// 历史试用码仍在库存中，但不能再生成或兑换。
const redeemHistory = [...redeemCodes, {
  id: 874, code: 'DEMO-TRIAL', type: 'trial', value: 0, status: 'unused',
  used_by: null, used_at: null, expires_at: null, group_id: null, validity_days: 0, notes: '', created_at: ago(16_000),
}]

function redeemRows() {
  const now = Date.now()
  return redeemHistory.map(row => ({
    ...row, user: row.user?.deleted_at ? undefined : row.user,
    status: row.status === 'unused' && row.expires_at && Date.parse(row.expires_at) <= now ? 'expired' : row.status,
  }))
}

function canRedeem(row) {
  if (row.status !== 'unused' || row.type === 'trial') return false
  if (row.type !== 'subscription') return true
  if (!subscriptionGroups.some(group => group.id === row.group_id && !group.deleted_at)) return false
  return row.validity_days >= 0 || subscriptions.some(sub => sub.group_id === row.group_id && !sub.deleted_at && !sub.user.deleted_at)
}

function redeemStats() {
  const byType = { balance: 0, concurrency: 0, subscription: 0, invitation: 0, trial: 0 }
  const stats = { total_codes: 0, active_codes: 0, unused_codes: 0, used_codes: 0, expired_codes: 0, disabled_codes: 0, total_value: 0, total_value_distributed: 0, by_type: byType }
  for (const row of redeemRows()) {
    if (!Object.hasOwn(byType, row.type) || orders.some(order => order.recharge_code === row.code)) continue
    stats.total_codes++
    byType[row.type]++
    stats[`${row.status}_codes`]++
    if (canRedeem(row)) stats.active_codes++
    if (row.type === 'balance' && row.value > 0) {
      stats.total_value += row.value
      if (row.status === 'used') stats.total_value_distributed += row.value
    }
  }
  return { ...stats, has_data: stats.total_codes > 0 }
}

function filteredRedeemCodes(query) {
  const type = query.get('type'), status = query.get('status')
  const term = Buffer.from((query.get('search') || '').trim()).subarray(0, 100).toString().toLowerCase()
  const sort = query.get('sort_by')?.trim().toLowerCase()
  const key = ['code', 'type', 'value', 'status', 'used_at', 'expires_at', 'created_at'].includes(sort) ? sort : 'id'
  const direction = query.get('sort_order')?.trim().toLowerCase() === 'asc' ? 1 : -1
  return redeemRows().filter(row => (!type || row.type === type) && (!status || row.status === status) &&
    (!term || row.code.toLowerCase().includes(term) || row.user?.email.toLowerCase().includes(term))
  ).sort((a, b) => {
    const x = a[key], y = b[key]
    // PostgreSQL 升序时空值排在最后，并列时按 ID 同向排序。
    if (x === y) return direction * (a.id - b.id)
    return x == null || (y != null && x > y) ? direction : -direction
  })
}

function exportRedeemCodes(response, rows) {
  const time = date => date?.slice(0, 19).replace('T', ' ')
  const escape = value => /[",\r\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value
  const lines = ['id,code,type,value,status,used_by,used_by_email,used_at,expires_at,created_at']
  for (const row of rows) lines.push([
    row.id, row.code, row.type, row.value.toFixed(2), row.status, row.used_by, row.user?.email,
    time(row.used_at), time(row.expires_at), time(row.created_at),
  ].map(escape).join(','))
  response.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename=redeem_codes.csv', 'cache-control': 'private, no-store' }).end(lines.join('\n') + '\n')
}

export default ({ path, method, query, body, response }) => {
  const get = method === 'GET'
  if (path === '/admin/groups/all') return allGroups
  // 用户
  if (path === '/admin/users' && get) return paged(people.filter(user => !query.get('role') || user.role === query.get('role')), query, ['username', 'email', 'notes'])
  if (path === '/admin/users/live-usage') return { snapshots: {} }
  if (path === '/admin/dashboard/users-usage') return { stats: Object.fromEntries(people.map((user, index) => [user.id, { user_id: user.id, today_actual_cost: cents(noise(index + 4) * 9), total_actual_cost: cents(noise(index + 7) * 900) }])) }
  if (path === '/admin/user-attributes') return [{ id: 1, key: 'company', name: '公司', description: '', type: 'text', options: [], required: false, validation: {}, placeholder: '', display_order: 0, enabled: true, created_at: ago(9000), updated_at: ago(9000) }]
  if (path === '/admin/user-attributes/batch') return { attributes: { 100: { 1: '青木科技' }, 104: { 1: '北岸工作室' } } }
  const user = path.match(/^\/admin\/users\/(\d+)(?:\/(.+))?$/)
  if (user && get) {
    const item = people.find(row => row.id === Number(user[1])) ?? people[0]
    if (!user[2]) return item
    if (user[2] === 'api-keys') return { items: keys.slice(0, 4), total: 4, page: 1, page_size: 20, pages: 1 }
    if (user[2] === 'balance-history') return { items: Array.from({ length: 8 }, (_, index) => ({ id: index + 1, code: 'DEMO-' + index, type: ['balance', 'admin_balance', 'admin_concurrency', 'affiliate_balance'][index % 4], value: [50, -4, 2, 6.4][index % 4], status: 'used', used_by: item.id, used_at: ago(index * 1000), created_at: ago(index * 1000), notes: index === 1 ? '扣回重复到账' : '' })), total: 8, page: 1, page_size: 15, pages: 1, total_recharged: 186.4 }
    if (user[2] === 'platform-quotas') return { platform_quotas: [] }
    if (user[2] === 'attributes') return [{ id: 1, user_id: item.id, attribute_id: 1, value: '青木科技' }]
    if (user[2] === 'usage') return { total_requests: 1204, total_cost: 88.1, total_tokens: 2_400_000 }
  }
  if (path === '/admin/usage/search-users') return users.filter(item => (item.email + item.username).includes(query.get('q') ?? '')).slice(0, 8).map(({ id, email, username }) => ({ id, email, username, deleted: false }))
  // 订阅
  if (path === '/admin/subscriptions' && get) return paged(subscriptions.filter(item => (!query.get('user_id') || item.user_id === Number(query.get('user_id'))) && (!query.get('group_id') || item.group_id === Number(query.get('group_id')))), query)
  // 订单
  if (path === '/admin/payment/config') return { enabled: true, min_amount: 1, max_amount: 5000, daily_limit: 0, order_timeout_minutes: 30, max_pending_orders: 3, enabled_payment_types: ['alipay', 'wxpay', 'stripe'], balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 7.1, recharge_fee_rate: 0, load_balance_strategy: 'round_robin', product_name_prefix: '', product_name_suffix: '', help_image_url: '', help_text: '' }
  if (path === '/admin/payment/dashboard') {
    const days = Number(query.get('days')) || 30, series = trend(days).map(row => ({ date: row.date, amount: { CNY: cents(row.actual_cost * 21), USD: cents(row.actual_cost * 2.1) }, count: Math.round(row.actual_cost / 2) }))
    const sum = currency => cents(series.reduce((total, row) => total + row.amount[currency], 0)), count = series.reduce((total, row) => total + row.count, 0)
    return { today_amount: series.at(-1).amount, total_amount: { CNY: sum('CNY'), USD: sum('USD') }, today_count: series.at(-1).count, total_count: count, avg_amount: { CNY: 208.4, USD: 31.2 }, daily_series: series, payment_methods: [{ type: 'alipay', amount: { CNY: cents(sum('CNY') * .62) }, count: Math.round(count * .5) }, { type: 'wxpay', amount: { CNY: cents(sum('CNY') * .38) }, count: Math.round(count * .3) }, { type: 'stripe', amount: { USD: sum('USD') }, count: Math.round(count * .2) }], top_users: { CNY: users.slice(0, 5).map((item, index) => ({ user_id: item.id, email: item.email, amount: 4200 - index * 730 })), USD: users.slice(5, 8).map((item, index) => ({ user_id: item.id, email: item.email, amount: 600 - index * 120 })) } }
  }
  if (path === '/admin/payment/orders') return paged(orders.filter(item => ['payment_type', 'order_type'].every(key => !query.get(key) || item[key] === query.get(key))), query)
  const order = path.match(/^\/admin\/payment\/orders\/(\d+)$/)
  if (order) { const item = orders.find(row => row.id === Number(order[1])) ?? orders[0]; return { order: item, audit_logs: [{ id: 1, action: 'ORDER_CREATED', detail: JSON.stringify({ amount: item.amount, payAmount: item.pay_amount }), operator: 'user:' + item.user_id, created_at: item.created_at }, ...(item.paid_at ? [{ id: 2, action: 'ORDER_PAID', detail: JSON.stringify({ tradeNo: 'demo' }), operator: item.payment_type, created_at: item.paid_at }] : [])] } }
  if (path === '/admin/payment/plans' && get) return plans
  if (path === '/admin/payment/coupons/templates' && get) return coupons
  if (path === '/admin/payment/coupons' && get) return paged(userCoupons.filter(item => !query.get('template_id') || item.template_id === Number(query.get('template_id'))), query)
  if (path === '/admin/payment/coupons/usage') return paged(userCoupons.filter(item => item.order_id).map(item => ({ order_id: item.order_id, coupon_id: item.id, user_id: item.user_id, user_email: item.user_email, name: item.snapshot.name, status: 'used', order_status: 'COMPLETED', original_amount: 200, discount_amount: 10, bonus_amount: 0, currency: 'CNY', created_at: item.created_at, used_at: item.used_at })), query)
  // 兑换码、优惠码
  if (path === '/admin/redeem-codes/stats' && get) return redeemStats()
  if (path === '/admin/redeem-codes' && get) {
    const page = query.get('page'), size = query.get('page_size') || query.get('limit')
    const result = paged(filteredRedeemCodes(query), new URLSearchParams({
      page: /^\d+$/.test(page) && Number.isSafeInteger(+page) ? page : '1',
      page_size: /^\d+$/.test(size) && +size <= 1000 ? size : '20',
    }))
    return { ...result, pages: Math.max(1, result.pages) }
  }
  if (path === '/admin/redeem-codes/generate') return redeemCodes.slice(0, body?.count || 3).map((item, index) => ({ ...item, id: 1000 + index, status: 'unused' }))
  if (path === '/admin/redeem-codes/export' && get) return exportRedeemCodes(response, filteredRedeemCodes(query))
  if (path === '/admin/promo-codes' && get) return paged(promoCodes, query, ['code', 'notes'])
  if (/^\/admin\/promo-codes\/\d+\/usages$/.test(path)) return paged(users.slice(0, 7).map((item, index) => ({ id: index + 1, promo_code_id: 60, user_id: item.id, bonus_amount: 10, used_at: ago(index * 600), user: item })), query, [])
  // 抽奖
  if (path === '/admin/lottery/settings') return get ? { enabled: true } : { enabled: Boolean(body?.enabled) }
  if (path === '/admin/lottery/pools' && get) return pools
  if (path === '/admin/lottery/records') return paged(draws, query)
  if (path === '/admin/lottery/ledger') return paged(ledger, query)
  if (path === '/admin/lottery/invitations') return paged(invitations, query)
  // 公告
  if (path === '/admin/announcements' && get) return paged(announcements, query)
  if (/^\/admin\/announcements\/\d+\/read-status$/.test(path)) return paged(users.map((item, index) => ({ user_id: item.id, email: item.email, username: item.username, balance: item.balance, eligible: index !== 6, read_at: index % 3 ? ago(index * 200) : undefined })), query, ['email', 'username'])
  // 邀请返利
  if (path === '/admin/affiliates/invites') return paged(invites, query, ['inviter_email', 'invitee_email', 'aff_code'])
  if (path === '/admin/affiliates/rebates') return paged(rebates, query, ['inviter_email', 'invitee_email'])
  if (path === '/admin/affiliates/transfers') return paged(transfers, query, ['user_email', 'username'])
  if (/^\/admin\/affiliates\/users\/\d+\/overview$/.test(path)) { const item = users.find(row => row.id === Number(path.split('/')[4])) ?? users[0]; return { user_id: item.id, email: item.email, username: item.username, aff_code: 'LIN88', rebate_rate_percent: 10, invited_count: 14, rebated_invitee_count: 9, available_quota: 32.8, history_quota: 184.2 } }
  if (path === '/admin/affiliates/agents') return agents.filter(item => !query.get('search') || (item.email + item.username).includes(query.get('search')))
  const agent = path.match(/^\/admin\/affiliates\/agents\/\d+\/(\w+)$/)
  if (agent && get) return agent[1] === 'groups' ? groups.slice(0, 4).map((group, index) => ({ group_id: group.id, group_name: group.name, purchase_multiplier: cents(group.rate_multiplier * .7), sell_multiplier: group.rate_multiplier, enabled: index < 3 })) : agent[1] === 'ledger' ? agentLedger : { commission: 184.2, pending: 32.8, settled: 151.4 }
  // QQ 机器人
  if (!path.startsWith('/admin/qqbot/')) return undefined
  const qq = path.slice('/admin/qqbot/'.length)
  if (!get) return qq.startsWith('setup/probe') ? { kind: 'chat', status: 'ready', message: '可用', at: ago(0) } : qq.startsWith('config') || qq === 'setup' ? qqConfig : body ?? {}
  if (qq === 'config') return qqConfig
  if (qq === 'overview') return { day: day(), last_event: ago(3), queued: 2, running: 1, failed: 4, chat_used: 614, image_used: 37, chat_remaining: 1386, image_remaining: 163, reward_amount: 41.6, pending_rewards: 3, reward_alert: false, checks }
  if (qq === 'runtime') return { encryption_ready: true, bindings: 128, recent_members: [], moderation_records: [], autonomous_stats: [{ group_id: qqGroups[0], reason: 'cooldown', count: 14 }], groups: qqGroups.map((id, index) => ({ id, last_event: 'MESSAGE', last_seen_at: ago(index * 40 + 2) })), jobs, rewards: Array.from({ length: 6 }, (_, index) => ({ id: index + 1, user_id: users[index].id, kind: ['checkin', 'invite', 'lottery'][index % 3], amount: 1 + index, created_at: ago(index * 60) })) }
  if (qq === 'bindings') return paged(users.map((item, index) => ({ app_id: 'demo-app', member_id: 'M-' + (200 + index), user_id: item.id, nickname: item.username, group_id: qqGroups[index % 2], created_at: ago(index * 4000 + 100), email: item.email, user_status: item.status, user_deleted: false })), query, ['email', 'nickname', 'member_id'])
  if (qq === 'jobs') return paged(jobs, query)
  if (qq === 'members') return { app_id: 'demo-app', ...paged(users.map((item, index) => ({ group_id: qqGroups[index % 2], group_label: qqConfig.group_policies[index % 2].label, member_id: 'M-' + (200 + index), nickname: item.username, email: item.email, message_preview: '今天的签到在哪', last_seen_at: ago(index * 30) })), query, ['nickname', 'email']) }
  if (qq === 'moderation-records') return paged(Array.from({ length: 7 }, (_, index) => ({ id: 'mod-' + index, group_id: qqGroups[0], member_id: 'M-' + (210 + index), reason: index % 2 ? 'burst' : 'repeat', mute_seconds: 300, created_at: ago(index * 500), mute_status: 'succeeded', recall_total: 4, recall_succeeded: 4 - index % 2, pending: 0, error: '' })), query)
  if (qq === 'transfers') return paged(Array.from({ length: 6 }, (_, index) => ({ id: 80 - index, from_user_id: users[index].id, to_user_id: users[index + 1].id, from_email: users[index].email, to_email: users[index + 1].email, amount: '10.00', fee: '0.50', net_amount: '9.50', created_at: ago(index * 800) })), query, ['from_email', 'to_email'])
  if (qq === 'commands') return [{ command: '签到', description: '领取每日奖励', usage: '/签到', builtin: true, enabled: true, reply: '' }, { command: '画图', description: '生成图片', usage: '/画图 描述', builtin: true, enabled: true, reply: '' }, { command: '官网', description: '自定义回复', usage: '/官网', builtin: false, enabled: true, reply: 'https://example.test' }]
  if (qq === 'config-history') return [{ at: ago(600), section: 'chat', before: { daily_chat_limit: 20 }, after: { daily_chat_limit: 30 } }]
  if (qq === 'checkin') return checkin
  if (qq === 'lottery') return qqLottery
  if (qq === 'invite') return invite
  if (qq === 'rankings') return ranking
  if (qq === 'transfer') return { transfer_enabled: true, transfer_fee_percent: 5, transfer_min_amount: 1, transfer_max_amount: 100 }
  if (qq === 'activity-templates') return { current: bundle, light: { ...bundle, budget: 30 }, active: { ...bundle, budget: 200 } }
  if (qq === 'lottery/draws') return paged(Array.from({ length: 22 }, (_, index) => ({ id: 90 - index, user_id: users[index % 12].id, email: users[index % 12].email, member_id: 'M-' + (200 + index % 12), prize_name: '$1 余额', amount: 1, remaining: 2, created_at: ago(index * 50), is_guaranteed: index % 10 === 9 })), query, ['email'])
  if (qq.startsWith('records/')) return paged(Array.from({ length: 24 }, (_, index) => ({ id: 'r' + index, group_id: qqGroups[index % 2], participant: participant(index), inviter: qq.endsWith('invite') ? participant(index + 3) : undefined, status: ['rewarded', 'pending', 'rewarded'][index % 3], amount: index % 3 === 1 ? 0 : 1.2, prize_name: qq.endsWith('lottery') ? '$1 余额' : '', created_at: ago(index * 40), invited_at: ago(index * 40), joined_at: ago(index * 38), reward_user_id: users[index % 12].id, reward_email: users[index % 12].email })), query, [])
  if (qq === 'reward-codes') return paged(Array.from({ length: 9 }, (_, index) => ({ id: 30 - index, app_id: 'demo-app', code_hint: 'QQ-…' + (100 + index), batch_name: '十二月活动', reward_type: index % 3 ? 'balance' : 'physical', amount: 5, quantity: 1, prize_name: index % 3 ? '$5 余额' : '贴纸', claim_instructions: '', target_user_id: null, expires_at: null, source_kind: 'code', status: ['unused', 'pending', 'fulfilled', 'disabled'][index % 4], user_id: index % 4 ? users[index].id : null, email: index % 4 ? users[index].email : '', member_id: '', redeemed_at: index % 4 ? ago(index * 300) : null, fulfilled_at: null, fulfillment_note: '', created_at: ago(index * 900) })), query, [])
  if (qq === 'setup/options') return { groups: setupGroups, image_groups: setupGroups, frontend_url: 'https://example.test', email_configured: true, current_quota: 200, current_used: 41, current_image_quota: 100, current_image_used: 12 }
  if (qq === 'setup/checks') return { ready: false, version: 'v1', checks: checks.map(item => ({ code: item.code, status: item.ok ? 'ready' : 'warning', message: item.message, action: '' })) }
  if (qq === 'diagnosis') return { checks, jobs: jobs.slice(0, 3) }
  if (qq === 'activity-preview') return { user_id: 100, bound: true, checkin_eligible: true, checkin_rule: '已绑定即可', checkin_done: false, invite_eligible: true, invite_rule: '已绑定即可', checkin_expected: .4, lottery_expected: 2.7, lottery_next_expected: 2.7, checkin_total: 12, checkin_milestones: [], lottery: { user_id: 100, recharge_total: 180, earned: 3, used: 1, remaining: 2, next_recharge: 20, guarantee_every: 10, draws_until_guarantee: 6 }, tasks: [{ id: 't1', name: '绑定账号', progress: '1 / 1', eligible: true, status: 'done', reward: '$1' }] }
  const lotteryUser = qq.match(/^lottery\/users\/(\d+)$/)
  if (lotteryUser) return { user_id: Number(lotteryUser[1]), recharge_total: 180, earned: 3, used: 1, remaining: 2, next_recharge: 20, guarantee_every: 10, draws_until_guarantee: 6 }
  const groupInfo = qq.match(/^groups\/([^/]+)\/info$/)
  if (groupInfo) return { app_id: 'demo-app', sandbox: false, group_id: groupInfo[1], name: { 'G-1001': '用户交流群', 'G-1002': '内测群', 'G-1003': '未命名群' }[groupInfo[1]] ?? groupInfo[1], status: 'available' }
  return undefined
}
