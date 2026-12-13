import { computed, readonly, watch } from 'vue'
import { createGlobalState, useMediaQuery, useStorage } from '@vueuse/core'
import { setTheme as setGlobalTheme, THEME_STORAGE_KEY, useTheme, type ThemePreference } from '@/composables/useTheme'

export const palettes = ['alabaster', 'crystal', 'charcoal', 'obsidian'] as const
export const scenes = ['full', 'focus', 'eco'] as const
export type PrismPalette = typeof palettes[number]
export type PrismScene = typeof scenes[number]

const storageOptions = {
  writeDefaults: false,
  onError() { /* Storage may be unavailable or read-only in a preview. VueUse retains the current ref. */ },
}

export const usePrismPreferences = createGlobalState(() => {
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const globalTheme = useTheme()
  const initialMode = (() => {
    try {
      const savedPrism = localStorage.getItem('ritel-prism-scheme')
      if (savedPrism === 'light' || savedPrism === 'dark' || savedPrism === 'system') return savedPrism
      const savedVisitor = localStorage.getItem('theme')
      if (savedVisitor === 'light' || savedVisitor === 'dark' || savedVisitor === 'system') return savedVisitor
      const explicitGlobal = localStorage.getItem(THEME_STORAGE_KEY)
      if (explicitGlobal === 'light' || explicitGlobal === 'dark' || explicitGlobal === 'system') return explicitGlobal
    } catch { /* Ignore storage errors in restricted environments. */ }
    return 'dark'
  })()
  const mode = useStorage<ThemePreference>('ritel-prism-scheme', initialMode, undefined, storageOptions)
  const night = computed(() => mode.value === 'system' ? systemDark.value : mode.value === 'dark')
  let syncingTheme = false
  function applyUnifiedTheme(value: ThemePreference) {
    mode.value = value
    if (!syncingTheme && globalTheme.preference.value !== value) {
      syncingTheme = true
      try { setGlobalTheme(value) } finally { syncingTheme = false }
    }
  }
  watch(() => globalTheme.preference.value, (next) => {
    if (!syncingTheme && mode.value !== next) {
      syncingTheme = true
      try { mode.value = next } finally { syncingTheme = false }
    }
  })
  const theme = { preference: readonly(mode), resolvedTheme: computed(() => night.value ? 'dark' as const : 'light' as const), setTheme: applyUnifiedTheme }
  const family = useStorage('ritel-prism-family', 'cool', undefined, storageOptions)
  const storedScene = useStorage('ritel-prism-scene', 'full', undefined, storageOptions)
  const keycaps = useStorage('ritel-prism-keycaps', false, undefined, storageOptions)
  const collapsed = useStorage('ritel-prism-collapsed', false, undefined, storageOptions)
  const palette = computed<PrismPalette>(() => {
    const warm = family.value !== 'cool'
    return theme.resolvedTheme.value === 'dark' ? (warm ? 'charcoal' : 'obsidian') : (warm ? 'alabaster' : 'crystal')
  })
  const scene = computed<PrismScene>({
    get: () => scenes.find(item => item === storedScene.value) ?? 'full',
    set: value => { storedScene.value = value },
  })
  function choosePalette(value: PrismPalette) {
    family.value = value === 'alabaster' || value === 'charcoal' ? 'warm' : 'cool'
    theme.setTheme(value === 'obsidian' || value === 'charcoal' ? 'dark' : 'light')
  }
  const surface = computed(() => ({ 'data-prism-palette': palette.value, 'data-prism-scene': scene.value, 'data-theme': night.value ? 'dark' : 'light', 'data-palette': family.value === 'warm' ? 'warm' : 'obsidian', 'data-light-preset': family.value === 'warm' ? 'alabaster' : 'crystal' }))
  return { palette, scene, keycaps, collapsed, surface, choosePalette, theme, night }
})

const text = {
  en: { controls: 'Prism optics', palette: 'Palette', alabaster: 'Warm Alabaster', crystal: 'Daylight Crystal', charcoal: 'Warm Charcoal', obsidian: 'Obsidian Dark', scene: 'Scene', full: 'Full visuals', focus: 'Deep focus', eco: 'Silent eco', system: 'Follow system light and dark', models: 'Model keyboard', flat: 'Flat', depth: '3D keys', find: 'Find a model', noMatches: 'No matching models', clear: 'Clear search', close: 'Close', quota: 'Key quota', credit: 'Visual reference', wallpaper: 'Local wallpaper', chooseFile: 'Choose an image or video', clearFile: 'Remove', opacity: 'Opacity', dim: 'Dim', blur: 'Blur', session: 'Used for this visit on this device.', decode: 'This browser could not display that file.', unsupported: 'Choose a PNG, JPEG, WebP, GIF, AVIF, MP4 or WebM file.' },
  zh: { controls: '棱镜光学', palette: '配色', alabaster: '暖白石', crystal: '日光水晶', charcoal: '暖炭', obsidian: '黑曜石', scene: '场景', full: '完整光效', focus: '专注', eco: '静默省电', system: '跟随系统深浅色', models: '模型键盘', flat: '平面', depth: '立体键帽', find: '搜索模型', noMatches: '没有匹配的模型', clear: '清空搜索', close: '关闭', quota: '密钥额度', credit: '视觉参考', wallpaper: '本地壁纸', chooseFile: '选择图片或视频', clearFile: '移除', opacity: '不透明度', dim: '压暗', blur: '模糊', session: '文件仅在本机此次浏览中使用。', decode: '浏览器无法显示这个文件。', unsupported: '请选择 PNG、JPEG、WebP、GIF、AVIF、MP4 或 WebM 文件。' },
  hk: { controls: '稜鏡光學', palette: '配色', alabaster: '暖白石', crystal: '日光水晶', charcoal: '暖炭', obsidian: '黑曜石', scene: '場景', full: '完整光效', focus: '專注', eco: '靜默省電', system: '跟隨系統深淺色', models: '模型鍵盤', flat: '平面', depth: '立體鍵帽', find: '搜尋模型', noMatches: '沒有符合條件的模型', clear: '清除搜尋', close: '關閉', quota: '密鑰額度', credit: '視覺參考', wallpaper: '本機桌布', chooseFile: '選擇圖片或影片', clearFile: '移除', opacity: '不透明度', dim: '調暗', blur: '模糊', session: '檔案僅於本機此次瀏覽中使用。', decode: '瀏覽器無法顯示這個檔案。', unsupported: '請選擇 PNG、JPEG、WebP、GIF、AVIF、MP4 或 WebM 檔案。' },
}
export function prismText(locale = 'en') {
  if (locale === 'zh-Hant-HK') return text.hk
  return locale.startsWith('zh') ? text.zh : text.en
}
