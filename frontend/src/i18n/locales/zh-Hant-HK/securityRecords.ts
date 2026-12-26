import navigation from './navigation'

export default {
  releaseAction: '解除並清零',
  title: navigation.securityRecords.title, restricted: '模型請求受限', unrestricted: '模型請求正常',
  loginUnaffected: '登入和帳號設定不受影響。',
  observation: '觀察中，只記錄不處罰。',
until: '解除時間', session: '會話', count: '累計',
  showPrompt: '查看提示詞', hidePrompt: '收起', empty: '暫無安全記錄', loadFailed: '未能讀取安全記錄，請重新整理再試。', saveFailed: '儲存失敗。設定可能已被其他人更新，請重新整理後再試。', saved: '處罰策略已保存',
  policyTitle: '請求處罰', enabled: '啟用', observeOnly: '只觀察，不處罰', masterOff: '風控總開關已關閉，這裡的設定暫不生效。',
  policy: '處罰方式', sessionPolicy: '按會話累計，到門檻後拒絕該會話', userPolicy: '按用戶累計，到門檻後拒絕全部請求', tieredPolicy: '先轉到受限分組，到門檻後拒絕該會話',
  threshold: '門檻（次）', window: '統計範圍（小時）', duration: '處罰時長（小時）', targetGroup: '受限分組',
  routeHint: '受限分組必須已綁定到用戶的密鑰，且有可用餘額或訂閱；不可用時直接拒絕。',
  allGroups: '統計所有分組', exempt: '豁免的用戶 ID',
  releaseUser: '用戶 ID', releaseReason: '原因', release: '解除限制', releaseConfirm: '解除該用戶所有會話和用戶級請求處罰，并保留歷史記錄？', released: '已解除請求處罰；歷史記錄已保留',
  scopes: { session: '會話級', user: '用戶全部請求', request: '僅當次請求（缺少會話標識）' },
  actions: { block: '拒絕請求', route: '轉入受限分組', record: '尚未達到閾值', observe: '僅觀察', none: '未受限' },
}
