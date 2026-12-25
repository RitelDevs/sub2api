import navigation from './navigation'

export default {
  releaseAction: '解除并清零',
  title: navigation.securityRecords.title, restricted: '模型请求受限', unrestricted: '模型请求正常',
  loginUnaffected: '登录和账号设置不受影响。',
  observation: '观察中，只记录不处罚。',
until: '解除时间', session: '会话', count: '累计',
  showPrompt: '查看提示词', hidePrompt: '收起', empty: '暂无安全记录', loadFailed: '没能读取安全记录，请刷新重试。', saveFailed: '保存失败。配置可能已被别人更新，请刷新后重试。', saved: '处罚策略已保存',
  policyTitle: '请求处罚', enabled: '启用', observeOnly: '只观察，不处罚', masterOff: '风控总开关已关闭，这里的设置暂不生效。',
  policy: '处罚方式', sessionPolicy: '按会话累计，到阈值后拒绝该会话', userPolicy: '按用户累计，到阈值后拒绝全部请求', tieredPolicy: '先转到受限分组，到阈值后拒绝该会话',
  threshold: '阈值（次）', window: '统计窗口（小时）', duration: '处罚时长（小时）', targetGroup: '受限分组',
  routeHint: '受限分组必须已绑定到用户的密钥，且有可用余额或订阅；不可用时直接拒绝。',
  allGroups: '统计所有分组', exempt: '豁免的用户 ID',
  releaseUser: '用户 ID', releaseReason: '原因', release: '解除限制', releaseConfirm: '解除该用户所有会话和用户级请求处罚，并保留历史记录？', released: '已解除请求处罚；历史记录已保留',
  scopes: { session: '会话级', user: '用户全部请求', request: '仅当次请求（缺少会话标识）' },
  actions: { block: '拒绝请求', route: '转入受限分组', record: '尚未达到阈值', observe: '仅观察', none: '未受限' },
}
