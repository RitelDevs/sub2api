import { NEW_FEATURE_NOTICES } from './newFeatureNotices'

export const SMART_OPS_GROUP = { path: '/admin/smart-ops', label: 'accountOps.smartTitle' } as const

// In settings order. Keep translation keys here so each consumer follows locale changes.
const configurable = {
  lottery: { path: '/admin/lottery', label: 'lottery.adminTitle' },
  autoConfig: { path: '/admin/auto-config', label: 'autoConfig.title', noticeId: NEW_FEATURE_NOTICES.oauthInitialModelSelection },
  priorityScheduling: { path: '/admin/priority-scheduling', label: 'priorityScheduling.title' },
  qqBot: { path: '/admin/qqbot/overview', label: 'qqbot.title', noticeId: NEW_FEATURE_NOTICES.qqCommunity },
  channelConfig: { path: '/admin/channel-config', label: 'channelConfig.title', noticeId: NEW_FEATURE_NOTICES.channelConfig },
  accountQuality: { path: '/admin/account-quality', label: 'qualityOps.title', noticeId: NEW_FEATURE_NOTICES.qualityRetestRest },
  controlledExperiments: { path: '/admin/controlled-experiments', label: 'controlledExperiments.title' },
  tokenGuardV2: { path: '/admin/token-guard-v2', label: 'tokenGuardV2.title' },
  pelicanTests: { path: '/admin/pelican-tests', label: 'pelicanTests.title' },
  groupCacheTests: { path: '/admin/group-cache-tests', label: 'admin.groupCacheTest.title' },
  requestCaptures: { path: '/admin/request-captures', label: 'admin.requestCapture.title' },
  usageDiscount: { path: '/admin/usage-discount', label: 'usageDiscount.title', noticeId: NEW_FEATURE_NOTICES.usageDiscountPreview },
  loadBalancer: { path: '/admin/load-balancer', label: 'loadBalancer.title' },
  collaboration: { path: '/admin/collaboration', label: 'companySites.adminTitle' },
  oauthApps: { path: '/admin/oauth-apps', label: 'apps.title' },
} as const

export const SMART_OPS_MENU_ITEMS = Object.freeze(
  Object.values(configurable).map(({ path, label }) => ({ path, label } as const)),
)

export const SMART_OPS = {
  ...configurable,
  // AI operations has no settings toggle. The three panel redirects are local tabs only.
  aiOps: { path: '/admin/ai-ops', label: 'aiOps.title', noticeId: NEW_FEATURE_NOTICES.aiOpsCodex },
  channelOperations: { path: '/admin/channel-operations', label: 'channelOps.title', noticeId: NEW_FEATURE_NOTICES.matureProviders },
  profitOperations: { path: '/admin/profit-operations', label: 'profitOps.title', noticeId: NEW_FEATURE_NOTICES.providerProfit },
  accountOps: { path: '/admin/account-ops', label: 'accountOps.title' },
} as const

// Used only when no visibility preferences are saved; an explicit [] shows all entries.
export const DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS: readonly string[] = [
  configurable.lottery.path,
  configurable.qqBot.path,
  configurable.controlledExperiments.path,
  configurable.groupCacheTests.path,
  configurable.requestCaptures.path,
  configurable.oauthApps.path,
]
