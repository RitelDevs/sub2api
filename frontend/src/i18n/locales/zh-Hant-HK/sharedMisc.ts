export default {

  // Subscription Progress (Header component)
  subscriptionProgress: {
    title: '我的訂閱',
    viewDetails: '查看訂閱詳情',
    activeCount: '{count} 個有效訂閱',
    daily: '每日',
    weekly: '每週',
    monthly: '每月',
    daysRemaining: '剩餘 {days} 天',
    expired: '已過期',
    expiresToday: '今天到期',
    expiresTomorrow: '明天到期',
    viewAll: '查看全部訂閱',
    noSubscriptions: '暫無有效訂閱',
    unlimited: '無限制'
  },

  // Version Badge
  version: {
    checkingStatus: '正在核對安裝狀態…',
    checkStatus: '核對狀態',
    pendingRestart: '服務待重啟',
    outcomeUnknown: '安裝結果未知',
    unknownHint: '請求可能仍在執行，請先核對狀態。若伺服器端無法確認結果，請管理員核查伺務後再操作。',
    restartAccepted: '重啟請求已受理，尚未確認服務重啟成功。請重新整理頁面核對。',
    restartUnknown: '重啟結果未知，請先核查伺務，勿重複發送重啟請求。',
    restartFailed: '重啟請求失敗：',
    reloadPage: '重新整理頁面',

    currentVersion: '當前版本',
    latestVersion: '最新版本',
    upToDate: '已是最新版本',
    updateAvailable: '有新版本可用！',
    releaseNotes: '更新日誌',
    noReleaseNotes: '暫無更新日誌',
    viewUpdate: '查看更新',
    viewRelease: '查看發佈',
    viewChangelog: '查看更新日誌',
    refresh: '刷新',
    sourceMode: '源碼構建',
    sourceModeHint: '源碼構建請使用 git pull 更新',
    updateNow: '立即更新',
    updating: '正在更新...',
    updateComplete: '更新完成',
    updateFailed: '更新失敗',
    restartRequired: '請重啟服務以應用更新',
    restartNow: '立即重啟',
    restarting: '正在重啟...',
    retry: '重試',
    rollback: '版本回退',
    rollbackSelectVersion: '選擇要回退到的版本（近 3 個版本）',
    rollbackConfirm: '回退到 {version}',
    rollbackWarning: '回退將下載所選版本並替換當前程序，完成後需重啟服務',
    rollingBack: '正在回退...',
    rollbackComplete: '回退完成',
    rollbackFailed: '回退失敗',
    manualRollbackCommand: '手動回退方式',
    copyCommand: '複製',
    copied: '已複製',
    noRollbackVersions: '暫無可回退的版本',
    loadVersionsFailed: '獲取版本列表失敗',
    rollbackSourceHint: '源碼構建不支持在線回退',
    deployScript: '腳本部署',
    deployDocker: 'Docker',
    dockerEditCompose: '修改 docker-compose.yml 中的鏡像版本',
    dockerRecreate: '重新建立容器'
  },

  // Recharge / Subscription Page
  purchase: {
    title: '充值/訂閱',
    description: '在線充值或訂閱',
    rechargeDescription: '在線充值',
    subscriptionDescription: '在線訂閱',
    openInNewTab: '新窗口打開',
    notEnabledTitle: '該功能未開啟',
    notEnabledDesc: '充值與訂閱暫未開放。',
    notConfiguredTitle: '充值/訂閱連結未配置',
    notConfiguredDesc: '充值與訂閱暫時無法使用，請稍後重試。'
  },

  // Custom Page (iframe embed)
  customPage: {
    title: '自定義頁面',
    openInNewTab: '新窗口打開',
    notFoundTitle: '頁面不存在',
    notFoundDesc: '該自定義頁面不存在或已被刪除。',
    notConfiguredTitle: '頁面連結未配置',
    notConfiguredDesc: '該自定義頁面的 URL 未正確配置。',
    tableOfContents: '目錄',
    copyCode: '複製',
    copiedCode: '已複製',
    copyCodeFailed: '失敗'
  },

  // Announcements Page
  announcements: {
    title: '公告',
    description: '查看系統公告',
    unreadOnly: '僅顯示未讀',
    markRead: '標記已讀',
    markAllRead: '全部已讀',
    viewAll: '查看全部公告',
    markedAsRead: '已標記為已讀',
    allMarkedAsRead: '所有公告已標記為已讀',
    newCount: '有 {count} 條新公告',
    readAt: '已讀時間',
    read: '已讀',
    unread: '未讀',
    startsAt: '開始時間',
    endsAt: '結束時間',
    empty: '暫無公告',
    emptyUnread: '暫無未讀公告',
    total: '條公告',
    emptyDescription: '暫時沒有任何系統公告',
    readStatus: '您已閱讀此公告',
    markReadHint: '點擊"已讀"標記此公告'
  },

  // User Subscriptions Page
  userSubscriptions: {
    title: '我的訂閱',
    description: '查看您的訂閱計劃和用量',
    noActiveSubscriptions: '暫無有效訂閱',
    noActiveSubscriptionsDesc: '您沒有任何有效訂閱。請聯繫管理員獲取訂閱。',
    failedToLoad: '載入訂閱失敗',
    status: {
      active: '有效',
      expired: '已過期',
      revoked: '已撤銷'
    },
    usage: '用量',
    expires: '到期時間',
    noExpiration: '無到期時間',
    unlimited: '無限制',
    unlimitedDesc: '該訂閱無用量限制',
    daily: '每日',
    weekly: '每週',
    monthly: '每月',
    daysRemaining: '剩餘 {days} 天',
    expiresOn: '{date} 到期',
    resetIn: '{time} 後重置',
    quotaEndsIn: '額度將在 {time} 後結束',
    windowNotActive: '等待首次使用',
    usageOf: '已用 {used} / {limit}'
  }
}
