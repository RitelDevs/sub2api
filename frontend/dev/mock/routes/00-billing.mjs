// 充值、订阅、订单、兑换、邀请、抽奖。文件名排在 00-shared 前面，才能盖过它的空抽奖池和空订阅。
// 页面地址不改，用同名查询参数看不同状态：订单号里带的数字决定状态，见 orders。
import { ago, groups, paged } from '../fixtures.mjs'

const hours = (value) => value * 60
const days = (value) => value * 1440
const limit = (extra = {}) => ({ currency: 'CNY', daily_limit: 0, daily_used: 0, daily_remaining: 0, single_min: 1, single_max: 20_000, fee_rate: 0, available: true, ...extra })
const plan = (id, group, name, price, extra) => ({
  id, group_id: group.id, group_platform: group.platform, group_name: group.name, group_status: 'active', rate_multiplier: 1, daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null,
  supported_model_scopes: [], name, description: '', price, currency: 'CNY', validity_days: 30, validity_unit: 'day', features: [], for_sale: true, sort_order: id, ...extra,
})
const plans = [
  plan(1, groups[0], '入门月卡', 68, { daily_limit_usd: 10, monthly_limit_usd: 200, features: ['GPT-6 全系列'] }),
  plan(2, groups[0], '专业月卡', 198, { original_price: 248, daily_limit_usd: 40, weekly_limit_usd: 200, monthly_limit_usd: 800, features: ['GPT-6 全系列', '高峰优先调度'] }),
  plan(3, groups[1], 'Claude 专线', 328, { weekly_limit_usd: 350, monthly_limit_usd: 1400, features: ['Claude Opus 与 Sonnet', '独立账号池'] }),
]
const checkout = {
  payment_enabled: true, plans, global_min: 1, global_max: 20_000, balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 0,
  recharge_bonus_tiers: [{ min_amount: 100, bonus_percent: 5 }, { min_amount: 500, bonus_percent: 10 }], recharge_bonus_mode: 'bonus', recharge_bonus_notice: '', help_text: '', help_image_url: '', stripe_publishable_key: '',
  methods: { alipay: limit(), wxpay: limit(), stripe: limit({ fee_rate: 2.9 }), okx_pay: limit({ currency: 'USDT', single_min: 10 }) },
}

const statuses = ['COMPLETED', 'PENDING', 'COMPLETED', 'REFUNDED', 'EXPIRED', 'COMPLETED', 'CANCELLED', 'COMPLETED', 'REFUND_REQUESTED', 'COMPLETED', 'FAILED', 'COMPLETED']
const orders = statuses.map((status, index) => {
  const amount = [500, 200, 100, 50, 20, 198, 100, 1000, 300, 50, 200, 100][index]
  return {
    id: 5120 - index, user_id: 37, amount, pay_amount: amount, currency: 'CNY', fee_rate: 0, bonus_amount: amount >= 500 ? amount / 10 : 0, payment_type: ['alipay', 'wxpay', 'stripe'][index % 3], out_trade_no: `demo-${20261200 - index}`, status,
    order_type: index === 5 ? 'subscription' : 'balance', provider_instance_id: '1', created_at: ago(index === 1 ? 6 : hours(3 + index * 31)), expires_at: ago(index === 1 ? -24 : hours(2 + index * 31)), refund_amount: status === 'REFUNDED' ? amount : 0,
    ...(['COMPLETED', 'REFUNDED', 'REFUND_REQUESTED'].includes(status) ? { paid_at: ago(hours(2.9 + index * 31)), completed_at: ago(hours(2.9 + index * 31)) } : {}),
  }
})
const pending = (type, extra) => ({ ...orders[1], id: 6001, payment_type: type, out_trade_no: 'demo-transfer', currency: 'USDT', ...extra })
const transfers = {
  6001: pending('okx_pay', { okx_pay: { receiver_id: '100000000001', exact_amount: '200.13', reference: 'DEMO-6001' } }),
  6002: pending('binance_pay', { id: 6002, out_trade_no: 'demo-binance', binance_pay: { receiver_id: '200000000002', exact_amount: '200.27', reference: 'DEMO-6002', receive_link: 'https://pay.example.test/receive' } }),
}
function byID(id) {
  const order = transfers[id] ?? orders.find(item => item.id === Number(id))
  if (!order) return { __status: 404, message: '找不到订单' }
  return order.status === 'PENDING' ? { ...order, expires_at: ago(-24) } : order
}

const subscriptions = [
  { id: 71, group: { ...groups[0], subscription_type: 'subscription', daily_limit_usd: 40, weekly_limit_usd: 200, monthly_limit_usd: 800 }, status: 'active', daily_usage_usd: 12.4, weekly_usage_usd: 96.2, monthly_usage_usd: 712.5, expires_at: ago(-days(19)) },
  { id: 72, group: { ...groups[1], subscription_type: 'subscription', weekly_limit_usd: 350, monthly_limit_usd: 1400 }, status: 'active', daily_usage_usd: 0, weekly_usage_usd: 41.8, monthly_usage_usd: 188, expires_at: ago(-days(3)) },
  { id: 73, group: { ...groups[2], subscription_type: 'subscription' }, status: 'expired', daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0, expires_at: ago(days(12)) },
].map(row => ({ user_id: 37, group_id: row.group.id, starts_at: ago(days(11)), daily_window_start: ago(hours(9)), weekly_window_start: ago(days(3)), monthly_window_start: ago(days(11)), created_at: ago(days(11)), updated_at: ago(30), ...row }))

const coupon = (id, name, kind, value, status, extra = {}) => ({
  id, template_id: id, user_id: 37, source: 'admin', status, order_id: null, order_status: '', discount_amount: 0, bonus_amount: 0, expires_at: ago(status === 'expired' ? days(4) : -days(9 + id)), used_at: null, created_at: ago(days(6)), ...extra,
  snapshot: { id, name, kind, currency: 'CNY', min_amount: 100, value, max_discount: 50, valid_days: 30, stackable: id % 2 === 1, enabled: true, max_issues: 0, per_user_limit: 1, issued_count: 1 },
})
const coupons = [
  coupon(1, '新春满减', 'fixed', 20, 'available'), coupon(2, '九折充值', 'percent', 10, 'available'), coupon(3, '加赠 8%', 'bonus', 8, 'reserved', { order_id: 5119, order_status: 'PENDING' }),
  coupon(4, '老用户回馈', 'fixed', 30, 'used', { order_id: 5120, order_status: 'COMPLETED', discount_amount: 30, used_at: ago(hours(3)) }), coupon(5, '周年庆', 'percent', 15, 'expired'),
]

const redeemed = [['balance', 50], ['balance', 20], ['concurrency', 4], ['subscription', 0], ['balance', 100], ['admin_balance', 10]].map(([type, value], index) => ({
  id: 300 - index, code: `DEMO${8421 + index * 731}CODE${index}`, type, value, status: 'used', used_at: ago(hours(20 + index * 70)), created_at: ago(hours(40 + index * 70)), ...(type === 'subscription' ? { validity_days: 30, group: { id: 10, name: '主站通用' } } : {}),
}))

const invitees = ['林一', '周慕', 'Ada', '陈砚', 'Grace'].map((username, index) => ({ user_id: 140 + index, email: `friend${index + 1}@example.test`, username, created_at: ago(days(2 + index * 9)), total_rebate: [42.5, 18, 6.4, 0, 0][index] }))
const affiliate = { user_id: 37, aff_code: 'RITEL2026', inviter_id: null, aff_count: 5, aff_quota: 48.6, aff_frozen_quota: 12, aff_history_quota: 186.4, effective_rebate_rate_percent: 10, first_recharge_bonus: 5, first_recharge_min_amount: 50, is_agent: true, invitees }
const settlements = Array.from({ length: 6 }, (_, index) => ({
  kind: index === 4 ? 'refund' : 'accrual', id: 900 - index, request_id: `req_demo_agent_${index}`, user_id: 140 + index % 3, user_email: invitees[index % 3].email, group_id: groups[index % 2].id, group_name: groups[index % 2].name, actual_cost: 1.2 + index * .4, purchase_multiplier: .7, sell_multiplier: .9,
  purchase_amount: .8 + index * .3, commission_amount: (index === 4 ? -1 : 1) * (.24 + index * .08), settlement_status: index < 3 ? 'pending' : 'settled', created_at: ago(hours(2 + index * 9)), settled_at: index < 3 ? null : ago(hours(index)),
}))

const prize = (pool, index, name, kind, amount, probability) => ({ id: pool * 10 + index, pool_id: pool, name, kind, weight: probability, stock: -1, enabled: true, available: true, sort_order: index, amount, plan_id: 0, plan_name: kind === 'subscription' ? '入门月卡' : '', group_id: 10, validity_days: kind === 'subscription' ? 30 : 0, probability: probability / 100, updated_at: ago(900), text: kind === 'text' ? '兑换码：DEMO-GIFT-2026' : '' })
const pools = [
  { id: 1, name: '充值抽奖', mode: 'cumulative', threshold: 100, available: 6, progress: 62, prizes: [prize(1, 1, '$0.5 余额', 'balance', .5, 50), prize(1, 2, '$2 余额', 'balance', 2, 30), prize(1, 3, '$10 余额', 'balance', 10, 14), prize(1, 4, '入门月卡', 'subscription', 0, 4), prize(1, 5, '周边礼包', 'text', 0, 2)] },
  { id: 2, name: '邀请抽奖', mode: 'invite_signup', threshold: 0, available: 0, progress: 0, invite_config: { reward_to: 'both', tickets: 1, daily_limit: 10, ip_daily_limit: 3, deny_unknown_country: false }, prizes: [prize(2, 1, '$1 余额', 'balance', 1, 70), prize(2, 2, '$5 余额', 'balance', 5, 30)] },
].map((pool, index) => ({ grant_enabled: true, draw_enabled: true, rule_locked: true, sort_order: index, debt: 0, ...pool }))
let draws = Array.from({ length: 7 }, (_, index) => ({ id: 80 - index, pool_id: 1, user_id: 37, prize: { ...pools[0].prizes[[0, 1, 0, 2, 0, 4, 1][index]], pool_name: '充值抽奖' }, created_at: ago(hours(5 + index * 26)) }))

const products = [['demo-10', '10 美元额度', 72, 'high'], ['demo-50', '50 美元额度', 350, 'normal'], ['demo-100', '100 美元额度', 690, 'low'], ['demo-500', '500 美元额度', 3400, 'unavailable']].map(([goods_key, name, price, stock_status], index) => ({ goods_key, name, price, stock_status, minimum: 1, coupon_enabled: index < 2 }))

export default ({ path, method, query, body }) => {
  if (path === '/payment/checkout-info') return checkout
  if (path === '/payment/config') return { enabled: true, min_amount: 1, max_amount: 20_000, daily_limit: 0, max_pending_orders: 3, order_timeout_minutes: 30, balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, enabled_payment_types: Object.keys(checkout.methods), help_image_url: '', help_text: '', stripe_publishable_key: '' }
  if (path === '/payment/plans') return plans
  if (path === '/payment/orders/my') return paged(orders, query)
  if (path === '/payment/orders/refund-eligible-providers') return { provider_instance_ids: ['1'] }
  if (path === '/payment/orders' && method === 'POST') return body?.payment_type === 'okx_pay'
    ? { order_id: 6001, amount: body.amount, pay_amount: body.amount, fee_rate: 0, expires_at: ago(-30), payment_type: 'okx_pay', out_trade_no: 'demo-transfer' }
    : { order_id: 5119, amount: body?.amount, pay_amount: body?.amount, currency: 'CNY', fee_rate: 0, expires_at: ago(-30), payment_type: body?.payment_type, out_trade_no: orders[1].out_trade_no, qr_code: 'https://pay.example.test/demo-order', status: 'PENDING' }
  if (path.endsWith('/orders/verify')) return byID([...orders, ...Object.values(transfers)].find(order => order.out_trade_no === body?.out_trade_no)?.id)
  const order = path.match(/^\/payment\/orders\/(\d+)$/)
  if (order) return byID(order[1])
  if (/^\/payment\/orders\/\d+\/(cancel|refund-request)$/.test(path)) return {}
  if (path.startsWith('/payment/crypto/')) return { order_id: 6003, out_trade_no: 'demo-crypto', status: 'PENDING', network_status: path.endsWith('delayed') ? 'delayed' : 'healthy', network: 'TRON (TRC20)', crypto: 'USDT', crypto_amount: '27.62', fiat_amount: '200.00', currency: 'CNY', address: 'TDemoAddressNotARealWallet00000000', expires_at: ago(-26), confirming: false }
  if (path === '/payment/coupons') return paged(coupons, query)
  if (path === '/payment/coupons/usage') return paged([{ order_id: 5120, coupon_id: 4, user_id: 37, name: '老用户回馈', status: 'used', order_status: 'COMPLETED', original_amount: 500, discount_amount: 30, bonus_amount: 0, currency: 'CNY', created_at: ago(hours(4)), used_at: ago(hours(3)) }], query)
  if (/^\/payment\/coupons\/\d+\/quote$/.test(path)) {
    const item = coupons.find(c => c.id === Number(path.split('/')[3]))
    if (item?.status !== 'available' || body.amount < item.snapshot.min_amount) return { __status: 400, message: '优惠券不可用' }
    const { name, currency, kind, value, max_discount } = item.snapshot
    const discount = kind === 'fixed' ? value : Math.min(max_discount, body.amount * value / 100)
    return { coupon_id: item.id, name, currency, original_amount: body.amount, pay_base: body.amount - discount, pay_amount: body.amount - discount, credited: body.amount, bonus_amount: 0, discount_amount: discount, coupon_bonus: 0, fee_rate: 0 }
  }
  if (path === '/subscriptions') return subscriptions
  if (path === '/subscriptions/active') return subscriptions.filter(row => row.status === 'active')
  if (path === '/redeem/history') return paged(redeemed, query)
  if (path === '/redeem') return body?.code === 'BAD' ? { __status: 400, message: '兑换码无效' } : { message: '兑换成功', type: 'balance', value: 50, new_balance: 1334.6 }
  if (path === '/user/auto-credit') return { enabled: false, outstanding: '0', entries: [], has_more: false, next_before_id: 0 }
  if (path === '/user/aff') return affiliate
  if (path === '/user/aff/transfer') return { transferred_quota: affiliate.aff_quota, balance: 1333.2 }
  if (path === '/user/aff/agent/groups') return groups.slice(0, 3).map((group, index) => ({ group_id: group.id, group_name: group.name, purchase_multiplier: (7 + index) / 10, sell_multiplier: (9 + index) / 10, enabled: true }))
  if (path === '/user/aff/agent/settlements') return query.get('before_id') > 0 ? [] : settlements
  if (path === '/user/aff/agent/totals') return { commission: 64.2, pending: 12.8, settled: 51.4 }
  if (path === '/lottery/pools') return pools
  if (path === '/lottery/records') return paged(draws, query)
  if (/^\/lottery\/pools\/\d+\/invite$/.test(path)) return { path: '/invite/demo-lottery', visits: 18, registered: 5, qualified: 3, incoming_progress: 0, invited: false }
  if (/^\/lottery\/pools\/\d+\/draw$/.test(path)) {
    const pool = pools.find(item => item.id === Number(path.split('/')[3]))
    const won = { id: Date.now(), pool_id: pool.id, user_id: 37, prize: { ...pool.prizes[draws.length % pool.prizes.length], pool_name: pool.name }, created_at: ago(0) }
    draws = [won, ...draws]
    return won
  }
  if (path === '/catfk/products') return products
  if (path === '/catfk/quote') { const total = products.find(item => item.goods_key === body.goods_key).price * body.quantity; return { original_amount: total, coupon_price: 10, total_amount: total - 10 } }
  if (path === '/catfk/order' || path === '/catfk/checkout') return { trade_no: 'demo-catfk-1', total_amount: 72, payurl: 'https://pay.example.test/catfk', qrcode: 'https://pay.example.test/catfk' }
  if (path === '/catfk/query' || path === '/catfk/redeem') return { status: 'pending', amount: 72 }
}
