import {
  ADMIN_LINKS,
  adminOrdersAvailable,
  securityAuditItems,
} from "./adminNavigation";
import { SMART_OPS, SMART_OPS_GROUP } from "@/constants/smartOpsMenu";
import {
  filterSmartOpsSidebar,
  smartOpsMenuPath,
} from "@/utils/smartOpsSidebar";
import { NEW_FEATURE_NOTICES } from "@/constants/newFeatureNotices";
import type { CustomMenuItem } from "@/types";
import { getCustomMenuLabel } from "@/utils/customMenu";
import { centralAccountEnabled } from "@/utils/accountConfig";
import {
  computed,
  inject,
  provide,
  watch,
  type ComputedRef,
  type InjectionKey,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import {
  useAdminSettingsStore,
  useAppStore,
  useAuthStore,
  useSupportTicketStore,
} from "@/stores";
import { FeatureFlags, makeSidebarFlag } from "@/utils/featureFlags";
import { resolveSiteBillingMode } from "@/utils/siteBillingMode";
import { useBatchImageAccess } from "@/composables/useBatchImageAccess";
import { useMerchantTestPaymentAccess } from "@/composables/useMerchantTestPaymentAccess";
import {
  arrangeConsoleSections,
  consoleNavigationText,
  consoleSearchTree,
  legalWorkspaceDestination,
  resolveConsoleLocation,
  prepareConsoleMenuKey,
  batchImagePageAccessKey,
  workspaceLocation,
  type ConsoleNavigationText,
  type ConsoleNavItem,
  type ConsoleSection,
  type ConsoleTab,
  type ConsoleWorkspace,
} from "./consoleNavigation";
import { consoleRouteTitle } from "@/utils/consoleShell";
import { resolveRouteMetaKeys } from "@/router/title";
import {
  MCPIcon,
  OpsMonitoringIcon,
  SmartOpsIcon,
  QualityOpsIcon,
  AccountOpsIcon,
  CredentialOpsIcon,
  SupportTicketIcon,
  SupportTicketInboxIcon,
  DashboardIcon,
  KeyIcon,
  BatchImageIcon,
  ChartIcon,
  GiftIcon,
  UserIcon,
  UsersIcon,
  FolderIcon,
  ChannelIcon,
  CreditCardIcon,
  RechargeSubscriptionIcon,
  GlobeIcon,
  ServerIcon,
  PluginIcon,
  BellIcon,
  TicketIcon,
  CogIcon,
  OrderIcon,
  OrderListIcon,
  SignalIcon,
  GalleryIcon,
  ShieldIcon,
  PriceTagIcon,
} from "./consoleNavIcons";

interface NavItem extends ConsoleNavItem {
  children?: NavItem[];
  hideInSimpleMode?: boolean;
  /** Only an explicit false hides an item while settings load. */
  featureFlag?: () => boolean | undefined;
}

function applyFeatureFlags(items: NavItem[]): NavItem[] {
  const out: NavItem[] = [];
  for (const item of items) {
    if (item.featureFlag && item.featureFlag() === false) continue;
    if (item.children) {
      out.push({ ...item, children: applyFeatureFlags(item.children) });
    } else {
      out.push(item);
    }
  }
  return out;
}

export interface ConsoleNavSource {
  navText: ComputedRef<ConsoleNavigationText>;
  userNavItems: ComputedRef<NavItem[]>;
  adminNavItems: ComputedRef<NavItem[]>;
  workspace: ComputedRef<ConsoleWorkspace>;
  workspaceOptions: ComputedRef<{ value: string; label: string }[]>;
  sections: ComputedRef<ConsoleSection[]>;
  activeLocation: ComputedRef<
    { section: ConsoleSection; tab: ConsoleTab } | undefined
  >;
  searchItems: ComputedRef<ConsoleNavItem[]>;
  homePath: ComputedRef<string>;
  pageTitle: ComputedRef<string>;
  canPurchase: ComputedRef<boolean>;
  customerSummaryUserId: ComputedRef<number | undefined>;
  switchWorkspace: (value: string) => void;
  handleNavigate: (path: string) => void;
}

const ConsoleNavSourceKey: InjectionKey<ConsoleNavSource> =
  Symbol("consoleNavSource");

export function provideConsoleNav({ deferMenu = false } = {}) {
  const { t, locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const appStore = useAppStore();
  const authStore = useAuthStore();
  const adminSettingsStore = useAdminSettingsStore();
  const supportTicketStore = useSupportTicketStore();
  const { canUseBatchImage, refreshBatchImageAccess } = useBatchImageAccess();
  const pageAccess = inject(batchImagePageAccessKey, null);
  const { merchantTestPaymentAccess } = useMerchantTestPaymentAccess();

  const isAdmin = computed(() => authStore.isAdmin);
  const navText = computed(() => consoleNavigationText(locale?.value ?? "en"));

  const flagMCP = makeSidebarFlag(FeatureFlags.mcp);
  const flagChannelMonitor = makeSidebarFlag(FeatureFlags.channelMonitor);
  const flagPublicPayment = makeSidebarFlag(FeatureFlags.payment);
  const flagPayment = () =>
    flagPublicPayment() || merchantTestPaymentAccess.value;
  const canPurchase = computed(
    () => flagPayment() !== false && !authStore.isSimpleMode,
  );
  const flagAvailableChannels = makeSidebarFlag(FeatureFlags.availableChannels);
  const flagPelicanShowcase = makeSidebarFlag(FeatureFlags.pelicanShowcase);
  const flagSubscription = makeSidebarFlag(FeatureFlags.subscription);
  const flagModelPlaza = makeSidebarFlag(FeatureFlags.modelPlaza);

  const purchaseNavLabel = computed(() => {
    switch (resolveSiteBillingMode(appStore.cachedPublicSettings)) {
      case "recharge_only":
        return t("nav.recharge");
      case "subscription_only":
        return t("nav.subscribe");
      default:
        return t("nav.buySubscription");
    }
  });
  const flagAffiliate = makeSidebarFlag(FeatureFlags.affiliate);
  const flagAgentReseller = makeSidebarFlag(FeatureFlags.agentReseller);
  const flagAffiliateOrAgent = () => flagAffiliate() || flagAgentReseller();
  const flagRiskControl = makeSidebarFlag(FeatureFlags.riskControl);
  const flagPluginManagement = makeSidebarFlag(FeatureFlags.pluginManagement);
  const flagSupportTickets = makeSidebarFlag(FeatureFlags.supportTickets);
  const flagUserSupportTickets = () =>
    flagSupportTickets() && !authStore.isAdmin;
  const flagAdmin = () => isAdmin.value;
  const flagStandardAdmin = () => flagAdmin() && !authStore.isSimpleMode;
  const flagOpsMonitoring = () => adminSettingsStore.opsMonitoringEnabled;
  const flagAdminPayment = () =>
    adminOrdersAvailable(
      appStore.cachedPublicSettings?.payment_enabled,
      adminSettingsStore.paymentEnabled,
      merchantTestPaymentAccess.value,
    );
  const flagBatchImageAccess = () =>
    pageAccess?.value ?? canUseBatchImage.value;

  function integrationItems(): NavItem[] {
    const items: NavItem[] = [];
    if (
      router
        .getRoutes?.()
        .some((record) => record.path === "/settings/app-grants")
    ) {
      items.push({
        path: "/settings/app-grants",
        label: t("apps.grants"),
        icon: KeyIcon,
        noticeId: isAdmin.value
          ? NEW_FEATURE_NOTICES.oauthApplications
          : undefined,
      });
    }
    if (flagMCP())
      items.push({
        path: "/settings/mcp",
        label: t("mcp.title"),
        icon: MCPIcon,
        noticeId: isAdmin.value ? NEW_FEATURE_NOTICES.managementMCP : undefined,
      });
    return items;
  }

  const accountsItem = computed(() => ({
    path: "/admin/accounts",
    label: t("nav.accounts"),
    icon: GlobeIcon,
  }));
  const usageRecords = computed(() => ({
    path: "/usage?view=records",
    label: navText.value.records,
  }));

  function channelNavItems(): NavItem[] {
    return [
      {
        path: "/available-channels",
        label: t("nav.availableChannels"),
        icon: ChannelIcon,
        featureFlag: flagAvailableChannels,
      },
      {
        path: "/monitor",
        label: t("nav.channelStatus"),
        icon: SignalIcon,
        featureFlag: flagChannelMonitor,
      },
    ];
  }

  function buildSelfNavItems(): NavItem[] {
    return [
      { path: "/dashboard", label: t("nav.dashboard"), icon: DashboardIcon },
      { path: "/keys", label: t("nav.apiKeys"), icon: KeyIcon },
      { path: "/connect", label: navText.value.connect, icon: KeyIcon },
      {
        path: "/my-sites",
        label: t("companySites.title"),
        icon: UsersIcon,
        hideInSimpleMode: true,
        featureFlag: () =>
          appStore.cachedPublicSettings?.subsites_enabled === true &&
          !appStore.cachedPublicSettings?.subsite_id,
      },
      {
        path: "/teams",
        label: t("teams.title"),
        icon: UsersIcon,
        hideInSimpleMode: true,
        featureFlag: () =>
          appStore.cachedPublicSettings?.teams_enabled === true,
        noticeId: isAdmin.value ? NEW_FEATURE_NOTICES.teamWorkspace : undefined,
      },
      {
        path: "/video-tasks",
        label: t("videoTasks.title"),
        icon: BatchImageIcon,
        hideInSimpleMode: true,
        featureFlag: () =>
          !authStore.isAdmin &&
          !authStore.isObserver &&
          (typeof router.getRoutes !== "function" ||
            router
              .getRoutes()
              .some((record) => record.path === "/video-tasks")),
      },
      {
        path: "/batch-image",
        label: t("nav.batchImage"),
        icon: BatchImageIcon,
        hideInSimpleMode: true,
        featureFlag: flagBatchImageAccess,
      },
      {
        path: "/model-plaza?embedded=1",
        label: navText.value.models,
        icon: GalleryIcon,
        hideInSimpleMode: true,
        featureFlag: flagModelPlaza,
      },
      {
        path: "/usage?view=analysis",
        label: navText.value.analysis,
        icon: ChartIcon,
        hideInSimpleMode: !authStore.isObserver,
      },
      {
        ...usageRecords.value,
        icon: OrderListIcon,
        hideInSimpleMode: !authStore.isObserver,
      },
      ...channelNavItems(),
      {
        path: "/pelican-showcase",
        label: t("nav.pelicanShowcase"),
        icon: GalleryIcon,
        featureFlag: flagPelicanShowcase,
      },
      {
        path: "/catfk",
        label: navText.value.catfk,
        icon: TicketIcon,
        featureFlag: () =>
          appStore.cachedPublicSettings?.catfk_enabled === true,
      },
      {
        path: "/subscriptions",
        label: t("nav.mySubscriptions"),
        icon: CreditCardIcon,
        hideInSimpleMode: true,
        featureFlag: flagSubscription,
      },
      {
        path: "/purchase",
        label: purchaseNavLabel.value,
        icon: RechargeSubscriptionIcon,
        hideInSimpleMode: true,
        featureFlag: flagPayment,
      },
      {
        path: "/orders",
        label: t("nav.myOrders"),
        icon: OrderListIcon,
        hideInSimpleMode: true,
        featureFlag: flagPayment,
      },
      {
        path: "/lottery",
        label: t("lottery.title"),
        icon: GiftIcon,
        hideInSimpleMode: true,
        featureFlag: makeSidebarFlag(FeatureFlags.lottery),
      },
      {
        path: "/billing",
        label: navText.value.wallet,
        icon: GiftIcon,
        hideInSimpleMode: true,
      },
      {
        path: "/coupons",
        label: navText.value.coupons,
        icon: TicketIcon,
        hideInSimpleMode: true,
        featureFlag: flagPayment,
      },
      {
        path: "/affiliate",
        label: t("nav.affiliate"),
        icon: UsersIcon,
        hideInSimpleMode: true,
        featureFlag: flagAffiliateOrAgent,
      },
      {
        path: "/support-tickets",
        label: t("nav.supportTickets"),
        icon: SupportTicketIcon,
        featureFlag: flagUserSupportTickets,
        badge: () => supportTicketStore.userUnread,
      },
      {
        path: "/security-records",
        label: t("securityRecords.title"),
        icon: ShieldIcon,
      },
      ...integrationItems(),
      {
        path: "/profile",
        label: centralAccountEnabled
          ? t("consoleFields.businessNotifications")
          : t("nav.profile"),
        icon: UserIcon,
      },
      ...customMenuItemsForUser.value,
    ];
  }

  function finalizeNav(items: NavItem[]): NavItem[] {
    const visible = applyFeatureFlags(items);
    return authStore.isSimpleMode
      ? visible.filter((item) => !item.hideInSimpleMode)
      : visible;
  }

  function customNavItems(
    items: readonly CustomMenuItem[],
    visibility: CustomMenuItem["visibility"],
  ): NavItem[] {
    return items
      .filter(
        (item) =>
          item.visibility === visibility && item.hide_in_sidebar !== true,
      )
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item) => ({
        path: `/custom/${item.id}`,
        label: getCustomMenuLabel(item, locale.value),
        icon: null,
        iconSvg: item.icon_svg,
      }));
  }

  const customMenuItemsForUser = computed(() =>
    customNavItems(
      appStore.cachedPublicSettings?.custom_menu_items ?? [],
      "user",
    ),
  );
  const customMenuItemsForAdmin = computed(() =>
    customNavItems(adminSettingsStore.customMenuItems, "admin"),
  );

  const userNavItems = computed((): NavItem[] => {
    const hidden = new Set(
      appStore.cachedPublicSettings?.sidebar_hidden_menu_items ?? [],
    );
    return finalizeNav(buildSelfNavItems()).filter(
      (item) => !hidden.has(item.path),
    );
  });

  function translatedLink(
    { path, label }: Pick<NavItem, "path" | "label">,
    icon: NavItem["icon"],
  ): NavItem {
    return { path, label: t(label), icon };
  }

  const adminNavItems = computed((): NavItem[] => {
    const ordersItem = translatedLink(ADMIN_LINKS.orders, OrderIcon);
    const monitor: NavItem = {
      path: "/admin/channels/monitor",
      label: t("nav.channelMonitor"),
      icon: SignalIcon,
      featureFlag: flagChannelMonitor,
    };
    const baseItems: NavItem[] = [
      {
        path: "/admin/dashboard",
        label: t("nav.dashboard"),
        icon: DashboardIcon,
      },
      {
        path: "/admin/ops",
        label: t("nav.ops"),
        icon: OpsMonitoringIcon,
        featureFlag: flagOpsMonitoring,
      },
      {
        path: "/admin/public-transit",
        label: t("publicTransit.nav"),
        icon: GlobeIcon,
        noticeId: NEW_FEATURE_NOTICES.publicTransit,
        featureFlag: () =>
          router
            .getRoutes?.()
            .some((record) => record.path === "/admin/public-transit") ?? false,
      },
      {
        path: "/admin/users",
        label: t("nav.users"),
        icon: UsersIcon,
        hideInSimpleMode: true,
      },
      { path: "/admin/groups", label: t("nav.groups"), icon: FolderIcon },
      ...channelNavItems(),
      authStore.isSimpleMode
        ? monitor
        : {
            path: "/admin/channels",
            label: t("nav.channelManagement"),
            icon: ChannelIcon,
            expandOnly: true,
            children: [
              {
                path: "/admin/channels/pricing",
                label: t("nav.channelPricing"),
                icon: PriceTagIcon,
              },
              {
                path: "/admin/price-catalog",
                label: t("priceCatalog.title"),
                icon: PriceTagIcon,
                noticeId: NEW_FEATURE_NOTICES.globalPriceCatalog,
              },
              monitor,
            ],
          },
      {
        ...translatedLink(ADMIN_LINKS.subscriptions, CreditCardIcon),
        hideInSimpleMode: true,
        featureFlag: flagSubscription,
      },
      accountsItem.value,
      {
        path: "/admin/media-generation",
        label: t("mediaGeneration.title"),
        icon: BatchImageIcon,
        noticeId: NEW_FEATURE_NOTICES.mediaGeneration,
      },
      {
        path: SMART_OPS_GROUP.path,
        label: t(SMART_OPS_GROUP.label),
        icon: SmartOpsIcon,
        expandOnly: true,
        children: [
          { ...SMART_OPS.lottery, icon: GiftIcon, hideInSimpleMode: true },
          { ...SMART_OPS.autoConfig, icon: AccountOpsIcon },
          { ...SMART_OPS.priorityScheduling, icon: AccountOpsIcon },
          { ...SMART_OPS.qqBot, icon: AccountOpsIcon, featureFlag: flagAdmin },
          {
            ...SMART_OPS.channelConfig,
            icon: ChannelIcon,
            featureFlag: flagAdmin,
          },
          { ...SMART_OPS.accountQuality, icon: QualityOpsIcon },
          {
            ...SMART_OPS.controlledExperiments,
            icon: SmartOpsIcon,
            featureFlag: flagAdmin,
          },
          {
            ...SMART_OPS.pelicanTests,
            icon: GalleryIcon,
            featureFlag: flagAdmin,
          },
          {
            ...SMART_OPS.groupCacheTests,
            icon: QualityOpsIcon,
            featureFlag: flagAdmin,
          },
          {
            ...SMART_OPS.requestCaptures,
            icon: OrderListIcon,
            featureFlag: () =>
              flagAdmin() && adminSettingsStore.requestCaptureEnabled === true,
          },
          { ...SMART_OPS.tokenGuardV2, icon: CredentialOpsIcon },
          { ...SMART_OPS.aiOps, icon: SmartOpsIcon, featureFlag: flagAdmin },
          {
            ...SMART_OPS.usageDiscount,
            icon: PriceTagIcon,
            featureFlag: flagStandardAdmin,
          },
          {
            ...SMART_OPS.loadBalancer,
            icon: ServerIcon,
            featureFlag: flagAdmin,
          },
          {
            ...SMART_OPS.collaboration,
            icon: UsersIcon,
            featureFlag: flagStandardAdmin,
          },
          { ...SMART_OPS.oauthApps, icon: KeyIcon, featureFlag: flagAdmin },
        ].map((item) => ({ ...item, label: t(item.label) })),
      },
      {
        path: "/admin/plugins",
        label: t("nav.plugins"),
        icon: PluginIcon,
        featureFlag: flagPluginManagement,
      },
      {
        path: "/admin/announcements",
        label: t("nav.announcements"),
        icon: BellIcon,
        noticeId: NEW_FEATURE_NOTICES.announcementHeader,
      },
      {
        path: "/admin/support-tickets",
        label: t("nav.supportTickets"),
        icon: SupportTicketInboxIcon,
        noticeId: NEW_FEATURE_NOTICES.supportTicketAIReview,
        featureFlag: flagSupportTickets,
        badge: () => supportTicketStore.adminPending,
      },
      translatedLink(ADMIN_LINKS.proxies, ServerIcon),
      {
        ...translatedLink(ADMIN_LINKS.securityAudit, ShieldIcon),
        expandOnly: true,
        children: securityAuditItems(flagRiskControl()).map((item) =>
          translatedLink(item, ShieldIcon),
        ),
      },
      {
        path: "/admin/redeem",
        label: t("nav.redeemCodes"),
        icon: TicketIcon,
        hideInSimpleMode: true,
      },
      {
        path: "/admin/promo-codes",
        label: t("nav.promoCodes"),
        icon: GiftIcon,
        hideInSimpleMode: true,
      },
      {
        path: "/admin/affiliates",
        label: t("nav.affiliateManagement"),
        icon: UsersIcon,
        hideInSimpleMode: true,
        expandOnly: true,
        featureFlag: flagAffiliateOrAgent,
        children: [
          {
            path: "/admin/affiliates/invites",
            label: t("nav.affiliateInviteRecords"),
            icon: UsersIcon,
            featureFlag: flagAffiliate,
          },
          {
            path: "/admin/affiliates/rebates",
            label: t("nav.affiliateRebateRecords"),
            icon: OrderIcon,
            featureFlag: flagAffiliate,
          },
          {
            path: "/admin/affiliates/transfers",
            label: t("nav.affiliateTransferRecords"),
            icon: CreditCardIcon,
            featureFlag: flagAffiliate,
          },
          {
            path: "/admin/affiliates/agents",
            label: t("nav.agentReseller"),
            icon: UsersIcon,
            featureFlag: flagAgentReseller,
          },
        ],
      },
      {
        ...ordersItem,
        hideInSimpleMode: true,
        expandOnly: true,
        featureFlag: flagAdminPayment,
        children: [
          {
            path: "/admin/orders/dashboard",
            label: t("nav.paymentDashboard"),
            icon: ChartIcon,
          },
          ordersItem,
          {
            path: "/admin/orders/coupons",
            label: t("coupon.adminTitle"),
            icon: TicketIcon,
          },
          {
            path: "/admin/orders/plans",
            label: t("nav.paymentPlans"),
            icon: CreditCardIcon,
          },
        ],
      },
      translatedLink(ADMIN_LINKS.usage, ChartIcon),
      {
        path: "/admin/audit-logs",
        label: t("nav.auditLogs"),
        icon: ShieldIcon,
        hideInSimpleMode: true,
      },
    ];

    return [
      ...filterSmartOpsSidebar(finalizeNav(baseItems), [
        ...adminSettingsStore.smartOpsHiddenMenuItems,
        ...(adminSettingsStore.sidebarHiddenMenuItems ?? []),
      ]),
      ...(authStore.isSimpleMode ? integrationItems() : []),
      {
        path: "/admin/settings",
        label: t("nav.settings"),
        icon: CogIcon,
        noticeId: NEW_FEATURE_NOTICES.protocolFeatureSwitches,
      },
      ...customMenuItemsForAdmin.value,
    ];
  });

  const workspace = computed((): ConsoleWorkspace => {
    if (route.path.startsWith("/admin/")) return "management";
    if (authStore.isObserver && appStore.backendModeEnabled)
      return "management";
    if (isAdmin.value) {
      if (authStore.isSimpleMode) return "management";
      const isCustomAdminPage = customMenuItemsForAdmin.value.some(
        (item) => route.path === item.path,
      );
      const isCustomUserPage = customMenuItemsForUser.value.some(
        (item) => route.path === item.path,
      );
      if (isCustomAdminPage && !isCustomUserPage) return "management";
    }
    return "personal";
  });
  const customerSummaryUserId = computed(() => {
    if (
      workspace.value !== "personal" ||
      appStore.backendModeEnabled ||
      authStore.isSimpleMode
    )
      return undefined;
    if (!authStore.isAuthenticated || authStore.user?.role !== "user")
      return undefined;
    return authStore.user.id;
  });
  const workspaceOptions = computed(() => {
    const management = { value: "management", label: navText.value.management };
    const personal = { value: "personal", label: navText.value.personal };
    if (isAdmin.value)
      return authStore.isSimpleMode ? [management] : [management, personal];
    if (authStore.isObserver)
      return appStore.backendModeEnabled
        ? [management]
        : [management, personal];
    return [personal];
  });
  const observerItems = computed((): NavItem[] => [
    accountsItem.value,
    ...(appStore.backendModeEnabled
      ? [{ ...usageRecords.value, icon: ChartIcon }]
      : []),
  ]);
  const visibleNavItems = computed((): NavItem[] => {
    if (
      authStore.isObserver &&
      (workspace.value === "management" || appStore.backendModeEnabled)
    )
      return observerItems.value;
    if (workspace.value === "management" && isAdmin.value)
      return adminNavItems.value;
    if (appStore.backendModeEnabled && !isAdmin.value) return [];
    return userNavItems.value;
  });
  const sections = computed(() =>
    arrangeConsoleSections(
      visibleNavItems.value,
      workspace.value,
      navText.value,
    ),
  );
  const activeLocation = computed(() => {
    const query = route.query ?? {};
    // Observers see the administrative records view, including on the personal route.
    const location =
      authStore.isObserver && route.path === "/usage" && !query.view
        ? { ...query, view: query.tab === "ranking" ? "analysis" : "records" }
        : query;
    return resolveConsoleLocation(
      sections.value,
      smartOpsMenuPath(route.path),
      location,
    );
  });
  const searchItems = computed(() => consoleSearchTree(sections.value));
  function workspaceHome(value: string) {
    if (value !== "management") return "/dashboard";
    return isAdmin.value ? "/admin/dashboard" : accountsItem.value.path;
  }
  const homePath = computed(() => workspaceHome(workspace.value));

  function permittedWorkspaceItems(value: string): NavItem[] {
    if (value === "management") {
      if (isAdmin.value) return adminNavItems.value;
      if (authStore.isObserver) return observerItems.value;
      return [];
    }
    return appStore.backendModeEnabled && !isAdmin.value
      ? []
      : userNavItems.value;
  }
  function workspaceStorageKey(value: string) {
    const id = authStore.user?.id;
    if (!id) return undefined;
    return `ritel-console:last:${id}:${authStore.user?.role}:${authStore.isSimpleMode ? "simple" : "standard"}:${appStore.backendModeEnabled ? "backend" : "full"}:${value}`;
  }
  function rememberWorkspaceLocation() {
    const key = workspaceStorageKey(workspace.value);
    const value = workspaceLocation(
      route.path,
      route.query ?? {},
      permittedWorkspaceItems(workspace.value),
    );
    if (!key || !value) return;
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* Navigation works when storage is unavailable. */
    }
  }
  watch(
    () =>
      [
        authStore.user?.id,
        authStore.user?.role,
        route.path,
        route.query,
      ] as const,
    (current, previous) => {
      if (
        previous &&
        (current[0] !== previous[0] || current[1] !== previous[1])
      )
        return;
      rememberWorkspaceLocation();
    },
    { immediate: true, deep: true },
  );

  function switchWorkspace(value: string) {
    if (
      value === workspace.value ||
      !workspaceOptions.value.some((option) => option.value === value)
    )
      return;
    rememberWorkspaceLocation();
    const fallback = workspaceHome(value);
    let saved: string | null = null;
    const key = workspaceStorageKey(value);
    try {
      if (key) saved = sessionStorage.getItem(key);
    } catch {
      /* Use the authorized default. */
    }
    const path = legalWorkspaceDestination(
      saved,
      permittedWorkspaceItems(value),
      fallback,
    );
    void router.push(path);
    handleNavigate(path);
  }

  function handleNavigate(_itemPath: string) {
    if (appStore.mobileOpen) appStore.setMobileOpen(false);
  }

  const routeMetaKeys = computed(() =>
    resolveRouteMetaKeys(route, {
      billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
    }),
  );
  const pageTitle = computed(() => {
    const navLabel = activeLocation.value?.tab?.label;
    if (navLabel && !route.path.startsWith("/usage")) return navLabel;
    const consoleTitle = consoleRouteTitle(
      route.path,
      route.query,
      locale.value,
      authStore.isObserver,
    );
    if (consoleTitle) return consoleTitle;
    if (route.name === "CustomPage") {
      const id = route.params?.id as string;
      const publicItems =
        appStore.cachedPublicSettings?.custom_menu_items ?? [];
      const menuItem =
        publicItems.find((item) => item.id === id) ??
        (authStore.isAdmin
          ? adminSettingsStore.customMenuItems.find((item) => item.id === id)
          : undefined);
      if (menuItem) return getCustomMenuLabel(menuItem, locale.value);
    }
    const titleKey = routeMetaKeys.value.titleKey;
    if (titleKey) {
      return t(titleKey);
    }
    return (route.meta?.title as string) || "";
  });

  watch(
    isAdmin,
    (v) => {
      if (v) adminSettingsStore.fetch();
    },
    { immediate: true },
  );
  // A collapsed menu doesn't need to scan an entire key directory at startup.
  // The batch page already owns the full list, including keys beyond page one.
  function prepareMenu() {
    if (!pageAccess && workspace.value === "personal")
      void refreshBatchImageAccess();
  }
  provide(prepareConsoleMenuKey, prepareMenu);
  if (!deferMenu) {
    watch(
      [
        () => authStore.user?.id,
        () => authStore.isAuthenticated,
        () => authStore.isSimpleMode,
        workspace,
      ],
      prepareMenu,
      { immediate: true },
    );
  }

  const source: ConsoleNavSource = {
    navText,
    userNavItems,
    adminNavItems,
    workspace,
    workspaceOptions,
    sections,
    activeLocation,
    searchItems,
    homePath,
    pageTitle,
    canPurchase,
    customerSummaryUserId,
    switchWorkspace,
    handleNavigate,
  };
  provide(ConsoleNavSourceKey, source);
  return source;
}

// Layout provides one source; a component mounted on its own builds its own.
export function useConsoleNav(): ConsoleNavSource {
  return inject(ConsoleNavSourceKey, null) ?? provideConsoleNav();
}
