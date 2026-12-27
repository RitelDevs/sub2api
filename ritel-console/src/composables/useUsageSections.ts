import { onScopeDispose, shallowReactive } from 'vue'

export function useUsageSections<Section extends string>() {
  const analyticsErrors = shallowReactive(new Set<Section>())
  const analyticsRequests = shallowReactive(new Map<Section, AbortController>())

  async function loadSection<T>(
    section: Section,
    request: (signal: AbortSignal) => Promise<T>,
    apply: (data: T) => void,
    onFailure?: () => void,
  ) {
    analyticsRequests.get(section)?.abort()
    const controller = new AbortController()
    analyticsRequests.set(section, controller)
    analyticsErrors.delete(section)
    try {
      const data = await request(controller.signal)
      if (!controller.signal.aborted) apply(data)
    } catch (error) {
      if (controller.signal.aborted) return
      analyticsErrors.add(section)
      onFailure?.()
      console.error(`Failed to load usage ${section}:`, error)
    } finally {
      if (analyticsRequests.get(section) === controller) analyticsRequests.delete(section)
    }
  }

  function cancelSection(section: Section) {
    analyticsRequests.get(section)?.abort()
    analyticsRequests.delete(section)
  }

  function cancelSections() {
    for (const controller of analyticsRequests.values()) controller.abort()
    analyticsRequests.clear()
    analyticsErrors.clear()
  }

  onScopeDispose(cancelSections)
  return { analyticsErrors, analyticsRequests, loadSection, cancelSection, cancelSections }
}
