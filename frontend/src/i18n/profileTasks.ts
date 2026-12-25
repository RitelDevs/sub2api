const en = {
  security: 'Sign-in security', bindings: 'Linked accounts', providers: 'Third-party sign-in',
  linked: (names: string) => `Linked to ${names}`,
  passkeys: (count: number) => count === 1 ? '1 passkey' : `${count} passkeys`,
  unlink: (name: string) => `You won’t be able to sign in with ${name} until you link it again.`,
  history: 'Flagged requests', promptFailed: 'Could not load the prompt for this request.',
  channel: 'Store a long-lived API key', billable: 'Can incur charges', spend: '7-day spend (USD)', key: 'Dedicated key', retention: 'How spending is calculated',
  permissions: (count: number) => count === 1 ? '1 permission' : `${count} permissions`,
  pending: 'Awaiting confirmation', qqError: 'Could not check the QQ group link.'
}
const zh: typeof en = {
  security: '登录安全', bindings: '账号绑定', providers: '第三方登录',
  linked: names => `已绑定 ${names}`, passkeys: count => `已添加 ${count} 个`,
  unlink: name => `解绑后，需重新绑定才能用 ${name} 登录。`,
  history: '触发记录', promptFailed: '未能读取这次请求的提示词。',
  channel: '领取并保存长期 API 密钥', billable: '可产生费用', spend: '近 7 天消费 (USD)', key: '专属密钥', retention: '消费统计范围',
  permissions: count => `${count} 项权限`,
  pending: '待确认', qqError: '未能读取 QQ 群绑定状态。'
}
const hk: typeof en = {
  security: '登入安全', bindings: '帳戶綁定', providers: '第三方登入',
  linked: names => `已綁定 ${names}`, passkeys: count => `已加入 ${count} 個`,
  unlink: name => `解除綁定後，須重新綁定才能用 ${name} 登入。`,
  history: '觸發記錄', promptFailed: '未能讀取這次請求的提示詞。',
  channel: '領取並儲存長期 API 密鑰', billable: '可產生費用', spend: '近 7 天消費 (USD)', key: '專屬密鑰', retention: '消費統計範圍',
  permissions: count => `${count} 項權限`,
  pending: '待確認', qqError: '未能讀取 QQ 羣綁定狀態。'
}
export function profileCopy(locale = 'en') {
  if (/Hant|HK|TW|^yue/i.test(locale)) return hk
  return locale.startsWith('zh') ? zh : en
}
