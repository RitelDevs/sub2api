export default {
  batchImageGuide: {
    title: '圖片批量生成',
    description: '一次提交多條提示詞，任務完成後可統一下載圖片結果'
  },
  // Home Page
  home: {
    title: '首頁',
    login: '登入',
    viewDocs: '查看文檔',
    docs: '文檔',
    dashboard: '控制枱',
    footer: { allRightsReserved: '保留所有權利。' },
    goToDashboard: '進入控制台',
    heroTitle: '一個 API，\n接入多種模型',
    heroText: '用 Claude Code 寫程式，或用 OpenAI SDK 為應用程式加入 AI 對話。',
    models: '模型和價格',
    guide: '接入指南',
    examples: '首次接入',
    createKey: '在控制台建立 API 金鑰。',
    copySample: '選擇你使用的工具，複製範例程式碼。',
    replaceKey: '把 YOUR_API_KEY 換成你的金鑰。',
    copyEndpoint: '複製網址',
    copyCode: '複製程式碼',
    copied: '已複製',
    visoraHint: '在瀏覽器中生成圖片'
  },
  authEntry: {
    moreLogin: '其他登入方式',
    moreRegistration: '其他註冊方式',
    optionalCodes: '邀請碼或優惠碼',
    registeredEmail: '註冊電郵地址',
    editEmail: '更改電郵地址',
    checkEmail: '請查收電郵',
    resetSent: '如果 {email} 已註冊，你會收到重設密碼的連結。找不到電郵時，請檢查垃圾郵件。',
    invalidLink: '重設密碼連結已失效',
    requestLink: '重新取得連結'
  },

  // Key Usage Query Page
  keyUsage: {
    title: 'API 密鑰用量',
    placeholder: '輸入 API 密鑰',
    query: '查詢',
    querying: '查詢中...',
    privacyNote: '密鑰只用於本次查詢，本頁不會儲存。',
    dateRange: '模型統計範圍',
    dateRangeToday: '今日',
    dateRange7d: '7 天',
    dateRange30d: '30 天',
    dateRange90d: '90 天',
    dateRangeCustom: '自定義',
    apply: '應用',
    used: '已使用',
    detailInfo: '詳細資訊',
    tokenStats: 'Token 統計',
    dailyDetail: '按日明細',
    modelStats: '模型用量統計',
    // Table headers
    date: '日期',
    model: '模型',
    requests: '請求數',
    inputTokens: '輸入 Tokens',
    outputTokens: '輸出 Tokens',
    cacheCreationTokens: '快取建立',
    cacheReadTokens: '快取讀取',
    cacheWriteTokens: '快取寫入',
    totalTokens: '總 Tokens',
    cost: '費用',
    // Status
    quotaMode: '密鑰限額',
    walletBalance: '錢包餘額',
    // Ring card titles
    totalQuota: '累計額度',
    limit5h: '5 小時限額',
    keyDailyQuota: '每日額度（北京時間 00:00 重置）',
    limitDaily: '日限額',
    limit7d: '7 天限額',
    limitWeekly: '周限額',
    limitMonthly: '月限額',
    // Detail rows
    remainingQuota: '剩餘額度',
    expiresAt: '過期時間',
    todayExpires: '(今日到期)',
    daysLeft: '({days} 天)',
    usedQuota: '已用額度',
    resetNow: '即將重置',
    subscriptionType: '訂閱類型',
    billingType: '計費方式',
    subscriptionExpires: '訂閱到期',
    // Usage stat cells
    todayRequests: '今日請求',
    todayInputTokens: '今日輸入',
    todayOutputTokens: '今日輸出',
    todayTokens: '今日 Tokens',
    todayCacheCreation: '今日快取建立',
    todayCacheRead: '今日快取讀取',
    todayCost: '今日費用',
    rpmTpm: 'RPM / TPM',
    totalRequests: '累計請求',
    totalInputTokens: '累計輸入',
    totalOutputTokens: '累計輸出',
    totalTokensLabel: '累計 Tokens',
    totalCacheCreation: '累計快取建立',
    totalCacheRead: '累計快取讀取',
    totalCost: '累計費用',
    avgDuration: '平均耗時',
    // Messages
    enterApiKey: '請輸入 API 密鑰',
    querySuccess: '查詢成功',
    queryFailed: '查詢失敗',
    queryFailedRetry: '查詢失敗，請稍後重試',
    noDailyUsage: '暫無按日用量數據',
    showKey: '顯示密鑰',
    hideKey: '隱藏密鑰',
    invalidRange: '請填寫起止日期，結束日期不得早於開始日期。',
    noModelUsage: '這段時間未有傳回模型用量',
    dailyUnavailable: '暫時無法讀取每日明細。',
  },

  // Setup Wizard
  setup: {
    bootstrapToken: '安裝權杖',
    bootstrapTokenHint: '伺服器啟動記錄裏有，也可能是管理員設定的 SETUP_TOKEN。',
    title: '安裝',
    database: {
      title: '數據庫',
      host: '主機',
      port: '端口',
      username: '用戶名',
      password: '密碼',
      databaseName: '數據庫名稱',
      sslMode: 'SSL 模式',
      ssl: {
        disable: '禁用',
        require: '要求',
        verifyCa: '驗證 CA',
        verifyFull: '完全驗證'
      }
    },
    redis: {
      title: 'Redis',
      host: '主機',
      port: '端口',
      username: '用戶名',
      password: '密碼',
      database: '數據庫編號',
      enableTls: '啟用 TLS',
      enableTlsHint: '使用公共 CA 證書'
    },
    admin: {
      title: '管理員',
      email: '電郵',
      password: '密碼',
      confirmPassword: '確認密碼',
      passwordHint: '至少 8 個字符',
      passwordMismatch: '兩次密碼不一致'
    },
    ready: {
      title: '確認並安裝',
      database: '數據庫',
      adminEmail: '管理員電郵'
    },
    status: {
      connectionFailed: '連接失敗',
      installFailed: '安裝失敗',
      testing: '正在測試',
      testConnection: '測試並繼續',
      installing: '正在安裝',
      completeInstallation: '安裝',
      completed: '安裝完成',
      redirecting: '正在打開登入頁',
      restarting: '服務正在重啟',
      timeout: '重啟比預期久，重新整理頁面再看看。'
    }
  },

  // Common
}
