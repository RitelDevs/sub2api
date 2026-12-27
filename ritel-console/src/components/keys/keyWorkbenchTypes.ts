/** Display data only. The workspace never receives the credential itself. */
export interface KeyWorkbenchRow {
  id: number
  name: string
  maskedKey: string
  managed?: 'app' | 'pelican'
  groupName: string
  statusLabel: string
  active: boolean
  /** 用户能自己开关的状态；额度耗尽和过期要先改设置。 */
  switchable?: boolean
  busy?: boolean
  copied?: boolean
  usagePending?: boolean
  usageLabel?: string
  canAnalyze?: boolean
  quotaUsed?: number | null
  quotaLimit?: number | null
  dailyLimit: number
  dailyUsed: number
  dailyExhausted: boolean
  lastUsedLabel: string
  expiryLabel?: string
}

const messages = {
  en: {
    create: 'Create key', teamKeys: 'Team keys', advanced: 'Table view', back: 'List view', backToList: 'All keys',
    name: 'Name', search: 'Search by name or key', details: 'Key details', select: 'Select',
    group: 'Group', spend: 'Spent today', expires: 'Expires',
    edit: 'Edit', usage: 'Requests', enable: 'Enable', disable: 'Disable', remove: 'Delete', copied: 'Copied',
    createFor: (client: string) => `Create key for ${client}`, createAndSetup: 'Create & set up',
    windowLimits: '5-hour and 7-day limits',
    clear: 'Clear filters', more: 'Load more', retry: 'Retry',
    empty: 'No keys yet', noMatch: 'No matching keys',
    error: 'Unable to load keys', partialError: 'The list could not be updated.',
    groupUnavailable: 'The requested group is unavailable. Choose another group.',
    pricingError: 'Unable to load groups and rates. Try again.',
    loading: 'Loading keys…',
    quota: 'Quota', quotaLeft: 'Quota left', unlimited: 'No limit', quotaUsed: (amount: string) => `${amount} used`, quotaLimit: (amount: string) => `limit ${amount}`,
  },
  zh: {
    create: '创建密钥', teamKeys: '团队密钥', advanced: '表格视图', back: '列表视图', backToList: '全部密钥',
    name: '名称', search: '按名称或密钥搜索', details: '密钥详情', select: '选择',
    group: '分组', spend: '今日实扣', expires: '有效期',
    edit: '编辑', usage: '请求记录', enable: '启用', disable: '停用', remove: '删除', copied: '已复制',
    createFor: (client: string) => `为 ${client} 创建密钥`, createAndSetup: '创建并配置',
    windowLimits: '5 小时与 7 天限额',
    clear: '清除筛选', more: '加载更多', retry: '重试',
    empty: '还没有密钥', noMatch: '没有匹配的密钥',
    error: '密钥加载失败', partialError: '列表没有更新成功。',
    groupUnavailable: '指定分组不可用，请重新选择分组。',
    pricingError: '分组和倍率加载失败，请重试。',
    loading: '正在加载密钥…',
    quota: '额度', quotaLeft: '剩余额度', unlimited: '不限额', quotaUsed: (amount: string) => `已用 ${amount}`, quotaLimit: (amount: string) => `上限 ${amount}`,
  },
  hk: {
    create: '建立密鑰', teamKeys: '團隊密鑰', advanced: '表格檢視', back: '清單檢視', backToList: '全部密鑰',
    name: '名稱', search: '按名稱或密鑰搜尋', details: '密鑰詳情', select: '選取',
    group: '分組', spend: '今日實扣', expires: '有效期',
    edit: '編輯', usage: '請求記錄', enable: '啟用', disable: '停用', remove: '刪除', copied: '已複製',
    createFor: (client: string) => `為 ${client} 建立密鑰`, createAndSetup: '建立並設定',
    windowLimits: '5 小時與 7 天限額',
    clear: '清除篩選', more: '載入更多', retry: '重試',
    empty: '尚未有密鑰', noMatch: '沒有符合條件的密鑰',
    error: '無法載入密鑰', partialError: '清單未能更新。',
    groupUnavailable: '指定分組不可用，請重新選擇分組。',
    pricingError: '無法載入分組和倍率，請重試。',
    loading: '正在載入密鑰…',
    quota: '額度', quotaLeft: '剩餘額度', unlimited: '不限額', quotaUsed: (amount: string) => `已用 ${amount}`, quotaLimit: (amount: string) => `上限 ${amount}`,
  },
}

export function keyWorkbenchText(locale: string) {
  if (!locale.startsWith('zh')) return messages.en
  return /hant|hk|tw|mo/i.test(locale) ? messages.hk : messages.zh
}
