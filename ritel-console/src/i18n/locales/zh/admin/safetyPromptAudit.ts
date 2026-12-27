export default {
  safetyPromptAudit: {
    nav: '安全注入审计',
    title: '安全注入审计',
    description: '对 OpenAI OAuth 请求注入固定安全政策，并在模型按本次标识明确拒绝时由宿主拦截、记录可复核事件。',
    records: '命中记录',
    module: '模块设置',
    enabled: '启用安全注入',
    enabledHint: '为支持的 OpenAI OAuth 请求添加固定安全策略。',
    signalEnabled: '启用独立拒绝识别',
    signalHint: '仅限 Responses。模型只返回本次拒绝标识时，系统会替换为统一的拒绝回复并记录事件。',
    retentionDays: '命中事件保留天数',
    retentionHint: '范围 1–90 天，最多保留最近 500 条；到期或容量淘汰后不可恢复。',
    save: '保存设置',
    saving: '保存中…',
    saved: '设置已保存',
    refresh: '刷新',
    loading: '正在读取…',
    loadFailed: '读取安全注入审计失败，请重试。',
    saveFailed: '保存安全注入设置失败，请检查输入后重试。',
    storageReady: '事件持久保存正常 · 当前 {count}/{limit} 条',
    storageWarning: '存储告警：{warning}',
    disabledNotice: '安全注入模块当前关闭；历史事件仍可查看。',
    filters: {
      from: '起始日期（本地时间）',
      to: '结束日期（含当天）',
      search: '搜索事件、请求、模型、用户或摘要',
      all: '全部保留记录',
      today: '今天'
    },
    count: '显示 {shown} / {total} 条。均为模型精确命中，尚未人工确认。',
    badRange: '起始日期不能晚于结束日期。',
    empty: '没有符合条件的记录。',
    table: {
      time: '时间',
      id: '事件编号',
      model: '模型 / 上游账号',
      user: '请求用户',
      summary: '脱敏摘要'
    },
    unknownUser: '未知（宿主未关联）',
    requestId: '请求编号',
    upstreamAccount: '上游账号',
    exportJson: '导出 JSON',
    exportCsv: '导出 CSV',
    noSummary: '无文本摘要',
    scopeNote: '不改变上游安全判定，也不会自动封禁账号。'
  }
}
