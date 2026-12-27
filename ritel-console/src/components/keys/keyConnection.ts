import type { ApiKey, GroupPlatform, PublicSettings } from '@/types'
import type { SetupMode } from '@/data/connectHub'
import type { CodexModelsManifestResult } from '@/api/codex'

export interface CodexQuickConfigSelection {
  model: string
  reasoningEffort?: string
  catalogMode: 'remote' | 'file'
  catalog: CodexModelsManifestResult
}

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
  initialModel?: string
  initialMode?: SetupMode
}

async function importPanel() {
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

export interface FileConfig {
  path: string
  content: string
  hint?: string
}
