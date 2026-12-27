import { onMounted, onScopeDispose, type Ref } from 'vue'
import { useConsoleResume, type ConsoleResume } from '@/composables/useConsoleResume'
import { browserTimezone } from '@/utils/consoleDisplay'
import { parseDateBoundary } from '@/utils/dateRange'
import { presetRange, type UsageQuery } from './usageQuery'

export type RefreshMode = 'reset' | 'refresh' | 'retry'

export function useUsageRefresh(
  query: Readonly<Ref<UsageQuery>>,
  apply: (state: UsageQuery, mode: RefreshMode, source: 'manual' | 'final' | ConsoleResume) => void,
) {
  let lastReadAt = Date.now()
  let midnight: ReturnType<typeof setTimeout> | undefined

  function refresh(source: 'manual' | ConsoleResume) {
    const state = query.value
    const { start, end, preset } = state
    const range = preset ? presetRange(preset) : null
    const timezone = browserTimezone()
    const zoneChanged = timezone !== state.timezone
    const moved = range && (range.start !== start || range.end !== end)
    const manual = source === 'manual'

    // A date opened from a key remains fixed when its local day ends.
    const boundary = parseDateBoundary(end, true)
    if (!manual && !zoneChanged && !range && end.length === 10 && lastReadAt < boundary.getTime() && boundary.getTime() <= Date.now()) {
      return apply(state, 'refresh', 'final')
    }
    if (!zoneChanged && source === 'resume') {
      if (!moved) return
      if (preset === 'last24Hours' && Math.floor(Date.parse(range.end) / 60000) === Math.floor(Date.parse(end) / 60000)) return
    }
    if (!moved && !zoneChanged && !manual) {
      // A fixed day can still receive records until its exclusive end.
      const complete = !range && boundary.getTime() <= lastReadAt
      if (source === 'online' || complete) return apply(state, 'retry', source)
    }
    const disjoint = moved && (parseDateBoundary(range.start) >= boundary ||
      parseDateBoundary(range.end, true) <= parseDateBoundary(start))
    // Only overlapping windows may keep their loaded pages during revalidation.
    apply({ ...state, ...range, timezone }, zoneChanged || disjoint ? 'reset' : 'refresh', source)
  }

  function schedule(reason?: ConsoleResume) {
    clearTimeout(midnight)
    if (document.hidden) return
    const now = Date.now()
    midnight = setTimeout(() => schedule('resume'), new Date(now).setHours(24, 0, 0, 0) - now)
    if (reason) refresh(reason)
  }
  const pause = () => clearTimeout(midnight)
  useConsoleResume(schedule, pause)
  onMounted(() => schedule())
  onScopeDispose(pause)

  return { markRead: () => { lastReadAt = Date.now() }, refresh: () => refresh('manual') }
}
