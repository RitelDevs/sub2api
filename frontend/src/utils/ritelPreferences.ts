export type RitelSharedTheme = 'system' | 'light' | 'dark'
export type RitelSharedLocale = 'en' | 'zh-CN' | 'zh-HK'

export interface RitelSharedPreferences {
  theme: RitelSharedTheme
  locale: RitelSharedLocale
}

declare global {
  interface Window {
    RitelPreferences?: {
      get: () => RitelSharedPreferences & { resolvedTheme?: 'light' | 'dark'; resolvedLocale?: RitelSharedLocale }
      set?: (patch: Partial<RitelSharedPreferences>) => unknown
      subscribe?: (listener: (value: RitelSharedPreferences) => void) => () => void
    }
  }
}

export function normalizeSharedLocale(value: unknown): RitelSharedLocale | null {
  if (typeof value !== 'string') return null
  const parts = value.trim().toLowerCase().replace(/_/g, '-').split('-')
  if (parts[0] === 'en') return 'en'
  if (parts[0] !== 'zh') return null
  if (parts.includes('hans')) return 'zh-CN'
  return parts.some(part => ['hant', 'hk', 'tw', 'mo'].includes(part)) ? 'zh-HK' : 'zh-CN'
}

export function readSharedPreferences(): RitelSharedPreferences {
  const shared = typeof window !== 'undefined' ? window.RitelPreferences?.get?.() : undefined
  if (shared) return { theme: shared.theme, locale: shared.locale }
  let theme: RitelSharedTheme = 'system'
  let locale: RitelSharedLocale = 'en'
  try {
    const savedTheme = localStorage.getItem('ritel-theme')
    if (savedTheme === 'light' || savedTheme === 'dark') theme = savedTheme
    locale = normalizeSharedLocale(localStorage.getItem('ritel-language') || localStorage.getItem('sub2api_locale')) || locale
  } catch {
    // Storage can be unavailable in embedded documents.
  }
  return { theme, locale }
}

export function writeSharedPreferences(patch: Partial<RitelSharedPreferences>) {
  if (typeof window !== 'undefined' && window.RitelPreferences?.set) {
    window.RitelPreferences.set(patch)
    return
  }
  let stored = true
  try {
    if (patch.theme) localStorage.setItem('ritel-theme', patch.theme)
    if (patch.locale) {
      const legacy = patch.locale === 'zh-HK' ? 'zh-Hant-HK' : patch.locale
      localStorage.setItem('ritel-language', legacy)
      localStorage.setItem('sub2api_locale', patch.locale === 'zh-HK' ? 'zh-Hant-HK' : patch.locale === 'zh-CN' ? 'zh' : patch.locale)
    }
  } catch {
    stored = false
  }
  if (stored) window.dispatchEvent(new CustomEvent('ritel:preferences', { detail: readSharedPreferences() }))
}

export function subscribeSharedPreferences(listener: (value: RitelSharedPreferences) => void) {
  if (typeof window === 'undefined') return () => undefined
  const onPreference = (event: Event) => listener({ ...readSharedPreferences(), ...((event as CustomEvent<Partial<RitelSharedPreferences>>).detail || {}) })
  window.addEventListener('ritel:preferences', onPreference)
  const unsubscribeGlobal = window.RitelPreferences?.subscribe?.(listener)
  return () => {
    window.removeEventListener('ritel:preferences', onPreference)
    unsubscribeGlobal?.()
  }
}
