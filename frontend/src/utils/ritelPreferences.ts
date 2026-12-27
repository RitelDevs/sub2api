export type RitelSharedTheme = 'system' | 'light' | 'dark'
export type RitelSharedLocale = 'en' | 'zh-CN' | 'zh-HK'

export interface RitelSharedPreferences {
  theme: RitelSharedTheme
  locale: RitelSharedLocale
}

type Listener = (value: RitelSharedPreferences) => void

declare global {
  interface Window {
    RitelPreferences?: {
      get: () => RitelSharedPreferences
      set: (patch: Partial<RitelSharedPreferences>) => void
      subscribe: (listener: Listener) => () => void
    }
  }
}

function normalizeLocale(value: string | null): RitelSharedLocale | null {
  const parts = value?.trim().toLowerCase().replace(/_/g, '-').split('-')
  if (parts?.[0] === 'en') return 'en'
  if (parts?.[0] !== 'zh') return null
  if (parts.includes('hans')) return 'zh-CN'
  return parts.some(part => ['hant', 'hk', 'tw', 'mo'].includes(part)) ? 'zh-HK' : 'zh-CN'
}

export function consoleLocale(locale: RitelSharedLocale) {
  return locale === 'zh-CN' ? 'zh' : locale === 'zh-HK' ? 'zh-Hant-HK' : 'en'
}

// The synchronous shared script owns cookie migration and tab synchronization.
// Keep the console usable if a cached/offline page cannot load that script.
export function readSharedPreferences(): RitelSharedPreferences {
  if (typeof window !== 'undefined' && window.RitelPreferences) return window.RitelPreferences.get()
  let theme: RitelSharedTheme = 'system'
  try {
    const saved = localStorage.getItem('ritel-theme')
    if (saved === 'light' || saved === 'dark') theme = saved
    const locale = normalizeLocale(localStorage.getItem('ritel-language')) ?? normalizeLocale(localStorage.getItem('sub2api_locale'))
    if (locale) return { theme, locale }
  } catch { /* Browser preferences remain available. */ }
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  return { theme, locale: languages.map(normalizeLocale).find(value => value !== null) ?? 'en' }
}

export function writeSharedPreferences(patch: Partial<RitelSharedPreferences>) {
  if (window.RitelPreferences) return window.RitelPreferences.set(patch)
  try {
    if (patch.theme) localStorage.setItem('ritel-theme', patch.theme)
    if (patch.locale) {
      localStorage.setItem('ritel-language', patch.locale === 'zh-HK' ? 'zh-Hant-HK' : patch.locale)
      localStorage.setItem('sub2api_locale', consoleLocale(patch.locale))
    }
  } catch { /* Keep the selection for this visit. */ }
}

export function subscribeSharedPreferences(listener: Listener) {
  return window.RitelPreferences?.subscribe(listener)
}
