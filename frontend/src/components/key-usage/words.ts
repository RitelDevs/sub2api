const en = {
  title: 'Balance & charges', day: 'Charge date', change: 'New query',
  search: 'Request ID, model or time', again: 'Enter the key again to query this range.',
  invalid: 'Check the API key and its permissions.', limited: 'Too many queries. Try again later.',
  partial: 'Only the first 5,000 requests for this date are shown.',
  next: 'Show more requests', noMatch: 'No matching requests',
}
const zh: typeof en = {
  title: '余额与扣费', day: '扣费日期', change: '重新查询',
  search: '查请求 ID、模型或时间', again: '请重新输入密钥，查询所选时段。',
  invalid: '请检查 API 密钥和访问权限。', limited: '查询过于频繁，请稍后重试。',
  partial: '仅显示当天最早的 5,000 条请求。', next: '显示更多请求', noMatch: '没有匹配的请求',
}
const hk: typeof en = {
  title: '餘額與扣費', day: '扣費日期', change: '重新查詢',
  search: '搜尋請求 ID、模型或時間', again: '請重新輸入密鑰，查詢所選時段。',
  invalid: '請檢查 API 密鑰和存取權限。', limited: '查詢過於頻繁，請稍後重試。',
  partial: '僅顯示當天最早的 5,000 筆請求。', next: '顯示更多請求', noMatch: '沒有相符的請求',
}
export const keyUsageWords = (locale: string) => locale === 'zh' ? zh : locale === 'zh-Hant-HK' ? hk : en
