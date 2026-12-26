// Keep administrator data consistent with the coupon API and cursor-based ledger.
import people from './40-people.mjs'
import { paged } from '../fixtures.mjs'

export default function commerce(context) {
  const { method, path, query } = context
  if (method !== 'GET') return
  if (path === '/admin/payment/coupons') {
    const sourceNames = { lottery: 'qq_lottery', checkin: 'qq_checkin' }
    const { items } = people({ ...context, query: new URLSearchParams({ page_size: '100' }) })
    const rows = items.filter(row => !query.get('template_id') || row.template_id === Number(query.get('template_id')))
    return paged(rows.map(row => ({ ...row, source: sourceNames[row.source] || row.source })), query, ['id', 'user_id', 'user_email'])
  }
  if (path === '/admin/payment/plans') {
    // Group 11 is the subscription group in the admin group fixture. Keep the retired plan orphaned.
    return people(context).map(row => row.group_id === 404 ? row : { ...row, group_id: 11 })
  }
  if (path === '/admin/payment/orders/7046') {
    const detail = people(context)
    return { ...detail, order: { ...detail.order, coupon: { id: 1, name: '冬日加赠', discount_amount: 0, bonus_amount: 1, review_required: false } } }
  }
  if (path === '/admin/payment/orders') {
    const { items } = people({ ...context, query: new URLSearchParams({ page_size: '100' }) })
    const filters = new URLSearchParams(query)
    filters.set('search', query.get('keyword') || '')
    const rows = items.filter(row => ['user_id', 'order_type', 'payment_type'].every(key => !query.get(key) || String(row[key]) === query.get(key)))
    return paged(rows, filters, ['id', 'user_name', 'user_email', 'out_trade_no'])
  }
  if (/^\/admin\/affiliates\/agents\/\d+\/ledger$/.test(path) && query.has('before_id')) {
    return people(context).filter(row => row.id < Number(query.get('before_id')))
  }
}
