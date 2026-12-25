import { filterSmartOpsSidebar } from '@/utils/smartOpsSidebar'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { getCustomMenuLabel } from '@/utils/customMenu'
import { centralAccountEnabled } from '@/utils/accountConfig'
import { computed, inject, provide, watch, type ComputedRef, type InjectionKey } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAdminSettingsStore, useAppStore, useAuthStore, useSupportTicketStore } from '@/stores'
import { FeatureFlags, makeSidebarFlag } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'
import { useMerchantTestPaymentAccess } from '@/composables/useMerchantTestPaymentAccess'
import {
  arrangeConsoleSections, consoleNavigationText, consoleSearchTree, legalWorkspaceDestination, resolveConsoleLocation,
  prepareConsoleMenuKey, batchImagePageAccessKey,
  workspaceLocation, type ConsoleNavigationText, type ConsoleNavItem, type ConsoleSection, type ConsoleTab, type ConsoleWorkspace,
} from './consoleNavigation'
import { consoleRouteTitle } from '@/utils/consoleShell'
import { resolveRouteMetaKeys } from '@/router/title'
import {
  MCPIcon, OpsMonitoringIcon, SmartOpsIcon, QualityOpsIcon, AccountOpsIcon,
  CredentialOpsIcon, SupportTicketIcon, SupportTicketInboxIcon,
  DashboardIcon, KeyIcon, BatchImageIcon, ChartIcon, GiftIcon, UserIcon, UsersIcon, FolderIcon,
  ChannelIcon, CreditCardIcon, RechargeSubscriptionIcon, GlobeIcon, ServerIcon,
  PluginIcon, BellIcon, TicketIcon, CogIcon, OrderIcon, OrderListIcon, SignalIcon, GalleryIcon,
  ShieldIcon, PriceTagIcon,
} from './consoleNavIcons'

interface NavItem extends ConsoleNavItem {
  children?: NavItem[]
  hideInSimpleMode?: boolean
  /** Only an explicit false hides an item while settings load. */
  featureFlag?: () => boolean | undefined
}

function applyFeatureFlags(items: NavItem[]): NavItem[] {
  const out: NavItem[] = []
  for (const item of items) {
    if (item.featureFlag && item.featureFlag() === false) continue
    if (item.children) {
      out.push({ ...item, children: applyFeatureFlags(item.children) })
    } else {
      out.push(item)
    }
  }
  return out
}

export interface ConsoleNavSource {
  navText: ComputedRef<ConsoleNavigationText>
  userNavItems: ComputedRef<NavItem[]>
  adminNavItems: ComputedRef<NavItem[]>
  workspace: ComputedRef<ConsoleWorkspace>
  workspaceOptions: ComputedRef<{ value: string; label: string }[]>
  sections: ComputedRef<ConsoleSection[]>
  activeLocation: ComputedRef<{ section: ConsoleSection; tab: ConsoleTab } | undefined>
  searchItems: ComputedRef<ConsoleNavItem[]>
  homePath: ComputedRef<string>
  pageTitle: ComputedRef<string>
  canPurchase: ComputedRef<boolean>
  switchWorkspace: (value: string) => void
  handleNavigate: (path: string) => void
}

const ConsoleNavSourceKey: InjectionKey<ConsoleNavSource> = Symbol('consoleNavSource')

export function provideConsoleNav({ deferMenu = false } = {}) {
  const { t, locale } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const appStore = useAppStore()
  const authStore = useAuthStore()
  const adminSettingsStore = useAdminSettingsStore()
  const supportTicketStore = useSupportTicketStore()
  const { canUseBatchImage, refreshBatchImageAccess } = useBatchImageAccess()
  const pageAccess = inject(batchImagePageAccessKey, null)
  const { merchantTestPaymentAccess } = useMerchantTestPaymentAccess()

  const isAdmin = computed(() => authStore.isAdmin)
  const navText = computed(() => consoleNavigationText(locale?.value ?? 'en'))

  const flagMCP = makeSidebarFlag(FeatureFlags.mcp)
  const flagChannelMonitor = makeSidebarFlag(FeatureFlags.channelMonitor)
  const flagPublicPayment = makeSidebarFlag(FeatureFlags.payment)
  const flagPayment = () => flagPublicPayment() || merchantTestPaymentAccess.value
  const canPurchase = computed(() => flagPayment() !== false && !authStore.isSimpleMode)
  const flagAvailableChannels = makeSidebarFlag(FeatureFlags.availableChannels)
  const flagPelicanShowcase = makeSidebarFlag(FeatureFlags.pelicanShowcase)
  const flagSubscription = makeSidebarFlag(FeatureFlags.subscription)
  const flagModelPlaza = makeSidebarFlag(FeatureFlags.modelPlaza)

  const purchaseNavLabel = computed(() => {
    switch (resolveSiteBillingMode(appStore.cachedPublicSettings)) {
      case 'recharge_only':
        return t('nav.recharge')
      case 'subscription_only':
        return t('nav.subscribe')
      default:
        return t('nav.buySubscription')
    }
  })
  const flagAffiliate = makeSidebarFlag(FeatureFlags.affiliate)
  const flagAgentReseller = makeSidebarFlag(FeatureFlags.agentReseller)
  const flagAffiliateOrAgent = () => flagAffiliate() || flagAgentReseller()
  const flagRiskControl = makeSidebarFlag(FeatureFlags.riskControl)
  const flagPluginManagement = makeSidebarFlag(FeatureFlags.pluginManagement)
  const flagSupportTickets = makeSidebarFlag(FeatureFlags.supportTickets)
  const flagUserSupportTickets = () => flagSupportTickets() && !authStore.isAdmin
  const flagOpsMonitoring = () => adminSettingsStore.opsMonitoringEnabled
  const flagAdminPayment = () => appStore.cachedPublicSettings?.payment_enabled === false
    ? merchantTestPaymentAccess.value
    : adminSettingsStore.paymentEnabled || merchantTestPaymentAccess.value
  const flagBatchImageAccess = () => pageAccess?.value ?? canUseBatchImage.value

  function integrationItems(): NavItem[] {
    const items: NavItem[] = []
    if (router.getRoutes?.().some(record => record.path === '/settings/app-grants')) {
      items.push({ path: '/settings/app-grants', label: t('apps.grants'), icon: KeyIcon, noticeId: isAdmin.value ? NEW_FEATURE_NOTICES.oauthApplications : undefined })
    }
    if (flagMCP()) items.push({ path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon, noticeId: isAdmin.value ? NEW_FEATURE_NOTICES.managementMCP : undefined })
    return items
  }

  function channelNavItems(): NavItem[] {
    return [
      { path: '/available-channels', label: t('nav.availableChannels'), icon: ChannelIcon, featureFlag: flagAvailableChannels },
      { path: '/monitor', label: t('nav.channelStatus'), icon: SignalIcon, featureFlag: flagChannelMonitor },
    ]
  }

  function buildSelfNavItems(): NavItem[] {
    return [
      { path: '/dashboard', label: t('nav.dashboard'), icon: DashboardIcon },
      { path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon },
      { path: '/my-sites', label: t('companySites.title'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: () => appStore.cachedPublicSettings?.subsites_enabled === true && !appStore.cachedPublicSettings?.subsite_id },
      { path: '/teams', label: t('teams.title'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: () => appStore.cachedPublicSettings?.teams_enabled === true, noticeId: isAdmin.value ? NEW_FEATURE_NOTICES.teamWorkspace : undefined },
      { path: '/video-tasks', label: t('videoTasks.title'), icon: BatchImageIcon, hideInSimpleMode: true, featureFlag: () => !authStore.isAdmin && !authStore.isObserver && (typeof router.getRoutes !== 'function' || router.getRoutes().some(record => record.path === '/video-tasks')) },
      { path: '/batch-image', label: t('nav.batchImage'), icon: BatchImageIcon, hideInSimpleMode: true, featureFlag: flagBatchImageAccess },
      { path: '/model-plaza?embedded=1', label: navText.value.models, icon: GalleryIcon, hideInSimpleMode: true, featureFlag: flagModelPlaza },
      { path: '/usage?view=analysis', label: navText.value.analysis, icon: ChartIcon, hideInSimpleMode: !authStore.isObserver },
      { path: '/usage?view=records', label: navText.value.records, icon: OrderListIcon, hideInSimpleMode: !authStore.isObserver },
      ...channelNavItems(),
      { path: '/pelican-showcase', label: t('nav.pelicanShowcase'), icon: GalleryIcon, featureFlag: flagPelicanShowcase },
      { path: '/catfk', label: t('billing.catfk.title'), icon: TicketIcon, featureFlag: () => appStore.cachedPublicSettings?.catfk_enabled === true },
      { path: '/subscriptions', label: t('nav.mySubscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription },
      { path: '/purchase', label: purchaseNavLabel.value, icon: RechargeSubscriptionIcon, hideInSimpleMode: true, featureFlag: flagPayment },
      { path: '/orders', label: t('nav.myOrders'), icon: OrderListIcon, hideInSimpleMode: true, featureFlag: flagPayment },
      { path: '/lottery', label: t('lottery.title'), icon: GiftIcon, hideInSimpleMode: true, featureFlag: makeSidebarFlag(FeatureFlags.lottery) },
      { path: '/redeem', label: t('nav.redeem'), icon: GiftIcon, hideInSimpleMode: true },
      { path: '/affiliate', label: t('nav.affiliate'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagAffiliateOrAgent },
      { path: '/support-tickets', label: t('nav.supportTickets'), icon: SupportTicketIcon, featureFlag: flagUserSupportTickets, badge: () => supportTicketStore.userUnread },
      { path: '/security-records', label: t('securityRecords.title'), icon: ShieldIcon },
      ...integrationItems(),
      { path: '/profile', label: centralAccountEnabled ? (t('consoleFields.businessNotifications')) : t('nav.profile'), icon: UserIcon },
      ...customMenuItemsForUser.value.map((item): NavItem => ({
        path: `/custom/${item.id}`,
        label: getCustomMenuLabel(item, locale.value),
        icon: null,
        iconSvg: item.icon_svg,
      })),
    ]
  }

  function finalizeNav(items: NavItem[]): NavItem[] {
    const visible = applyFeatureFlags(items)
    return authStore.isSimpleMode ? visible.filter(item => !item.hideInSimpleMode) : visible
  }

  const customMenuItemsForUser = computed(() => {
    const items = appStore.cachedPublicSettings?.custom_menu_items ?? []
    return items
      .filter((item) => item.visibility === 'user')
      .sort((a, b) => a.sort_order - b.sort_order)
  })

  const customMenuItemsForAdmin = computed(() => {
    return adminSettingsStore.customMenuItems
      .filter((item) => item.visibility === 'admin')
      .sort((a, b) => a.sort_order - b.sort_order)
  })

  const userNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems()))

  const adminNavItems = computed((): NavItem[] => {
    const monitor: NavItem = {
      path: '/admin/channels/monitor', label: t('nav.channelMonitor'), icon: SignalIcon, featureFlag: flagChannelMonitor,
    }
    const baseItems: NavItem[] = [
      { path: '/admin/dashboard', label: t('nav.dashboard'), icon: DashboardIcon },
      { path: '/admin/ops', label: t('nav.ops'), icon: OpsMonitoringIcon, featureFlag: flagOpsMonitoring },
      { path: '/admin/users', label: t('nav.users'), icon: UsersIcon, hideInSimpleMode: true },
      { path: '/admin/groups', label: t('nav.groups'), icon: FolderIcon },
      ...channelNavItems(),
      authStore.isSimpleMode ? monitor : {
        path: '/admin/channels',
        label: t('nav.channelManagement'),
        icon: ChannelIcon,
        expandOnly: true,
        children: [
          { path: '/admin/channels/pricing', label: t('nav.channelPricing'), icon: PriceTagIcon },
          { path: '/admin/price-catalog', label: t('priceCatalog.title'), icon: PriceTagIcon, noticeId: NEW_FEATURE_NOTICES.globalPriceCatalog },
          monitor,
        ],
      },
      { path: '/admin/subscriptions', label: t('nav.subscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription },
      { path: '/admin/accounts', label: t('nav.accounts'), icon: GlobeIcon },
      { path: '/admin/media-generation', label: t('mediaGeneration.title'), icon: BatchImageIcon, noticeId: NEW_FEATURE_NOTICES.mediaGeneration },
      { path: '/admin/smart-ops', label: t('accountOps.smartTitle'), icon: SmartOpsIcon, expandOnly: true, mergeTabs: true, children: [
        { path: '/admin/lottery', label: t('lottery.adminTitle'), icon: GiftIcon, hideInSimpleMode: true },
        { path: '/admin/auto-config', label: t('autoConfig.title'), icon: AccountOpsIcon, noticeId: NEW_FEATURE_NOTICES.oauthInitialModelSelection },
        { path: '/admin/priority-scheduling', label: t('priorityScheduling.title'), icon: AccountOpsIcon },
        { path: '/admin/qqbot/overview', label: t('qqbot.title'), icon: AccountOpsIcon, noticeId: NEW_FEATURE_NOTICES.qqCommunity, featureFlag: () => authStore.isAdmin },
        { path: '/admin/channel-operations', label: t('channelOps.title'), icon: ChannelIcon, noticeId: NEW_FEATURE_NOTICES.matureProviders },
        { path: '/admin/profit-operations', label: t('profitOps.title'), icon: PriceTagIcon, noticeId: NEW_FEATURE_NOTICES.providerProfit },
        { path: '/admin/account-quality', label: t('qualityOps.title'), icon: QualityOpsIcon, noticeId: NEW_FEATURE_NOTICES.qualityRetestRest },
        { path: '/admin/account-ops', label: t('accountOps.title'), icon: AccountOpsIcon },
        { path: '/admin/token-guard-v2', label: t('tokenGuardV2.title'), icon: CredentialOpsIcon },
        { path: '/admin/ai-ops', label: t('aiOps.title'), icon: SmartOpsIcon, noticeId: NEW_FEATURE_NOTICES.aiOpsCodex, featureFlag: () => authStore.isAdmin },
        { path: '/admin/usage-discount', label: t('usageDiscount.title'), icon: PriceTagIcon, noticeId: NEW_FEATURE_NOTICES.usageDiscountPreview, featureFlag: () => authStore.isAdmin && !authStore.isSimpleMode },
        { path: '/admin/load-balancer', label: t('loadBalancer.title'), icon: ServerIcon, featureFlag: () => authStore.isAdmin },
        { path: '/admin/collaboration', label: t('companySites.adminTitle'), icon: UsersIcon, featureFlag: () => authStore.isAdmin && !authStore.isSimpleMode },
        { path: '/admin/oauth-apps', label: t('apps.title'), icon: KeyIcon, featureFlag: () => authStore.isAdmin },
      ] },
      { path: '/admin/plugins', label: t('nav.plugins'), icon: PluginIcon, featureFlag: flagPluginManagement },
      { path: '/admin/announcements', label: t('nav.announcements'), icon: BellIcon, noticeId: NEW_FEATURE_NOTICES.announcementHeader },
      { path: '/admin/support-tickets', label: t('nav.supportTickets'), icon: SupportTicketInboxIcon, noticeId: NEW_FEATURE_NOTICES.supportTicketAIReview, featureFlag: flagSupportTickets, badge: () => supportTicketStore.adminPending },
      { path: '/admin/proxies', label: t('nav.proxies'), icon: ServerIcon },
      {
        path: '/admin/security-audit',
        label: t('nav.securityAudit'),
        icon: ShieldIcon,
        expandOnly: true,
        children: [
          { path: '/admin/risk-control', label: t('nav.contentModeration'), icon: ShieldIcon, featureFlag: flagRiskControl },
          { path: '/admin/prompt-audit', label: t('nav.promptAudit'), icon: ShieldIcon, featureFlag: flagRiskControl },
          { path: '/admin/safety-prompt-audit', label: t('admin.safetyPromptAudit.nav'), icon: ShieldIcon, featureFlag: flagRiskControl },
          { path: '/admin/ip-audit', label: t('ipAudit.title'), icon: ShieldIcon },
        ],
      },
      { path: '/admin/redeem', label: t('nav.redeemCodes'), icon: TicketIcon, hideInSimpleMode: true },
      { path: '/admin/promo-codes', label: t('nav.promoCodes'), icon: GiftIcon, hideInSimpleMode: true },
      {
        path: '/admin/affiliates',
        label: t('nav.affiliateManagement'),
        icon: UsersIcon,
        hideInSimpleMode: true,
        expandOnly: true,
        featureFlag: flagAffiliateOrAgent,
        children: [
          { path: '/admin/affiliates/invites', label: t('nav.affiliateInviteRecords'), icon: UsersIcon, featureFlag: flagAffiliate },
          { path: '/admin/affiliates/rebates', label: t('nav.affiliateRebateRecords'), icon: OrderIcon, featureFlag: flagAffiliate },
          { path: '/admin/affiliates/transfers', label: t('nav.affiliateTransferRecords'), icon: CreditCardIcon, featureFlag: flagAffiliate },
          { path: '/admin/affiliates/agents', label: t('nav.agentReseller'), icon: UsersIcon, featureFlag: flagAgentReseller },
        ],
      },
      {
        path: '/admin/orders',
        label: t('nav.orderManagement'),
        icon: OrderIcon,
        hideInSimpleMode: true,
        expandOnly: true,
        featureFlag: flagAdminPayment,
        children: [
          { path: '/admin/orders/dashboard', label: t('nav.paymentDashboard'), icon: ChartIcon },
          { path: '/admin/orders', label: t('nav.orderManagement'), icon: OrderIcon },
          { path: '/admin/orders/plans', label: t('nav.paymentPlans'), icon: CreditCardIcon },
        ],
      },
      { path: '/admin/usage', label: t('nav.usage'), icon: ChartIcon },
      { path: '/admin/audit-logs', label: t('nav.auditLogs'), icon: ShieldIcon, hideInSimpleMode: true }
    ]

    return [
      ...filterSmartOpsSidebar(finalizeNav(baseItems), adminSettingsStore.smartOpsHiddenMenuItems),
      ...(authStore.isSimpleMode ? integrationItems() : []),
      { path: '/admin/settings', label: t('nav.settings'), icon: CogIcon, noticeId: NEW_FEATURE_NOTICES.protocolFeatureSwitches },
      ...customMenuItemsForAdmin.value.map((item): NavItem => ({
        path: `/custom/${item.id}`,
        label: getCustomMenuLabel(item, locale.value),
        icon: null,
        iconSvg: item.icon_svg,
      })),
    ]
  })

  const workspace = computed((): ConsoleWorkspace => {
    if (route.path.startsWith('/admin/')) return 'management'
    if (authStore.isObserver && appStore.backendModeEnabled) return 'management'
    if (isAdmin.value) {
      if (authStore.isSimpleMode) return 'management'
      const isCustomAdminPage = customMenuItemsForAdmin.value.some(item => route.path === `/custom/${item.id}`)
      const isCustomUserPage = customMenuItemsForUser.value.some(item => route.path === `/custom/${item.id}`)
      if (isCustomAdminPage && !isCustomUserPage) return 'management'
    }
    return 'personal'
  })
  const workspaceOptions = computed(() => {
    const management = { value: 'management', label: navText.value.management }
    const personal = { value: 'personal', label: navText.value.personal }
    if (isAdmin.value) return authStore.isSimpleMode ? [management] : [management, personal]
    if (authStore.isObserver) return appStore.backendModeEnabled ? [management] : [management, personal]
    return [personal]
  })
  const observerItems = computed((): NavItem[] => [
    { path: '/admin/accounts', label: t('nav.accounts'), icon: GlobeIcon },
    ...(appStore.backendModeEnabled ? [{ path: '/usage?view=records', label: navText.value.records, icon: ChartIcon }] : []),
  ])
  const visibleNavItems = computed((): NavItem[] => {
    if (authStore.isObserver && (workspace.value === 'management' || appStore.backendModeEnabled)) return observerItems.value
    if (workspace.value === 'management' && isAdmin.value) return adminNavItems.value
    if (appStore.backendModeEnabled && !isAdmin.value) return []
    return userNavItems.value
  })
  const sections = computed(() => arrangeConsoleSections(visibleNavItems.value, workspace.value, navText.value))
  const activeLocation = computed(() => resolveConsoleLocation(sections.value, route.path, route.query ?? {}))
  const searchItems = computed(() => consoleSearchTree(sections.value))
  const homePath = computed(() => (
    workspace.value === 'management' ? (isAdmin.value ? '/admin/dashboard' : '/admin/accounts') : '/dashboard'
  ))

  function permittedWorkspaceItems(value: string): NavItem[] {
    if (value === 'management') {
      if (isAdmin.value) return adminNavItems.value
      if (authStore.isObserver) return observerItems.value
      return []
    }
    return appStore.backendModeEnabled && !isAdmin.value ? [] : userNavItems.value
  }
  function workspaceStorageKey(value: string) {
    const id = authStore.user?.id
    if (!id) return undefined
    return `ritel-console:last:${id}:${authStore.user?.role}:${authStore.isSimpleMode ? 'simple' : 'standard'}:${appStore.backendModeEnabled ? 'backend' : 'full'}:${value}`
  }
  function rememberWorkspaceLocation() {
    const key = workspaceStorageKey(workspace.value)
    const value = workspaceLocation(route.path, route.query ?? {}, permittedWorkspaceItems(workspace.value))
    if (!key || !value) return
    try { sessionStorage.setItem(key, value) } catch { /* Navigation works when storage is unavailable. */ }
  }
  watch(() => [authStore.user?.id, authStore.user?.role, route.path, route.query] as const, (current, previous) => {
    if (previous && (current[0] !== previous[0] || current[1] !== previous[1])) return
    rememberWorkspaceLocation()
  }, { immediate: true, deep: true })

  function switchWorkspace(value: string) {
    if (value === workspace.value || !workspaceOptions.value.some(option => option.value === value)) return
    rememberWorkspaceLocation()
    const fallback = value === 'management' ? (isAdmin.value ? '/admin/dashboard' : '/admin/accounts') : '/dashboard'
    let saved: string | null = null
    const key = workspaceStorageKey(value)
    try { if (key) saved = sessionStorage.getItem(key) } catch { /* Use the authorized default. */ }
    const path = legalWorkspaceDestination(saved, permittedWorkspaceItems(value), fallback)
    void router.push(path)
    handleNavigate(path)
  }

  function handleNavigate(_itemPath: string) {
    if (appStore.mobileOpen) appStore.setMobileOpen(false)
  }

  const routeMetaKeys = computed(() => resolveRouteMetaKeys(route, {
    billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
  }))
  const pageTitle = computed(() => {
    const navLabel = activeLocation.value?.tab?.label
    if (navLabel && !route.path.startsWith('/usage')) return navLabel
    const consoleTitle = consoleRouteTitle(route.path, route.query, locale.value, authStore.isObserver)
    if (consoleTitle) return consoleTitle
    if (route.name === 'CustomPage') {
      const id = route.params?.id as string
      const publicItems = appStore.cachedPublicSettings?.custom_menu_items ?? []
      const menuItem = publicItems.find((item) => item.id === id)
        ?? (authStore.isAdmin ? adminSettingsStore.customMenuItems.find((item) => item.id === id) : undefined)
      if (menuItem) return getCustomMenuLabel(menuItem, locale.value)
    }
    const titleKey = routeMetaKeys.value.titleKey
    if (titleKey) {
      return t(titleKey)
    }
    return (route.meta?.title as string) || ''
  })

  watch(isAdmin, (v) => { if (v) adminSettingsStore.fetch() }, { immediate: true })
  // A collapsed menu doesn't need to scan an entire key directory at startup.
  // The batch page already owns the full list, including keys beyond page one.
  function prepareMenu() {
    if (!pageAccess && workspace.value === 'personal') void refreshBatchImageAccess()
  }
  provide(prepareConsoleMenuKey, prepareMenu)
  if (!deferMenu) {
    watch([() => authStore.user?.id, () => authStore.isAuthenticated, () => authStore.isSimpleMode, workspace], prepareMenu, { immediate: true })
  }

  const source: ConsoleNavSource = {
    navText, userNavItems, adminNavItems, workspace, workspaceOptions, sections, activeLocation,
    searchItems, homePath, pageTitle, canPurchase, switchWorkspace, handleNavigate,
  }
  provide(ConsoleNavSourceKey, source)
  return source
}

// Layout provides one source; a component mounted on its own builds its own.
export function useConsoleNav(): ConsoleNavSource {
  return inject(ConsoleNavSourceKey, null) ?? provideConsoleNav()
}
