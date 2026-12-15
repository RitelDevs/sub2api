/** Display data only. The workspace never receives the credential itself. */
export interface KeyWorkbenchRow {
  id: number
  name: string
  maskedKey: string
  managed?: boolean
  groupName: string
  statusLabel: string
  active: boolean
  busy?: boolean
  usagePending?: boolean
  usageLabel?: string
  quotaUsed?: number | null
  quotaLimit?: number | null
  expiryLabel?: string
}

const messages = {
  en: {
    title: 'API keys', create: 'Create key', advanced: 'Full management', back: 'Back to workspace',
    directory: 'Key directory', name: 'Name', search: 'Search keys', details: 'Key details', select: 'Select',
    status: 'Status', group: 'Group', spend: 'Spent today', connect: 'Connect app', edit: 'Edit', usage: 'Request history',
    manageSelected: 'Manage selection', clear: 'Clear filters', more: 'Load more keys', retry: 'Retry',
    empty: 'Create your first API key', emptyHint: 'A key connects an application to a group of models.',
    noMatch: 'No matching keys', noMatchHint: 'Clear the filters to see your other keys.',
    error: 'Unable to load keys', partialError: 'Could not update the list. Previously loaded keys are shown.',
    pricingError: 'Unable to load groups and rates. Try again.',
    credential: 'Access credential', expires: 'Expires', backToList: 'Back to directory', enableSummary: (n: number) => `${n} active`,
    loading: 'Loading keys…', loaded: (n: number) => `${n} ${n === 1 ? 'key' : 'keys'} loaded`,
    selected: (n: number) => `${n} selected`, activeCount: (n: number) => `${n} active in this list`,
  },
  zh: {
    title: 'API 密钥', create: '创建密钥', advanced: '完整管理', back: '返回工作台',
    directory: '密钥目录', name: '名称', search: '搜索密钥', details: '密钥详情', select: '选择',
    status: '状态', group: '分组', spend: '今日实扣', connect: '接入应用', edit: '编辑', usage: '请求记录',
    manageSelected: '管理所选密钥', clear: '清除筛选', more: '加载更多密钥', retry: '重试',
    empty: '创建你的第一把 API 密钥', emptyHint: '用密钥将应用接入所选分组的模型。',
    noMatch: '没有匹配的密钥', noMatchHint: '清除筛选后可以查看其他密钥。',
    error: '无法加载密钥', partialError: '列表更新失败，当前显示上次加载的密钥。',
    pricingError: '分组和费率加载失败，请重试。',
    credential: '访问凭证', expires: '有效期', backToList: '返回密钥目录', enableSummary: (n: number) => `${n} 把已启用`,
    loading: '正在加载密钥…', loaded: (n: number) => `已加载 ${n} 把`, selected: (n: number) => `已选 ${n} 把`, activeCount: (n: number) => `当前列表中有 ${n} 把已启用`,
  },
  hk: {
    title: 'API 密鑰', create: '建立密鑰', advanced: '完整管理', back: '返回工作台',
    directory: '密鑰目錄', name: '名稱', search: '搜尋密鑰', details: '密鑰詳情', select: '選取',
    status: '狀態', group: '分組', spend: '今日實扣', connect: '連接應用程式', edit: '編輯', usage: '請求記錄',
    manageSelected: '管理所選密鑰', clear: '清除篩選', more: '載入更多密鑰', retry: '重試',
    empty: '建立你的第一把 API 密鑰', emptyHint: '使用密鑰將應用程式連接至所選分組的模型。',
    noMatch: '沒有符合條件的密鑰', noMatchHint: '清除篩選後可查看其他密鑰。',
    error: '無法載入密鑰', partialError: '未能更新清單，現正顯示上次載入的密鑰。',
    pricingError: '無法載入分組和費率，請重試。',
    credential: '存取憑證', expires: '有效期', backToList: '返回密鑰目錄', enableSummary: (n: number) => `${n} 把已啟用`,
    loading: '正在載入密鑰…', loaded: (n: number) => `已載入 ${n} 把`, selected: (n: number) => `已選 ${n} 把`, activeCount: (n: number) => `目前清單有 ${n} 把已啟用`,
  },
}

export function keyWorkbenchText(locale: string) {
  if (!locale.startsWith('zh')) return messages.en
  return /hant|hk|tw|mo/i.test(locale) ? messages.hk : messages.zh
}
