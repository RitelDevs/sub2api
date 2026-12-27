/* Ritel.SI shared preference contract v1. Load synchronously in <head>. */
(function () {
  'use strict';
  const COOKIE = 'ritel_preferences';
  const MARKER = 'ritel-preferences-migrated-v1';
  const config = window.RitelPreferencesConfig || {};
  const themeOnly = document.currentScript?.hasAttribute('data-theme-only');
  const localOnly = location.protocol === 'file:' || navigator.cookieEnabled === false;
  const themeKeys = [...new Set(['ritel-theme', ...(config.themeKeys || [])])];
  const localeKeys = [...new Set(['ritel-language', ...(config.localeKeys || [])])];
  const media = matchMedia('(prefers-color-scheme: dark)');
  const listeners = new Set();
  const themes = ['system', 'light', 'dark'];
  function normalizeLocale(value) {
    if (typeof value !== 'string') return null;
    const parts = value.trim().toLowerCase().replace(/_/g, '-').split('-');
    if (parts[0] === 'en') return 'en';
    if (parts[0] !== 'zh') return null;
    if (parts.includes('hans')) return 'zh-CN';
    return parts.some(p => ['hant', 'hk', 'tw', 'mo'].includes(p)) ? 'zh-HK' : 'zh-CN';
  }
  function browserLocale() {
    for (const value of navigator.languages?.length ? navigator.languages : [navigator.language]) {
      const locale = normalizeLocale(value);
      if (locale) return locale;
    }
    return 'en';
  }
  function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function write(key, value) {
    try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* Cookie remains usable when storage is blocked. */ }
  }
  function cookie() {
    if (localOnly) return {present:false};
    let value;
    try { value = document.cookie; } catch { return {present:false}; }
    const entry = value.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
    if (!entry) return {present:false};
    try {
      const parsed = JSON.parse(decodeURIComponent(entry.slice(COOKIE.length + 1)));
      if (parsed && themes.includes(parsed.theme) && normalizeLocale(parsed.locale)) {
        return {present:true, value:{theme:parsed.theme, locale:normalizeLocale(parsed.locale)}};
      }
    } catch { /* A malformed cookie resolves to automatic preferences. */ }
    return {present:true};
  }
  function saveCookie(value) {
    if (localOnly) return;
    const host = location.hostname;
    const domain = host === 'ritel.si' || host.endsWith('.ritel.si') ? '; Domain=.ritel.si' : '';
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    try {
      document.cookie = COOKIE + '=' + encodeURIComponent(JSON.stringify(value)) + domain + '; Path=/; Max-Age=31536000; SameSite=Lax' + secure;
    } catch { /* Storage may be restricted in a sandboxed preview. */ }
  }
  function mirror(value) {
    themeKeys.forEach(key => write(key, value.theme));
    // Preserve the legacy HK spelling used by existing Ritel.SI static sites.
    localeKeys.forEach(key => write(key, value.locale === 'zh-HK' ? 'zh-Hant-HK' : value.locale));
    write(MARKER, '1');
  }
  function resolve() {
    const saved = cookie();
    if (saved.present) {
      write(MARKER, '1');
      return saved.value || {theme:'system', locale:browserLocale()};
    }
    if (localOnly || read(MARKER) !== '1') {
      const theme = themeKeys.map(read).find(value => themes.includes(value));
      const locale = localeKeys.map(read).map(normalizeLocale).find(Boolean);
      write(MARKER, '1');
      if (theme || locale) {
        const migrated = {theme:theme || 'system', locale:locale || browserLocale()};
        saveCookie(migrated);
        return migrated;
      }
    }
    return {theme:'system', locale:browserLocale()};
  }
  let preference = resolve();
  let lastState = '';
  function get() {
    return {...preference, resolvedTheme:preference.theme === 'system' ? (media.matches ? 'dark' : 'light') : preference.theme,
      resolvedLocale:preference.locale};
  }
  function apply() {
    const state = get();
    document.documentElement.classList.toggle('dark', state.resolvedTheme === 'dark');
    document.documentElement.dataset.theme = state.theme;
    if (!themeOnly) document.documentElement.lang = state.resolvedLocale;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = state.resolvedTheme === 'dark' ? '#191415' : '#fff8f7';
    const signature = JSON.stringify(state);
    if (signature !== lastState) {
      lastState = signature;
      listeners.forEach(fn => fn({...state}));
      window.dispatchEvent(new CustomEvent('ritel:preferences', {detail:{...state}}));
    }
  }
  function refresh() { preference = resolve(); mirror(preference); apply(); }
  function set(patch) {
    const current = resolve();
    if (Object.hasOwn(patch, 'theme') && !themes.includes(patch.theme)) throw new TypeError('Invalid Ritel.SI theme');
    if (Object.hasOwn(patch, 'locale') && !normalizeLocale(patch.locale)) throw new TypeError('Invalid Ritel.SI locale');
    preference = {theme:patch.theme ?? current.theme,
      locale:Object.hasOwn(patch, 'locale') ? normalizeLocale(patch.locale) : current.locale};
    saveCookie(preference); mirror(preference); apply();
    return get();
  }
  function subscribe(fn) { listeners.add(fn); fn(get()); return () => listeners.delete(fn); }
  window.RitelPreferences = {get, set, subscribe, refresh, normalizeLocale, cookieName:COOKIE};
  mirror(preference); apply();
  media.addEventListener('change', apply);
  addEventListener('languagechange', refresh);
  addEventListener('focus', refresh);
  addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  addEventListener('storage', event => { if (event.key === MARKER || event.key === null || themeKeys.includes(event.key) || localeKeys.includes(event.key)) refresh(); });
})();
