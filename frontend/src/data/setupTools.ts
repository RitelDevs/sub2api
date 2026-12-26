import { detectMobileDevice } from '@/utils/device'

/** Public installer pages only. Never append a key, model or return URL. */
export const setupTools = {
  magpie: { name: 'Magpie', download: 'https://usemagpie.ai/#get', zh: 'https://usemagpie.ai/zh/#get' },
  ccswitch: { name: 'CC Switch', download: 'https://ccswitch.io/en/download', zh: 'https://ccswitch.io/zh/download' },
} as const
export type SetupTool = keyof typeof setupTools

export function setupDownload(tool: SetupTool, locale: string) {
  return locale.startsWith('zh') ? setupTools[tool].zh : setupTools[tool].download
}

/** A narrow desktop window can still open native protocols. Use device identity, not viewport size. */
export function needsDesktopLink() {
  return typeof navigator !== 'undefined' && detectMobileDevice({ navigator })
}
