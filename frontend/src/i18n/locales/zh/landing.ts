export default {
  batchImageGuide: {
    title: '图片批量生成',
    description: '一次提交多条提示词，任务完成后可统一下载图片结果'
  },
  // Home Page
  home: {
    title: '首页',
    login: '登录',
    viewDocs: '查看文档',
    docs: '文档',
    dashboard: '控制台',
    footer: { allRightsReserved: '保留所有权利。' },
    goToDashboard: '进入控制台',
    heroTitle: '一个 API，\n接入多种模型',
    heroText: '用 Claude Code 写代码，或用 OpenAI SDK 给应用添加 AI 对话。',
    models: '模型和价格',
    guide: '接入指南',
    examples: '首次接入',
    createKey: '在控制台创建 API 密钥。',
    copySample: '选择你用的工具，复制示例代码。',
    replaceKey: '把 YOUR_API_KEY 换成你的密钥。',
    copyEndpoint: '复制地址',
    copyCode: '复制代码',
    copied: '已复制',
    visoraHint: '在浏览器里生成图片'
  },
  authEntry: {
    moreLogin: '其他登录方式',
    moreRegistration: '其他注册方式',
    optionalCodes: '邀请码或优惠码',
    registeredEmail: '注册邮箱',
    editEmail: '更换邮箱',
    checkEmail: '请查收邮件',
    resetSent: '如果 {email} 已注册，你会收到重置链接。找不到邮件时，请检查垃圾邮件。',
    invalidLink: '重置链接已失效',
    requestLink: '重新获取链接'
  },

  // Key Usage Query Page
  keyUsage: {
    title: 'API 密钥用量',
    placeholder: '输入 API 密钥',
    query: '查询',
    querying: '查询中...',
    privacyNote: '密钥只用于本次查询，本页不会保存。',
    dateRange: '模型统计范围',
    dateRangeToday: '今日',
    dateRange7d: '7 天',
    dateRange30d: '30 天',
    dateRange90d: '90 天',
    dateRangeCustom: '自定义',
    apply: '应用',
    used: '已使用',
    detailInfo: '详细信息',
    tokenStats: 'Token 统计',
    dailyDetail: '按日明细',
    modelStats: '模型用量统计',
    // Table headers
    date: '日期',
    model: '模型',
    requests: '请求数',
    inputTokens: '输入 Tokens',
    outputTokens: '输出 Tokens',
    cacheCreationTokens: '缓存创建',
    cacheReadTokens: '缓存读取',
    cacheWriteTokens: '缓存写入',
    totalTokens: '总 Tokens',
    cost: '费用',
    // Status
    quotaMode: '密钥限额',
    walletBalance: '钱包余额',
    // Ring card titles
    totalQuota: '累计额度',
    limit5h: '5 小时限额',
    keyDailyQuota: '每日额度（北京时间 00:00 重置）',
    limitDaily: '日限额',
    limit7d: '7 天限额',
    limitWeekly: '周限额',
    limitMonthly: '月限额',
    // Detail rows
    remainingQuota: '剩余额度',
    expiresAt: '过期时间',
    todayExpires: '(今日到期)',
    daysLeft: '({days} 天)',
    usedQuota: '已用额度',
    resetNow: '即将重置',
    subscriptionType: '订阅类型',
    billingType: '计费方式',
    subscriptionExpires: '订阅到期',
    // Usage stat cells
    todayRequests: '今日请求',
    todayInputTokens: '今日输入',
    todayOutputTokens: '今日输出',
    todayTokens: '今日 Tokens',
    todayCacheCreation: '今日缓存创建',
    todayCacheRead: '今日缓存读取',
    todayCost: '今日费用',
    rpmTpm: 'RPM / TPM',
    totalRequests: '累计请求',
    totalInputTokens: '累计输入',
    totalOutputTokens: '累计输出',
    totalTokensLabel: '累计 Tokens',
    totalCacheCreation: '累计缓存创建',
    totalCacheRead: '累计缓存读取',
    totalCost: '累计费用',
    avgDuration: '平均耗时',
    // Messages
    enterApiKey: '请输入 API 密钥',
    querySuccess: '查询成功',
    queryFailed: '查询失败',
    queryFailedRetry: '查询失败，请稍后重试',
    noDailyUsage: '暂无按日用量数据',
    showKey: '显示密钥',
    hideKey: '隐藏密钥',
    invalidRange: '请填写起止日期，结束日期不能早于开始日期。',
    noModelUsage: '这段时间没有返回模型用量',
    dailyUnavailable: '按日明细暂时无法读取。',
  },

  // Setup Wizard
  setup: {
    bootstrapToken: '安装令牌',
    bootstrapTokenHint: '服务器启动日志里有，也可能是管理员配置的 SETUP_TOKEN。',
    title: '安装',
    database: {
      title: '数据库',
      host: '主机',
      port: '端口',
      username: '用户名',
      password: '密码',
      databaseName: '数据库名称',
      sslMode: 'SSL 模式',
      ssl: {
        disable: '禁用',
        require: '要求',
        verifyCa: '验证 CA',
        verifyFull: '完全验证'
      }
    },
    redis: {
      title: 'Redis',
      host: '主机',
      port: '端口',
      username: '用户名',
      password: '密码',
      database: '数据库编号',
      enableTls: '启用 TLS',
      enableTlsHint: '使用公共 CA 证书'
    },
    admin: {
      title: '管理员',
      email: '邮箱',
      password: '密码',
      confirmPassword: '确认密码',
      passwordHint: '至少 8 个字符',
      passwordMismatch: '两次密码不一致'
    },
    ready: {
      title: '确认并安装',
      database: '数据库',
      adminEmail: '管理员邮箱'
    },
    status: {
      connectionFailed: '连接失败',
      installFailed: '安装失败',
      testing: '正在测试',
      testConnection: '测试并继续',
      installing: '正在安装',
      completeInstallation: '安装',
      completed: '安装完成',
      redirecting: '正在打开登录页',
      restarting: '服务正在重启',
      timeout: '重启比预期久，刷新页面再看看。'
    }
  },

  // Common
}
