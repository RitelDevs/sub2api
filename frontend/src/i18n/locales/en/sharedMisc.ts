export default {

  // Subscription Progress (Header component)
  subscriptionProgress: {
    title: 'My Subscriptions',
    viewDetails: 'View subscription details',
    activeCount: '{count} active subscription(s)',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    daysRemaining: '{days} days left',
    expired: 'Expired',
    expiresToday: 'Expires today',
    expiresTomorrow: 'Expires tomorrow',
    viewAll: 'View all subscriptions',
    noSubscriptions: 'No active subscriptions',
    unlimited: 'Unlimited'
  },

  // Version Badge
  version: {
    checkingStatus: 'Checking installation status...',
    checkStatus: 'Check status',
    pendingRestart: 'Service restart required',
    outcomeUnknown: 'Installation outcome unknown',
    unknownHint: 'The request may still be running. Check status before trying again. If the server cannot confirm the result, ask an administrator to verify the service.',
    restartAccepted: 'Restart request accepted. This does not confirm the service has restarted. Reload the page to check.',
    restartUnknown: 'Restart outcome unknown. Check the service before sending another restart request.',
    restartFailed: 'Restart request failed:',
    reloadPage: 'Reload page',

    currentVersion: 'Current Version',
    latestVersion: 'Latest Version',
    upToDate: "You're running the latest version.",
    updateAvailable: 'A new version is available!',
    releaseNotes: 'Release Notes',
    noReleaseNotes: 'No release notes',
    viewUpdate: 'View Update',
    viewRelease: 'View Release',
    viewChangelog: 'View Changelog',
    refresh: 'Refresh',
    sourceMode: 'Source Build',
    sourceModeHint: 'Source build, use git pull to update',
    updateNow: 'Update Now',
    updating: 'Updating...',
    updateComplete: 'Update Complete',
    updateFailed: 'Update Failed',
    restartRequired: 'Please restart the service to apply the update',
    restartNow: 'Restart Now',
    restarting: 'Restarting...',
    retry: 'Retry',
    rollback: 'Version Rollback',
    rollbackSelectVersion: 'Select a version to roll back to (last 3 versions)',
    rollbackConfirm: 'Roll back to {version}',
    rollbackWarning:
      'Rollback downloads the selected version and replaces the current binary. A service restart is required afterwards.',
    rollingBack: 'Rolling back...',
    rollbackComplete: 'Rollback Complete',
    rollbackFailed: 'Rollback Failed',
    manualRollbackCommand: 'Manual rollback',
    copyCommand: 'Copy',
    copied: 'Copied',
    noRollbackVersions: 'No versions available for rollback',
    loadVersionsFailed: 'Failed to load versions',
    rollbackSourceHint: 'Online rollback is not available for source builds',
    deployScript: 'Script',
    deployDocker: 'Docker',
    dockerEditCompose: 'Edit the image tag in docker-compose.yml',
    dockerRecreate: 'Recreate the container'
  },

  // Recharge / Subscription Page
  purchase: {
    title: 'Recharge / Subscription',
    description: 'Top up or subscribe',
    rechargeDescription: 'Top up your balance',
    subscriptionDescription: 'Subscribe',
    openInNewTab: 'Open in new tab',
    notEnabledTitle: 'Feature not enabled',
    notEnabledDesc: 'Recharge and subscriptions are currently unavailable.',
    notConfiguredTitle: 'Recharge / Subscription URL not configured',
    notConfiguredDesc:
      'Recharge and subscriptions are temporarily unavailable. Please try again later.'
  },

  // Custom Page (iframe embed)
  customPage: {
    title: 'Custom Page',
    openInNewTab: 'Open in new tab',
    notFoundTitle: 'Page not found',
    notFoundDesc: 'This custom page does not exist or has been removed.',
    notConfiguredTitle: 'Page URL not configured',
    notConfiguredDesc: 'Recharge and subscriptions are temporarily unavailable. Please try again later.',
    tableOfContents: 'Contents',
    copyCode: 'Copy',
    copiedCode: 'Copied',
    copyCodeFailed: 'Failed'
  },

  // Announcements Page
  announcements: {
    title: 'Announcements',
    description: 'View system announcements',
    unreadOnly: 'Show unread only',
    markRead: 'Mark as read',
    markAllRead: 'Mark all as read',
    viewAll: 'View all announcements',
    markedAsRead: 'Marked as read',
    allMarkedAsRead: 'All announcements marked as read',
    newCount: '{count} new announcement | {count} new announcements',
    readAt: 'Read at',
    read: 'Read',
    unread: 'Unread',
    startsAt: 'Starts at',
    endsAt: 'Ends at',
    empty: 'No announcements',
    emptyUnread: 'No unread announcements',
    total: 'announcements',
    emptyDescription: 'There are no system announcements at this time',
    readStatus: 'You have read this announcement',
    markReadHint: 'Click "Mark as read" to mark this announcement'
  },

  // User Subscriptions Page
  userSubscriptions: {
    title: 'My Subscriptions',
    description: 'View your subscription plans and usage',
    noActiveSubscriptions: 'No Active Subscriptions',
    noActiveSubscriptionsDesc:
      "You don't have any active subscriptions. Contact administrator to get one.",
    failedToLoad: 'Failed to load subscriptions',
    status: {
      active: 'Active',
      expired: 'Expired',
      revoked: 'Revoked'
    },
    usage: 'Usage',
    expires: 'Expires',
    noExpiration: 'No expiration',
    unlimited: 'Unlimited',
    unlimitedDesc: 'No usage limits on this subscription',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    daysRemaining: '{days} days remaining',
    expiresOn: 'Expires on {date}',
    resetIn: 'Resets in {time}',
    quotaEndsIn: 'Quota ends in {time}',
    windowNotActive: 'Awaiting first use',
    usageOf: '{used} of {limit}'
  }
}
