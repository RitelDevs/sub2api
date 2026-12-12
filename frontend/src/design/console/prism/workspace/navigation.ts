import { computed, type ComputedRef, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildFeatureSearchEntries, searchFeatures } from '@/utils/featureSearch'
import type { ConsoleDestination } from '../../appearance'
import type { ConsoleSection } from '@/navigation/consoleNavigation'

export interface PrismNavigation {
  items: ComputedRef<readonly ConsoleDestination[]>
  lookup: ComputedRef<readonly ConsoleDestination[]>
  navigate: (id: string) => void
}
export const prismNavigationKey: InjectionKey<PrismNavigation> = Symbol('prism-navigation')
export const prismLookupKey: InjectionKey<PrismNavigation['lookup']> = Symbol('prism-lookup')
export const prismBackdropKey: InjectionKey<boolean> = Symbol('prism-backdrop')

export function searchPrismPages(items: readonly ConsoleDestination[], query: string) {
  if (!query.trim()) return items
  const pages = new Map(items.map(item => [item.id, item]))
  const entries = buildFeatureSearchEntries(items.map(({ id, label, keywords }) => ({ path: id, label, keywords })))
  return searchFeatures(entries, query).map(entry => pages.get(entry.path)!)
}

const labels = {
  en: {
    studio: 'Studio',
    pages: 'Workspace',
    inspect: 'Inspection',
    search: 'Find a page',
    prompt: 'Where would you like to go?',
    open: 'Open',
    empty: 'No matching pages',
    more: 'All navigation',
    show: 'Open navigation',
    close: 'Close navigation',
    expand: 'Expand sidebar',
    collapse: 'Collapse sidebar',
    light: 'Daylight',
    dark: 'Dark',
    edition: 'Prism edition',
    source: 'Source code',
    next: 'Go to page',
    go: 'Jump to',
    record: 'Request records',
    overview: 'Overview',
    analytics: 'Usage analytics',
    keys: 'API keys',
    accounts: 'Upstream accounts',
    admin: 'Management',
  },
  zh: {
    studio: 'Studio',
    pages: '工作区',
    inspect: '管理工具',
    search: '查找页面',
    prompt: '想查看哪个页面？',
    open: '打开',
    empty: '没有匹配的页面',
    more: '全部导航',
    show: '打开导航',
    close: '关闭导航',
    expand: '展开侧栏',
    collapse: '收起侧栏',
    light: '日光',
    dark: '深色',
    edition: '棱镜工作台',
    source: '源码',
    next: '前往页面',
    go: '快速前往',
    record: '请求记录',
    overview: '总览',
    analytics: '用量分析',
    keys: 'API 密钥',
    accounts: '上游账号',
    admin: '管理总览',
  },
  hk: {
    studio: 'Studio',
    pages: '工作區',
    inspect: '管理工具',
    search: '尋找頁面',
    prompt: '想查看哪個頁面？',
    open: '開啟',
    empty: '沒有符合條件的頁面',
    more: '全部導覽',
    show: '開啟導覽',
    close: '關閉導覽',
    expand: '展開側欄',
    collapse: '收起側欄',
    light: '日光',
    dark: '深色',
    edition: '稜鏡工作台',
    source: '原始碼',
    next: '前往頁面',
    go: '快速前往',
    record: '請求記錄',
    overview: '總覽',
    analytics: '用量分析',
    keys: 'API 密鑰',
    accounts: '上游帳號',
    admin: '管理總覽',
  },
}
export function usePrismLabels() {
  const { locale } = useI18n()
  return computed(() =>
    locale.value === 'zh-Hant-HK' ? labels.hk : locale.value.startsWith('zh') ? labels.zh : labels.en,
  )
}

// Shortcuts are a subset of the role-filtered navigation, including the query-specific usage views.
export const prismPages = [
  { path: '/dashboard', id: 'overview', title: 'overview', icon: 'grid' },
  { path: '/usage?view=analysis', id: 'analytics', title: 'analytics', icon: 'chart' },
  { path: '/usage?view=records', id: 'records', title: 'record', icon: 'document' },
  { path: '/keys', id: 'keys', title: 'keys', icon: 'key' },
  { path: '/admin/dashboard', id: 'admin-overview', title: 'admin', icon: 'grid' },
  { path: '/admin/usage', id: 'admin-records', title: 'record', icon: 'document' },
  { path: '/admin/accounts', id: 'accounts', title: 'accounts', icon: 'server' },
] as const

export function authorizedPrismPages(sections: readonly ConsoleSection[]) {
  const paths = new Set(sections.flatMap(section => section.tabs.flatMap(tab => tab.matches)))
  return prismPages.filter(page => paths.has(page.path))
}

export function supportsPrismPath(path: string) {
  return prismPages.some((page) => page.path.split('?')[0] === path.split('?')[0])
}
