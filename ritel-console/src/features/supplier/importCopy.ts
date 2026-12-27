import { useI18n } from 'vue-i18n'

export function useSupplierImportCopy() {
  return useI18n({
    useScope: 'local',
    messages: {
      zh: {
        sessionChanged: '登录身份已变更，已清除本页数据。请重新加载。', denied: '当前无法访问供应商数据，请重试。',
        singleOnly: '当前只能单条提交，请重新输入一个密钥。',
        lostSupport: '批量提交暂不可用。请刷新列表，或只保留一个密钥。',
        hint: '每行粘贴一个密钥，最多 {limit} 个。批量提交时账号名称会自动编号。',
        limit: '最多 {limit} 个密钥。本次粘贴未生效，请分批粘贴。',
        duplicate: '第 {first} 和第 {second} 个密钥重复，请移除一个。',
        add: '添加密钥', remove: '移除第 {index} 个密钥', preview: '预览 {count} 个账号',
        confirm: '确认提交 {count} 个账号',
        warning: '所有账号一起提交。有默认结算倍率时，账号可能立即通过审核并参与调度。',
        submitted: '已提交 {count} 个账号', ready: '可调度', stopped: '未参与调度',
        rejected: '提交未通过，请检查账号信息和密钥后重试。',
        unknown: '无法确认提交结果。请先核对账号列表，避免重复导入。',
        checked: '已核对，继续编辑',
      },
      'zh-Hant-HK': {
        sessionChanged: '登入身份已變更，已清除此頁資料。請重新載入。', denied: '目前無法存取供應商資料，請重試。',
        singleOnly: '目前只能逐筆提交，請重新輸入一個密鑰。',
        lostSupport: '暫時無法批次提交。請重新整理清單，或只保留一個密鑰。',
        hint: '每行貼上一個密鑰，最多 {limit} 個。批次提交時帳號名稱會自動編號。',
        limit: '最多 {limit} 個密鑰。這次貼上未生效，請分批貼上。',
        duplicate: '第 {first} 和第 {second} 個密鑰重複，請移除一個。',
        add: '新增密鑰', remove: '移除第 {index} 個密鑰', preview: '預覽 {count} 個帳號',
        confirm: '確認提交 {count} 個帳號',
        warning: '所有帳號一併提交。如有預設結算倍率，帳號可能立即通過審核並參與調度。',
        submitted: '已提交 {count} 個帳號', ready: '可調度', stopped: '未參與調度',
        rejected: '提交未通過，請檢查帳號資料和密鑰後重試。',
        unknown: '無法確認提交結果。請先核對帳號清單，以免重複匯入。',
        checked: '已核對，繼續編輯',
      },
      en: {
        sessionChanged: 'Your session changed. This page was cleared. Reload to continue.', denied: 'Supplier access denied. Retry to check access.',
        singleOnly: 'Enter one key at a time. Batch import is unavailable.',
        lostSupport: 'Batch import is unavailable. Refresh the list or keep just one key.',
        hint: 'Paste one key per line, up to {limit}. Batch account names are numbered automatically.',
        limit: 'Nothing pasted. Split the keys into batches of up to {limit}.',
        duplicate: 'Keys {first} and {second} are identical. Remove one.',
        add: 'Add key', remove: 'Remove key {index}', preview: 'Preview {count} accounts',
        confirm: 'Submit {count} accounts',
        warning: 'All accounts are submitted together. A default settlement rate may make them immediately approved and schedulable.',
        submitted: 'Accounts submitted · {count}', ready: 'Schedulable', stopped: 'Not schedulable',
        rejected: 'Submission rejected. Check the account details and keys before retrying.',
        unknown: 'Submission unconfirmed. Check the account list before retrying to avoid duplicates.',
        checked: 'I checked the list. Continue editing',
      },
    },
  }).t
}
