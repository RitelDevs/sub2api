export default {

  // Subscription Progress (Header component)
  subscriptionProgress: {
    title: '我的订阅',
    viewDetails: '查看订阅详情',
    activeCount: '{count} 个有效订阅',
    daily: '每日',
    weekly: '每周',
    monthly: '每月',
    daysRemaining: '剩余 {days} 天',
    expired: '已过期',
    expiresToday: '今天到期',
    expiresTomorrow: '明天到期',
    viewAll: '查看全部订阅',
    noSubscriptions: '暂无有效订阅',
    unlimited: '无限制'
  },

  // Version Badge
  version: {
    checkingStatus: '正在核对安装状态…',
    checkStatus: '核对状态',
    pendingRestart: '服务待重启',
    outcomeUnknown: '安装结果未知',
    unknownHint: '请求可能仍在执行，请先核对状态。若服务端无法确认结果，请管理员核查服务后再操作。',
    restartAccepted: '重启请求已受理，尚未确认服务重启成功。请刷新页面核对。',
    restartUnknown: '重启结果未知，请先核查服务，勿重复发送重启请求。',
    restartFailed: '重启请求失败：',
    reloadPage: '刷新页面',

    currentVersion: '当前版本',
    latestVersion: '最新版本',
    upToDate: '已是最新版本',
    updateAvailable: '有新版本可用！',
    releaseNotes: '更新日志',
    noReleaseNotes: '暂无更新日志',
    viewUpdate: '查看更新',
    viewRelease: '查看发布',
    viewChangelog: '查看更新日志',
    refresh: '刷新',
    sourceMode: '源码构建',
    sourceModeHint: '源码构建请使用 git pull 更新',
    updateNow: '立即更新',
    updating: '正在更新...',
    updateComplete: '更新完成',
    updateFailed: '更新失败',
    restartRequired: '请重启服务以应用更新',
    restartNow: '立即重启',
    restarting: '正在重启...',
    retry: '重试',
    rollback: '版本回退',
    rollbackSelectVersion: '选择要回退到的版本（近 3 个版本）',
    rollbackConfirm: '回退到 {version}',
    rollbackWarning: '回退将下载所选版本并替换当前程序，完成后需重启服务',
    rollingBack: '正在回退...',
    rollbackComplete: '回退完成',
    rollbackFailed: '回退失败',
    manualRollbackCommand: '手动回退方式',
    copyCommand: '复制',
    copied: '已复制',
    noRollbackVersions: '暂无可回退的版本',
    loadVersionsFailed: '获取版本列表失败',
    rollbackSourceHint: '源码构建不支持在线回退',
    deployScript: '脚本部署',
    deployDocker: 'Docker',
    dockerEditCompose: '修改 docker-compose.yml 中的镜像版本',
    dockerRecreate: '重新创建容器'
  },

  // Recharge / Subscription Page
  purchase: {
    title: '充值/订阅',
    description: '在线充值或订阅',
    rechargeDescription: '在线充值',
    subscriptionDescription: '在线订阅',
    openInNewTab: '新窗口打开',
    notEnabledTitle: '该功能未开启',
    notEnabledDesc: '充值与订阅暂未开放。',
    notConfiguredTitle: '充值/订阅链接未配置',
    notConfiguredDesc: '充值与订阅暂时无法使用，请稍后重试。'
  },

  // Custom Page (iframe embed)
  customPage: {
    title: '自定义页面',
    openInNewTab: '新窗口打开',
    notFoundTitle: '页面不存在',
    notFoundDesc: '该自定义页面不存在或已被删除。',
    notConfiguredTitle: '页面链接未配置',
    notConfiguredDesc: '该自定义页面的 URL 未正确配置。',
    tableOfContents: '目录',
    copyCode: '复制',
    copiedCode: '已复制',
    copyCodeFailed: '失败'
  },

  // Announcements Page
  announcements: {
    title: '公告',
    description: '查看系统公告',
    unreadOnly: '仅显示未读',
    markRead: '标记已读',
    markAllRead: '全部已读',
    viewAll: '查看全部公告',
    markedAsRead: '已标记为已读',
    allMarkedAsRead: '所有公告已标记为已读',
    newCount: '有 {count} 条新公告',
    readAt: '已读时间',
    read: '已读',
    unread: '未读',
    startsAt: '开始时间',
    endsAt: '结束时间',
    empty: '暂无公告',
    emptyUnread: '暂无未读公告',
    total: '条公告',
    emptyDescription: '暂时没有任何系统公告',
    readStatus: '您已阅读此公告',
    markReadHint: '点击"已读"标记此公告'
  },

  // User Subscriptions Page
  userSubscriptions: {
    title: '我的订阅',
    description: '查看您的订阅计划和用量',
    noActiveSubscriptions: '暂无有效订阅',
    noActiveSubscriptionsDesc: '您没有任何有效订阅。请联系管理员获取订阅。',
    failedToLoad: '加载订阅失败',
    status: {
      active: '有效',
      expired: '已过期',
      revoked: '已撤销'
    },
    usage: '用量',
    expires: '到期时间',
    noExpiration: '无到期时间',
    unlimited: '无限制',
    unlimitedDesc: '该订阅无用量限制',
    daily: '每日',
    weekly: '每周',
    monthly: '每月',
    daysRemaining: '剩余 {days} 天',
    expiresOn: '{date} 到期',
    resetIn: '{time} 后重置',
    quotaEndsIn: '额度将在 {time} 后结束',
    windowNotActive: '等待首次使用',
    usageOf: '已用 {used} / {limit}'
  }
}
