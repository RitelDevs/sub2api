import { ADMIN_LINKS, SECURITY_AUDIT } from './adminNavigation'
import { supplierSections } from './supplierNavigation'
import { SMART_OPS } from '@/constants/smartOpsMenu'
import { usageViewForQuery } from '@/router/usageNavigation'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import type { SearchNavItem } from '@/utils/featureSearch'
import type { ComputedRef, InjectionKey } from 'vue'

export const prepareConsoleMenuKey: InjectionKey<() => void> = Symbol('prepare-console-menu')
export const batchImagePageAccessKey: InjectionKey<ComputedRef<boolean>> = Symbol('batch-image-page-access')
export const yesterdaySiteRankKey: InjectionKey<ComputedRef<number | undefined>> = Symbol('yesterday-site-rank')

export function consoleNavigationText(locale: string) {
  return consoleUiMessages(locale).navigation
}
export type ConsoleNavigationText = ReturnType<typeof consoleNavigationText>
export type ConsoleWorkspace = 'personal' | 'management' | 'supplier'

export const visoraHref = 'https://visora.ritel.si'

const aliases: Record<string, string> = {
  '/admin/dashboard': 'Overview 总览 總覽 仪表盘 儀表板',
  '/admin/users': 'Users 用户 用戶',
  '/admin/accounts': 'Upstream accounts 上游 账号 帳號 賬號',
  '/admin/suppliers': 'Suppliers 供应商 供應商',
  '/admin/groups': 'Groups 分组 分組',
  '/admin/channels/pricing': 'Channel pricing 渠道 价格 價格 定价 定價',
  '/admin/price-catalog': 'Global price catalog 价格目录 價格目錄',
  '/admin/channels/monitor': 'Channel monitoring 渠道 监控 監控',
  [ADMIN_LINKS.usage.path]: 'Usage request logs 用量 请求 請求 记录 記錄',
  '/admin/settings': 'Settings 系统 系統 设置 設定 設置',
  [SMART_OPS.loadBalancer.path]: 'Load balancer rolling upgrade 负载均衡 負載均衡 滚动 滾動 升级 升級',
  [SMART_OPS.collaboration.path]: 'Teams subsites collaboration 团队 團隊 分站 协作 協作',
  '/admin/ops': 'Operations monitoring 运维 運維 监控 監控',
  [SMART_OPS.autoConfig.path]: 'Auto configuration 自动 自動 配置',
  [SMART_OPS.priorityScheduling.path]: 'Priority scheduling 优先级 優先級 调度 調度',
  [SMART_OPS.accountQuality.path]: 'Account quality 账号 帳號 质量 質量',
  [SMART_OPS.controlledExperiments.path]: 'Controlled experiments 对照 對照 实验 實驗',
  [SMART_OPS.channelConfig.path]: 'Channel configuration account operations 渠道配置 账号 帳號 运维 運維',
  [SMART_OPS.profitOperations.path]: 'Profit dashboard 利润 利潤 收益',
  [SMART_OPS.tokenGuardV2.path]: 'Credential protection Token guard V2 凭据 憑據 保护 保護',
  [SMART_OPS.pelicanTests.path]: 'Pelican tests 鹈鹕 鵜鶘 测试 測試',
  [SMART_OPS.groupCacheTests.path]: 'Group cache test 分组 分組 缓存 快取 测试 測試',
  [SMART_OPS.requestCaptures.path]: 'Request captures 请求 請求 抓取 捕获 擷取',
  '/admin/plugins': 'Plugins 插件 外掛',
  '/admin/announcements': 'Announcements 公告',
  '/admin/support-tickets': 'Support tickets 工单 工單 支援',
  [ADMIN_LINKS.proxies.path]: 'Proxies 代理',
  [SECURITY_AUDIT.riskControl.path]: 'Risk control content moderation 风控 風控 内容 內容 审核 審核',
  [SECURITY_AUDIT.promptAudit.path]: 'Prompt audit 提示词 提示詞 审计 審計',
  [SECURITY_AUDIT.ipAudit.path]: 'IP audit 风险 風險 封禁 审计 審計',
  '/admin/redeem': 'Redeem codes 兑换 兌換',
  '/admin/promo-codes': 'Promotion codes 优惠 優惠',
  [ADMIN_LINKS.subscriptions.path]: 'Subscriptions 订阅 訂閱 套餐',
  '/admin/affiliates/invites': 'Affiliate invites 邀请 邀請 记录 記錄',
  '/admin/affiliates/rebates': 'Affiliate rebates 返利 记录 記錄',
  '/admin/affiliates/transfers': 'Affiliate transfers 转账 轉帳 记录 記錄',
  '/admin/affiliates/agents': 'Agent reseller 代理 分销 分銷',
  [ADMIN_LINKS.orders.path]: 'refund reimburse 退款 退費 Orders 訂單 订单',
  '/admin/orders/dashboard': 'Payment billing dashboard 支付 账务 帳務 总览 總覽',
  '/admin/orders/plans': 'Payment plans 套餐 方案',
  '/admin/audit-logs': 'Audit logs 审计 審計 日志 日誌',
  '/dashboard': 'Overview 总览 總覽 仪表盘 儀表板',
  '/keys': 'API keys 密钥 密鑰 接入 连接 連接 Connect SDK client',
  '/my-sites': 'Subsites company sites 我的分站 分站',
  '/teams': 'Teams workspace 团队 團隊 成员 成員',
  '/video-tasks': 'Video tasks generation 视频 視頻 任务 任務',
  '/model-plaza': 'Models 模型 价格 價格 pricing capabilities',
  '/usage?view=analysis': 'Usage analytics 用量 分析 消耗 消費 統計 统计 tokens cost',
  '/usage?view=records': 'Request records logs 请求 請求 记录 記錄 日志 日誌 错误 錯誤',
  '/usage/wrapped': 'Annual summary wrapped skill 年度 简报 簡報 总结 總結 回顾 回顧 海报 海報',
  '/purchase': 'Balance top up recharge subscription 充值 余额 餘額 套餐',
  '/orders': 'refund reimburse 退款 退費 Orders payment 支付 訂單 订单 付款',
  '/billing': 'Billing balance redeem code 余额 餘額 兑换 兌換',
  '/coupons': 'Coupons 优惠券 優惠券',
  '/connect': 'Connect SDK 接入 连接 連接',
  '/affiliate': 'Invite referral rebate 邀请 邀請 返利',
  '/profile': 'Account security password MFA 帳戶 账户 密码 密碼 安全',
  '/security-records': 'Security records 安全 記錄 记录 限制',
  '/available-channels': 'Available channels 可用渠道',
  '/monitor': 'Service channel status 服務 服务 狀態 状态',
  '/support-tickets': 'Support help 工单 工單 帮助 幫助',
}

export interface ConsoleNavItem extends SearchNavItem {
  icon: unknown
  iconSvg?: string
  noticeId?: string
  children?: ConsoleNavItem[]
  badge?: () => number
}

export interface ConsoleSection {
  key: string
  label: string
  path: string
  tabs: ConsoleTab[]
  badge?: () => number
  hidden?: boolean
}

export interface ConsoleTab {
  item: ConsoleNavItem
  path: string
  label: string
  matches: string[]
}

type SectionKey = keyof ConsoleNavigationText['sections']

const personalTable: Record<string, SectionKey> = {
  '/dashboard': 'overview',
  '/connect': 'keys',
  '/keys': 'keys',
  '/model-plaza': 'models',
  '/available-channels': 'models',
  '/pelican-showcase': 'models',
  '/usage?view=analysis': 'usage',
  '/usage?view=records': 'usage',
  '/usage/wrapped': 'usage',
  '/billing': 'billing',
  '/purchase': 'billing',
  '/subscriptions': 'billing',
  '/orders': 'billing',
  '/catfk': 'billing',
  '/coupons': 'rewards',
  '/affiliate': 'rewards',
  '/lottery': 'rewards',
  '/batch-image': 'create',
  '/video-tasks': 'create',
  '/teams': 'teams',
  '/my-sites': 'teams',
  '/monitor': 'status',
  '/support-tickets': 'support',
  '/settings/app-grants': 'integrations',
  '/settings/mcp': 'integrations',
  '/profile': 'account',
  '/security-records': 'account',
}

const managementTable: Record<string, SectionKey> = {
  '/admin/dashboard': 'overview',
  '/admin/ops': 'overview',
  '/admin/public-transit': 'overview',
  '/admin/accounts': 'upstream',
  '/admin/suppliers': 'upstream',
  '/admin/groups': 'upstream',
  [ADMIN_LINKS.proxies.path]: 'upstream',
  '/admin/media-generation': 'upstream',
  '/keys': 'upstream',
  '/admin/channels/pricing': 'pricing',
  '/admin/price-catalog': 'pricing',
  '/admin/channels/monitor': 'pricing',
  '/available-channels': 'pricing',
  '/monitor': 'pricing',
  [SMART_OPS.channelConfig.path]: 'pricing',
  [SMART_OPS.usageDiscount.path]: 'pricing',
  [ADMIN_LINKS.usage.path]: 'requests',
  [SMART_OPS.requestCaptures.path]: 'requests',
  '/usage?view=records': 'requests',
  [SMART_OPS.channelOperations.path]: 'automation',
  [SMART_OPS.accountOps.path]: 'automation',
  [SMART_OPS.accountQuality.path]: 'automation',
  [SMART_OPS.priorityScheduling.path]: 'automation',
  [SMART_OPS.autoConfig.path]: 'automation',
  [SMART_OPS.tokenGuardV2.path]: 'automation',
  [SMART_OPS.aiOps.path]: 'automation',
  [SMART_OPS.controlledExperiments.path]: 'automation',
  [SMART_OPS.pelicanTests.path]: 'automation',
  [SMART_OPS.groupCacheTests.path]: 'automation',
  '/admin/users': 'users',
  [ADMIN_LINKS.subscriptions.path]: 'users',
  [SMART_OPS.collaboration.path]: 'users',
  [SMART_OPS.profitOperations.path]: 'revenue',
  '/admin/orders/dashboard': 'revenue',
  [ADMIN_LINKS.orders.path]: 'revenue',
  '/admin/orders/plans': 'revenue',
  '/admin/orders/coupons': 'revenue',
  '/admin/redeem': 'revenue',
  '/admin/promo-codes': 'revenue',
  [SMART_OPS.lottery.path]: 'revenue',
  '/admin/affiliates/invites': 'affiliates',
  '/admin/affiliates/rebates': 'affiliates',
  '/admin/affiliates/transfers': 'affiliates',
  '/admin/affiliates/agents': 'affiliates',
  ...Object.fromEntries(Object.values(SECURITY_AUDIT).map(({ path }) => [path, 'safety' as const])),
  '/admin/audit-logs': 'safety',
  '/admin/support-tickets': 'messages',
  '/admin/announcements': 'messages',
  [SMART_OPS.qqBot.path]: 'messages',
  '/admin/settings': 'system',
  '/admin/plugins': 'system',
  [SMART_OPS.oauthApps.path]: 'system',
  [SMART_OPS.loadBalancer.path]: 'system',
  '/settings/app-grants': 'system',
  '/settings/mcp': 'system',
}

const sectionOrder: Record<ConsoleWorkspace, SectionKey[]> = {
  supplier: supplierSections.map(item => item.key),
  personal: ['overview', 'keys', 'models', 'usage', 'billing', 'support', 'status', 'create', 'teams', 'rewards', 'integrations', 'account'],
  management: ['overview', 'upstream', 'pricing', 'requests', 'automation', 'users', 'revenue', 'affiliates', 'safety', 'messages', 'system'],
}
/** 导航栏里排在最前、手机底栏也显示的几项。 */
export const primarySections: Record<ConsoleWorkspace, readonly SectionKey[]> = {
  supplier: sectionOrder.supplier,
  personal: ['overview', 'keys', 'models', 'usage'],
  management: ['overview', 'upstream', 'requests', 'users'],
}
// Reached through the avatar menu and search; a top-level link would duplicate them.
const hiddenSections = new Set<SectionKey>(['account'])

function lookup(table: Record<string, SectionKey>, path: string): [SectionKey, number] | undefined {
  const keys = Object.keys(table)
  for (const candidate of [path, path.split('?')[0]!]) {
    const index = keys.indexOf(candidate)
    if (index >= 0) return [table[candidate]!, index]
  }
  return undefined
}

function classifyKnown(path: string, workspace: ConsoleWorkspace): [SectionKey, number] | undefined {
  if (workspace === 'supplier') {
    const item = supplierSections.find(item => item.path === path)
    return item && [item.key, 0]
  }
  if (path.startsWith('/custom/')) return undefined
  const own = workspace === 'personal' ? personalTable : managementTable
  const other = workspace === 'personal' ? managementTable : personalTable
  return lookup(own, path) ?? lookup(other, path)
}

function classify(path: string, workspace: ConsoleWorkspace): [SectionKey, number] {
  return classifyKnown(path, workspace) ?? ['extensions', 0]
}

function itemBadge(item: ConsoleNavItem): number {
  return (item.badge?.() ?? 0) + (item.children?.reduce((sum, child) => sum + itemBadge(child), 0) ?? 0)
}

function withKeywords(item: ConsoleNavItem, parents: string[]): ConsoleNavItem {
  const alias = aliases[item.path] ?? aliases[item.path.split('?')[0]!] ?? ''
  return { ...item, children: undefined, keywords: [item.keywords, ...parents, alias].filter(Boolean).join(' ') }
}

// Source items must already be filtered by permissions, feature flags and run mode.
export function arrangeConsoleSections(
  source: ConsoleNavItem[], workspace: ConsoleWorkspace, text: ConsoleNavigationText,
): ConsoleSection[] {
  const placed: { key: SectionKey; index: number; order: number; tab: ConsoleTab }[] = []
  const visit = (items: ConsoleNavItem[], parents: string[]) => {
    for (const item of items) {
      if (!item.expandOnly) {
        const leaf = withKeywords(item, parents)
        const [key, index] = classify(item.path, workspace)
        placed.push({ key, index, order: placed.length, tab: { item: leaf, path: item.path, label: item.label, matches: [item.path] } })
      }
      if (item.children) visit(item.children, [...parents, item.label])
    }
  }
  visit(source, [])

  const own = sectionOrder[workspace]
  const other = sectionOrder[workspace === 'personal' ? 'management' : 'personal']
  const keys = [...own, ...other.filter(key => !own.includes(key)), 'extensions' as SectionKey]
  return keys.flatMap((key): ConsoleSection[] => {
    const tabs = placed
      .filter(entry => entry.key === key)
      .sort((a, b) => a.index - b.index || a.order - b.order)
      .map(entry => entry.tab)
    if (!tabs.length) return []
    return [{
      key,
      label: workspace === 'supplier' || (workspace === 'personal' && key === 'keys' && tabs.length === 1) ? tabs[0]!.label : text.sections[key],
      path: tabs[0]!.path,
      tabs,
      badge: () => tabs.reduce((sum, tab) => sum + tabBadge(tab), 0),
      hidden: hiddenSections.has(key) || undefined,
    }]
  })
}

export function sectionBadge(section: ConsoleSection): number {
  return section.badge?.() ?? 0
}

export function tabBadge(tab: ConsoleTab): number {
  return itemBadge(tab.item)
}

// Longest matching base path wins; an exact query match breaks ties, so
// /usage?view=records is chosen over analysis when the query says so.
export function resolveConsoleLocation(sections: ConsoleSection[], path: string, query: Record<string, unknown>):
  { section: ConsoleSection; tab: ConsoleTab } | undefined {
  let best: { section: ConsoleSection; tab: ConsoleTab; score: number } | undefined
  for (const section of sections) {
    for (const tab of section.tabs) {
      for (const match of tab.matches) {
        const base = match.split('?')[0]!
        if (path !== base && !path.startsWith(`${base}/`)) continue
        const score = base.length * 2 + (isConsoleLocationActive(match, path, query) ? 1 : 0)
        if (!best || score > best.score) best = { section, tab, score }
      }
    }
  }
  return best && { section: best.section, tab: best.tab }
}

// Search keeps the section → tab hierarchy so results read "Billing / Orders".
export function consoleSearchTree(sections: ConsoleSection[]): ConsoleNavItem[] {
  return sections.map(section => ({
    path: `#console-section-${section.key}`,
    label: section.label,
    icon: null,
    expandOnly: true,
    children: section.tabs.map(tab => tab.item),
  }))
}

export function isConsoleLocationActive(destination: string, currentPath: string, query: Record<string, unknown>): boolean {
  const [path, search] = destination.split('?')
  if (currentPath !== path && !currentPath.startsWith(`${path}/`)) return false
  if (!search) return true
  return [...new URLSearchParams(search)].every(([key, value]) => {
    const actual = key === 'view' && currentPath === '/usage'
      ? usageViewForQuery(query, true) : query[key]
    return actual === value
  })
}

const workspaceQueryValues: Record<string, readonly string[]> = {
  view: ['analysis', 'records'], embedded: ['1'],
  panel: ['profit', 'accounts', 'channels'],
  tab: ['redeem', 'orders', 'general', 'agreement', 'features', 'security', 'users', 'gateway', 'payment', 'email', 'backup'],
  status: ['active', 'inactive', 'enabled', 'disabled', 'success', 'error', 'failed', 'pending', 'paid', 'completed', 'cancelled', 'expired', 'all'],
  platform: ['claude', 'openai', 'gemini', 'antigravity', 'all'],
  type: ['recharge', 'subscription', 'payment', 'all'],
}
function navigableLeaves(items: ConsoleNavItem[]): ConsoleNavItem[] {
  return items.flatMap(item => [...(!item.expandOnly ? [item] : []), ...(item.children ? navigableLeaves(item.children) : [])])
}
// Store only recognized navigation paths and structural filters, never free text,
// API keys, request contents or arbitrary query values.
export function workspaceLocation(path: string, query: Record<string, unknown>, allowed: ConsoleNavItem[]): string | undefined {
  if (!navigableLeaves(allowed).some(item => item.path.split('?')[0] === path)) return undefined
  const clean = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (typeof value !== 'string') continue
    if (workspaceQueryValues[key]?.includes(value) || (['page', 'page_size'].includes(key) && /^[1-9][0-9]{0,5}$/.test(value))) clean.set(key, value)
  }
  if (path === '/model-plaza') clean.set('embedded', '1')
  const search = clean.toString()
  return path + (search ? `?${search}` : '')
}
export function legalWorkspaceDestination(saved: string | null, allowed: ConsoleNavItem[], fallback: string): string {
  if (!saved || !saved.startsWith('/') || saved.startsWith('//') || saved.length > 512) return fallback
  try {
    const parsed = new URL(saved, 'https://console.invalid')
    return workspaceLocation(parsed.pathname, Object.fromEntries(parsed.searchParams), allowed) ?? fallback
  } catch { return fallback }
}
