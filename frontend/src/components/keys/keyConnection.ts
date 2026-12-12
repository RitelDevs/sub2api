import type { ApiKey, GroupPlatform, PublicSettings } from '@/types'

export interface KeyConnectionProps {
  show: boolean
  apiKey: string
  baseUrl: string
  platform: GroupPlatform | null
  siteName?: string
  allowMessagesDispatch?: boolean
  keyRecord?: ApiKey | null
  publicSettings?: PublicSettings | null
  initialClient?: string
}

async function importPanel() {
  // WebKit can retain a failed dependency on its importing module. Resolve
  // the shared chunks directly so a retry only fetches the interrupted one.
  await Promise.all([
    import('./keyConnectionCopy'),
    import('@/api/codex'),
    import('@/utils/codexQuickConfig'),
    import('file-saver'),
  ])
  return (await import('./KeyConnectionPanel.vue')).default
}

// Share code only. The calling dialog owns all key, profile and model state.
let panel: ReturnType<typeof importPanel> | undefined
export function loadKeyConnectionPanel() {
  panel ??= importPanel().catch(error => {
    panel = undefined
    throw error
  })
  return panel
}
