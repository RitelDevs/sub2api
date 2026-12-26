import { shallowRef, watch, type WatchSource } from 'vue'
import type { SetupTool } from '@/data/setupTools'

// No desktop protocol acknowledges completion. Never log or retain the URL, even on errors.
export function useToolImport(context: WatchSource[]) {
  const attempt = shallowRef<{ tool: SetupTool; target: string; time: number; failed: boolean }>()
  watch(context, () => { attempt.value = undefined })
  function launch(tool: SetupTool, target: string, build: () => string) {
    const last = attempt.value
    const time = performance.now()
    if (last?.tool === tool && last.target === target && !last.failed && time - last.time < 700) return
    try {
      const url = build()
      if (tool === 'magpie') window.open(url, '_blank', 'noopener,noreferrer')
      else window.open(url, '_self')
      attempt.value = { tool, target, time, failed: false }
    } catch {
      attempt.value = { tool, target, time, failed: true }
    }
  }
  return { attempt, launch }
}
