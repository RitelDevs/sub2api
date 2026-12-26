import { createI18n } from 'vue-i18n'
import { BRAND_NAME } from '@/utils/branding'
import { createLocaleScopeLoader, type LocaleScope } from './scopes'
import { normalizeSharedLocale, subscribeSharedPreferences, writeSharedPreferences } from '@/utils/ritelPreferences'

type LocaleCode = 'en' | 'zh' | 'zh-Hant-HK'

type LocaleMessages = Record<string, any>

const LOCALE_KEY = 'sub2api_locale'
const DEFAULT_LOCALE: LocaleCode = 'en'

const scopeLoaders: Record<LocaleScope, Record<LocaleCode, () => Promise<{ default: LocaleMessages }>>> = {
  core: { en: () => import('./locales/en/core'), zh: () => import('./locales/zh/core'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/core') },
  personal: { en: () => import('./locales/en/personal'), zh: () => import('./locales/zh/personal'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/personal') },
  console: { en: () => import('./locales/en/console'), zh: () => import('./locales/zh/console'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/console') },
  admin: { en: () => import('./locales/en/adminLazy'), zh: () => import('./locales/zh/adminLazy'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/adminLazy') }
}

function isLocaleCode(value: string): value is LocaleCode {
  return value === 'en' || value === 'zh' || value === 'zh-Hant-HK'
}

function matchLocale(value: string): LocaleCode | null {
  const parts = value.trim().replace(/_/g, '-').toLowerCase().split('-')
  if (parts[0] === 'en') return 'en'
  if (parts[0] !== 'zh') return null
  // An explicit script wins over region (for example zh-Hans-HK).
  if (parts.includes('hans')) return 'zh'
  if (parts.includes('hant')) return 'zh-Hant-HK'
  return parts.some(part => ['hk', 'tw', 'mo'].includes(part)) ? 'zh-Hant-HK' : 'zh'
}

function getDefaultLocale(): LocaleCode {
  let sharedValue: string | null = null
  try {
    sharedValue = localStorage.getItem('ritel-language') || localStorage.getItem('sub2api_locale')
  } catch {
    // Browser preferences below remain available when storage is blocked.
  }
  const shared = normalizeSharedLocale(sharedValue)
  if (shared) return shared === 'zh-CN' ? 'zh' : shared === 'zh-HK' ? 'zh-Hant-HK' : 'en'
  try {
    const saved = localStorage.getItem(LOCALE_KEY)
    const matched = saved ? matchLocale(saved) : null
    if (matched) return matched
  } catch {
    // Storage may be unavailable; browser preferences still work for this visit.
  }

  const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const language of languages) {
    const matched = matchLocale(language)
    if (matched) return matched
  }
  return DEFAULT_LOCALE
}

export const i18n = createI18n({
  legacy: false,
  locale: getDefaultLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: {},
  warnHtmlMessage: false
})

const scopeLoader = createLocaleScopeLoader(async (locale, scope) => {
  const module = await scopeLoaders[scope][locale]()
  i18n.global.mergeLocaleMessage(locale, module.default as LocaleMessages)
})

export async function loadLocaleScopes(scopes: LocaleScope[], locale = getLocale()): Promise<void> {
  await scopeLoader.ensure(locale, scopes)
}

export function prepareRouteLocale(scopes: LocaleScope[]): Promise<void> {
  return scopeLoader.ensure(getLocale(), scopes, 'navigation')
}

export const finishRouteLocale = scopeLoader.finishNavigation

// Preserve the full-catalogue API for isolated components and existing integrations.
export async function loadLocaleMessages(locale: LocaleCode): Promise<void> {
  await loadLocaleScopes(['core', 'console', 'admin'], locale)
}

let localeSelection = 0

export async function initI18n(scopes: LocaleScope[] = ['core', 'console', 'admin']): Promise<void> {
  const current = getLocale()
  await loadLocaleScopes(scopes, current)
  document.documentElement.setAttribute('lang', current)
  subscribeSharedPreferences(value => {
    const shared = normalizeSharedLocale(value.locale)
    const next = shared === 'zh-CN' ? 'zh' : shared === 'zh-HK' ? 'zh-Hant-HK' : 'en'
    if (next !== getLocale()) void setLocale(next)
  })
}

export async function setLocale(locale: string, signal?: AbortSignal): Promise<boolean> {
  if (!isLocaleCode(locale) || signal?.aborted) return false

  const selection = ++localeSelection
  // 同步更新浏览器页签标题，使其跟随语言切换
  const { resolveRouteDocumentTitle } = await import('@/router/title')
  const { default: router } = await import('@/router')
  const { useAppStore } = await import('@/stores/app')
  const { useAuthStore } = await import('@/stores/auth')
  const { useAdminSettingsStore } = await import('@/stores/adminSettings')
  if (selection !== localeSelection || signal?.aborted) return false
  await scopeLoader.ensureActive(locale)
  // Shared downloads can finish after the menu closed or a newer choice won.
  // Commit language, preference and page title together only for a live choice.
  if (selection !== localeSelection || signal?.aborted) return false
  const route = router.currentRoute.value
  const appStore = useAppStore()
  const authStore = useAuthStore()
  const adminSettingsStore = useAdminSettingsStore()
  const customMenuItems = [
    ...(appStore.cachedPublicSettings?.custom_menu_items ?? []),
    ...(authStore.isAdmin ? adminSettingsStore.customMenuItems : []),
  ]
  i18n.global.locale.value = locale
  writeSharedPreferences({ locale: locale === 'zh' ? 'zh-CN' : locale === 'zh-Hant-HK' ? 'zh-HK' : 'en' })
  document.documentElement.setAttribute('lang', locale)
  document.title = resolveRouteDocumentTitle(route, BRAND_NAME, customMenuItems, { observer: authStore.isObserver })
  return true
}

export function getLocale(): LocaleCode {
  const current = i18n.global.locale.value
  return isLocaleCode(current) ? current : DEFAULT_LOCALE
}

export const availableLocales = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'zh-Hant-HK', name: '繁體中文（香港）', flag: '🇭🇰' },
  { code: 'zh', name: '简体中文', flag: '🇨🇳' }
] as const

export default i18n
