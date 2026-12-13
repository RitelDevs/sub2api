import { computed, inject, ref, type InjectionKey, type Ref } from 'vue'
import type { ConsoleDirection } from './appearance'

// Portals receive the active surface through Vue, even when mounted under document.body.
export const consoleAppearanceKey: InjectionKey<Readonly<Ref<ConsoleDirection | undefined>>> = Symbol('consoleAppearance')
export const prismSurfaceKey: InjectionKey<Readonly<Ref<Record<string, string>>>> = Symbol('prismSurface')

interface ActiveOverlaySurface {
  owner: symbol
  direction: ConsoleDirection
  prism?: Record<string, string>
}

const activeOverlaySurface = ref<ActiveOverlaySurface | null>(null)

export function setActiveConsoleOverlay(owner: symbol, direction: ConsoleDirection, prism?: Record<string, string>) {
  activeOverlaySurface.value = { owner, direction, prism }
}

export function clearActiveConsoleOverlay(owner: symbol) {
  if (activeOverlaySurface.value?.owner === owner) activeOverlaySurface.value = null
}

function buildOverlayAttrs(direction: ConsoleDirection | undefined, prism: Record<string, string> | undefined) {
  if (!direction) return {}
  const resolvedPrism = direction === 'prism' ? prism : undefined
  return {
    class: {
      'console-overlay-theme': true,
      'prism-author-home ag-v2-stage': !!resolvedPrism,
      dark: resolvedPrism?.['data-theme'] === 'dark',
    },
    'data-direction': direction,
    ...resolvedPrism,
  }
}

export function useConsoleOverlayAppearance(options?: { fallbackToActive?: boolean }) {
  const direction = inject(consoleAppearanceKey, undefined)
  const surface = inject(prismSurfaceKey, undefined)
  return computed(() => {
    if (direction?.value) return buildOverlayAttrs(direction.value, surface?.value)
    if (options?.fallbackToActive && activeOverlaySurface.value) {
      return buildOverlayAttrs(activeOverlaySurface.value.direction, activeOverlaySurface.value.prism)
    }
    return {}
  })
}
