export default {
  batchImageGuide: {
    title: 'Batch Image Generation',
    description: 'Submit multiple prompts in one job and download the generated images when complete'
  },
  // Home Page
  home: {
    title: 'Home',
    login: 'Sign in',
    viewDocs: 'View Documentation',
    docs: 'Docs',
    dashboard: 'Dashboard',
    footer: { allRightsReserved: 'All rights reserved.' },
    goToDashboard: 'Open dashboard',
    heroTitle: 'One API,\nmany models',
    heroText: 'Write code with Claude Code or add AI chat to your app with the OpenAI SDK.',
    models: 'Models & pricing',
    guide: 'Setup guide',
    examples: 'Get connected',
    createKey: 'Create an API key in the dashboard.',
    copySample: 'Pick a tool and copy the code.',
    replaceKey: 'Replace YOUR_API_KEY with your key.',
    copyEndpoint: 'Copy URL',
    copyCode: 'Copy code',
    copied: 'Copied',
    visoraHint: 'Create images online'
  },
  authEntry: {
    moreLogin: 'More sign-in options',
    moreRegistration: 'More signup options',
    optionalCodes: 'Invite or promo code',
    registeredEmail: 'Account email',
    editEmail: 'Change email',
    checkEmail: 'Check your email',
    resetSent: 'If {email} is registered, you’ll receive a reset link. Check your spam folder if it hasn’t arrived.',
    invalidLink: 'This reset link is invalid or expired',
    requestLink: 'Request a new link'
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
    totalQuota: 'Cumulative Quota',
    limit5h: '5-Hour Limit',
    keyDailyQuota: 'Daily quota (resets at 00:00 Beijing time)',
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
