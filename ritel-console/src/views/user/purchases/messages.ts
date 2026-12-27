import { useI18n } from 'vue-i18n'
import { billingMessages } from '@/components/user/billingNavigation'

const zh = {
  available: '当前可用', limitedBy: '{period}上限 {limit}', remaining: '剩余',
  usageDetails: '各周期剩余额度', subscriptionDetails: '订阅详情', suspended: '已暂停',
  missingQuota: '暂无额度信息', starts: '生效时间', daysHours: '{days} 天 {hours} 小时', hoursMinutes: '{hours} 小时 {minutes} 分钟', minutes: '{minutes} 分钟',
  couponDetails: '券详情', couponFailure: '优惠券加载失败', couponScope: '仅限余额充值，每单一张',
  minimum: '满 {currency} {min} 可用', reserved: '已锁定',
  topUp: '余额充值', plan: '订阅套餐', planNumber: '套餐 #{id}',
  orderDetails: '订单明细', ordersFailure: '订单加载失败', due: '付款截止',
  original: '原订单金额', deducted: '余额扣款', included: '含赠送',
  continuePayment: '继续付款', checkStatus: '查看进度', resolve: '查看处理方式', keepOrder: '保留订单',
  missingOrder: '未找到订单', missingHint: '请从订单列表打开这笔付款。',
  lookupHint: '如果已扣款，请勿重复支付。稍后重试或在订单中查询。',
  pendingHint: '请回原支付页付款。若页面已关闭，请确认未扣款再取消并重新下单。',
  resumeHint: '尚未付款可继续原订单。已扣款请等待确认，勿重复支付。',
  failedHint: '未扣款可重新下单。若已扣款，请保留付款凭证并联系支持。',
  paidFailure: '已扣款，订单未完成', paidHint: '请保留付款凭证并联系支持，勿重复支付。',
  review: '等待人工核对', reviewHint: '请联系支持核对这笔付款，勿重复支付。',
  closedHint: '请勿再向此订单付款。若已扣款，请联系支持。',
  refundHint: '请联系支持核对退款进度。',
  openSubscriptions: '查看订阅',
}

const en: typeof zh = {
  available: 'Available now', limitedBy: '{period} limit {limit}', remaining: 'Left',
  usageDetails: 'Remaining quota by period', subscriptionDetails: 'Subscription details', suspended: 'Suspended',
  missingQuota: 'Quota unavailable', starts: 'Starts', daysHours: '{days}d {hours}h', hoursMinutes: '{hours}h {minutes}m', minutes: '{minutes}m',
  couponDetails: 'Coupon details', couponFailure: 'Could not load coupons', couponScope: 'One coupon per balance top-up',
  minimum: 'Minimum {currency} {min}', reserved: 'Reserved',
  topUp: 'Balance top-up', plan: 'Subscription', planNumber: 'Plan #{id}',
  orderDetails: 'Order details', ordersFailure: 'Could not load orders', due: 'Pay by',
  original: 'Order amount', deducted: 'Balance charged', included: 'Bonus included',
  continuePayment: 'Continue payment', checkStatus: 'Check status', resolve: 'Get help', keepOrder: 'Keep order',
  missingOrder: 'Order not found', missingHint: 'Open this payment from your orders.',
  lookupHint: 'If charged, don’t pay again. Retry later or check your orders.',
  pendingHint: 'Pay on the original checkout page. If it’s closed and you weren’t charged, cancel and reorder. Don’t pay twice.',
  resumeHint: 'Continue only if you haven’t paid. If charged, wait for confirmation.',
  failedHint: 'If you weren’t charged, place a new order. If charged, keep your receipt and contact support.',
  paidFailure: 'Payment received, order incomplete', paidHint: 'Keep your receipt and contact support. Don’t pay again.',
  review: 'Awaiting review', reviewHint: 'Contact support to verify the payment. Don’t pay again.',
  closedHint: 'Don’t pay this order. If charged, contact support.',
  refundHint: 'Contact support to check your refund.',
  openSubscriptions: 'View subscriptions',
}

const hk: typeof zh = {
  available: '目前可用', limitedBy: '{period}上限 {limit}', remaining: '剩餘',
  usageDetails: '各週期剩餘額度', subscriptionDetails: '訂閱詳情', suspended: '已暫停',
  missingQuota: '暫無額度資料', starts: '生效時間', daysHours: '{days} 天 {hours} 小時', hoursMinutes: '{hours} 小時 {minutes} 分鐘', minutes: '{minutes} 分鐘',
  couponDetails: '優惠券詳情', couponFailure: '未能載入優惠券', couponScope: '只限餘額充值，每張訂單限用一張',
  minimum: '滿 {currency} {min} 可用', reserved: '已鎖定',
  topUp: '餘額充值', plan: '訂閱方案', planNumber: '方案 #{id}',
  orderDetails: '訂單詳情', ordersFailure: '未能載入訂單', due: '付款期限',
  original: '原訂單金額', deducted: '餘額扣款', included: '包括贈送',
  continuePayment: '繼續付款', checkStatus: '查看進度', resolve: '查看處理方式', keepOrder: '保留訂單',
  missingOrder: '找不到訂單', missingHint: '請從訂單列表開啟這筆付款。',
  lookupHint: '如已扣款，請勿重複付款。稍後重試或在訂單中查詢。',
  pendingHint: '請返回原付款頁付款。如已關閉，請確認未扣款再取消並重新下單。',
  resumeHint: '尚未付款可繼續原訂單。如已扣款，請等候確認，勿重複付款。',
  failedHint: '未扣款可重新下單。如已扣款，請保留付款憑證並聯絡支援。',
  paidFailure: '已扣款，訂單未完成', paidHint: '請保留付款憑證並聯絡支援，勿重複付款。',
  review: '等待人手核對', reviewHint: '請聯絡支援核對這筆付款，勿重複付款。',
  closedHint: '請勿再向此訂單付款。如已扣款，請聯絡支援。',
  refundHint: '請聯絡支援核對退款進度。',
  openSubscriptions: '查看訂閱',
}

const messages = {
  en: { ...billingMessages.en, ...en },
  zh: { ...billingMessages.zh, ...zh },
  'zh-Hant-HK': { ...billingMessages['zh-Hant-HK'], ...hk },
}

export function usePurchaseCopy() {
  return useI18n({ useScope: 'local', messages }).t
}
