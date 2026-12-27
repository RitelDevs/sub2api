import { createI18n } from 'vue-i18n'
import { BRAND_NAME } from '@/utils/branding'
import { createLocaleScopeLoader, type LocaleScope } from './scopes'
import { consoleLocale, readSharedPreferences, subscribeSharedPreferences, writeSharedPreferences } from '@/utils/ritelPreferences'

type LocaleCode = 'en' | 'zh' | 'zh-Hant-HK'

type LocaleMessages = Record<string, any>

const DEFAULT_LOCALE: LocaleCode = 'en'

const scopeLoaders: Record<LocaleScope, Record<LocaleCode, () => Promise<{ default: LocaleMessages }>>> = {
  core: { en: () => import('./locales/en/core'), zh: () => import('./locales/zh/core'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/core') },
  personal: { en: () => import('./locales/en/personal'), zh: () => import('./locales/zh/personal'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/personal') },
  console: { en: () => import('./locales/en/console'), zh: () => import('./locales/zh/console'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/console') },
  supplier: { en: () => import('./locales/en/supplier'), zh: () => import('./locales/zh/supplier'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/supplier') },
  admin: { en: () => import('./locales/en/adminLazy'), zh: () => import('./locales/zh/adminLazy'), 'zh-Hant-HK': () => import('./locales/zh-Hant-HK/adminLazy') }
}

function isLocaleCode(value: string): value is LocaleCode {
  return value === 'en' || value === 'zh' || value === 'zh-Hant-HK'
}

export const i18n = createI18n({
  legacy: false,
  locale: consoleLocale(readSharedPreferences().locale),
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
  await loadLocaleScopes(['core', 'console', 'admin', 'supplier'], locale)
}

let localeSelection = 0
let unsubscribe: (() => void) | undefined

export async function initI18n(scopes: LocaleScope[] = ['core', 'console', 'admin', 'supplier']): Promise<void> {
  const current = getLocale()
  await loadLocaleScopes(scopes, current)
  document.documentElement.setAttribute('lang', current)
  unsubscribe?.()
  let observed = current
  unsubscribe = subscribeSharedPreferences(value => {
    const next = consoleLocale(value.locale)
    if (next === observed) return
    observed = next
    // A second change can return to the current language before the first download finishes.
    if (next === getLocale()) { localeSelection++; return }
    void applyLocale(next, false).catch(() => {
      document.documentElement.lang = getLocale()
    })
  })
}

export function setLocale(locale: string, signal?: AbortSignal): Promise<boolean> {
  return applyLocale(locale, true, signal)
}

async function applyLocale(locale: string, persist: boolean, signal?: AbortSignal): Promise<boolean> {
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
  if (persist) writeSharedPreferences({ locale: locale === 'zh' ? 'zh-CN' : locale === 'zh-Hant-HK' ? 'zh-HK' : 'en' })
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
