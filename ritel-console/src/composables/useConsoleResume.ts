import { watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { centralSessionError } from '@/utils/centralAccount'

export type ConsoleResume = 'resume' | 'stale' | 'online'

// A tab can receive visibilitychange, focus and pageshow for the same return.
// Consume the absence and any background reconnect just once, without polling.
export function useConsoleResume(resume: (reason: ConsoleResume) => void, pause?: () => void) {
  let hiddenAt = document.hidden ? Date.now() : undefined
  let reconnected = false

  function handle(event?: Event) {
    if (document.hidden) {
      hiddenAt ??= Date.now()
      if (event?.type === 'visibilitychange') pause?.()
      return
    }
    if (navigator.onLine === false) return
    const stale = hiddenAt !== undefined && Date.now() - hiddenAt >= 5 * 60_000
    hiddenAt = undefined
    const reason = stale ? 'stale' : reconnected ? 'online' : 'resume'
    reconnected = false
    resume(reason)
  }

  function reconnect() {
    reconnected = true
    handle()
  }

  // A session outage can block reads while the browser stays online.
  watch(centralSessionError, error => { if (!error) reconnect() })
  useEventListener(document, 'visibilitychange', handle)
  useEventListener(window, ['focus', 'pageshow'], handle)
  useEventListener(window, 'online', reconnect)
}
