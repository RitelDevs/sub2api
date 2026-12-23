export default {
  batchImageGuide: {
    title: 'Batch Image Generation',
    description: 'Submit multiple prompts in one job and download the generated images when complete'
  },
  // Home Page
  home: {
    title: 'Home',
    copyCode: 'Copy code',
    examples: 'Connection examples',
    copyEndpoint: 'Copy API endpoint',
    viewDocs: 'View Documentation',
    docs: 'Docs',
    dashboard: 'Dashboard',
    login: 'Login',
    getStarted: 'Get Started',
    goToDashboard: 'Go to Dashboard',
    heroTitle: 'One key.\nEvery model.',
    heroText: 'Point your tools at an endpoint they already know. Switch models whenever you like.',
    seeModels: 'See models',
    devTitle: 'Change one URL.\nThat’s it.',
    devText: 'Manage keys, quotas and usage in one console.',
    models: 'Models and prices',
    modelsHint: 'Unit prices and the groups that serve each model.',
    transit: 'Public transit',
    transitHint: 'See who rides and how far.',
    visoraHint: 'A workspace for making images.',
    guide: 'Setup guide',
    guideHint: 'Install a client and connect the API.',
    closing: 'Ready when you are.',
    copy: 'Copy',
    copied: 'Copied',
    footer: { allRightsReserved: 'All rights reserved.' }
  },

  // Key Usage Query Page
  keyUsage: {
    title: 'API key usage',
    placeholder: 'Enter an API key',
    query: 'Query',
    querying: 'Querying...',
    privacyNote: 'This page sends the key for this query only and does not save it.',
    dateRange: 'Model usage period',
    dateRangeToday: 'Today',
    dateRange7d: '7 Days',
    dateRange30d: '30 Days',
    dateRange90d: '90 Days',
    dateRangeCustom: 'Custom',
    apply: 'Apply',
    used: 'Used',
    detailInfo: 'Detail Information',
    tokenStats: 'Token Statistics',
    dailyDetail: 'Daily Detail',
    modelStats: 'Model Usage Statistics',
    // Table headers
    date: 'Date',
    model: 'Model',
    requests: 'Requests',
    inputTokens: 'Input Tokens',
    outputTokens: 'Output Tokens',
    cacheCreationTokens: 'Cache Creation',
    cacheReadTokens: 'Cache Read',
    cacheWriteTokens: 'Cache Write',
    totalTokens: 'Total Tokens',
    cost: 'Cost',
    // Status
    quotaMode: 'Key limits',
    walletBalance: 'Wallet Balance',
    // Ring card titles
    totalQuota: 'Total Quota',
    limit5h: '5-Hour Limit',
    limitDaily: 'Daily Limit',
    limit7d: '7-Day Limit',
    limitWeekly: 'Weekly Limit',
    limitMonthly: 'Monthly Limit',
    // Detail rows
    remainingQuota: 'Remaining Quota',
    expiresAt: 'Expires At',
    todayExpires: '(expires today)',
    daysLeft: '({days} days)',
    usedQuota: 'Used Quota',
    resetNow: 'Resetting soon',
    subscriptionType: 'Subscription Type',
    billingType: 'Billing Type',
    subscriptionExpires: 'Subscription Expires',
    // Usage stat cells
    todayRequests: 'Today Requests',
    todayInputTokens: 'Today Input',
    todayOutputTokens: 'Today Output',
    todayTokens: 'Today Tokens',
    todayCacheCreation: 'Today Cache Creation',
    todayCacheRead: 'Today Cache Read',
    todayCost: 'Today Cost',
    rpmTpm: 'RPM / TPM',
    totalRequests: 'Total Requests',
    totalInputTokens: 'Total Input',
    totalOutputTokens: 'Total Output',
    totalTokensLabel: 'Total Tokens',
    totalCacheCreation: 'Total Cache Creation',
    totalCacheRead: 'Total Cache Read',
    totalCost: 'Total Cost',
    avgDuration: 'Avg Duration',
    // Messages
    enterApiKey: 'Enter an API key',
    querySuccess: 'Query successful',
    queryFailed: 'Query failed',
    queryFailedRetry: 'Query failed, please try again later',
    noDailyUsage: 'No daily usage data',
    showKey: 'Show API key',
    hideKey: 'Hide API key',
    invalidRange: 'Enter both dates. The end date must be on or after the start date.',
    noModelUsage: 'No model usage returned for this period',
    dailyUnavailable: 'Daily usage is unavailable.',
  },

  // Setup Wizard
  setup: {
    bootstrapToken: 'Setup token',
    bootstrapTokenHint: 'Find it in the server startup log, or use the SETUP_TOKEN your administrator configured.',
    title: 'Set up',
    database: {
      title: 'Database',
      host: 'Host',
      port: 'Port',
      username: 'Username',
      password: 'Password',
      databaseName: 'Database Name',
      sslMode: 'SSL Mode',
      ssl: {
        disable: 'Disable',
        require: 'Require',
        verifyCa: 'Verify CA',
        verifyFull: 'Verify Full'
      }
    },
    redis: {
      title: 'Redis',
      host: 'Host',
      port: 'Port',
      username: 'Username',
      password: 'Password',
      database: 'Database number',
      enableTls: 'Enable TLS',
      enableTlsHint: 'Uses public CA certificates'
    },
    admin: {
      title: 'Administrator',
      email: 'Email',
      password: 'Password',
      confirmPassword: 'Confirm Password',
      passwordHint: 'At least 8 characters',
      passwordMismatch: 'Passwords do not match'
    },
    ready: {
      title: 'Review and install',
      database: 'Database',
      adminEmail: 'Admin Email'
    },
    status: {
      connectionFailed: 'Connection failed',
      installFailed: 'Installation failed',
      testing: 'Testing',
      testConnection: 'Test and continue',
      installing: 'Installing',
      completeInstallation: 'Install',
      completed: 'Installed',
      redirecting: 'Opening the login page',
      restarting: 'The service is restarting',
      timeout: 'The restart is taking longer than expected. Refresh the page to check again.'
    }
  },

  // Common
}
