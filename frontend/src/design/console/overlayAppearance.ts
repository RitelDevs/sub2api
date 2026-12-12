import { computed, inject, type InjectionKey, type Ref } from 'vue'
import type { ConsoleDirection } from './appearance'

// Portals receive the active surface through Vue, even when mounted under document.body.
export const consoleAppearanceKey: InjectionKey<Readonly<Ref<ConsoleDirection | undefined>>> = Symbol('consoleAppearance')
export const prismSurfaceKey: InjectionKey<Readonly<Ref<Record<string, string>>>> = Symbol('prismSurface')

export function useConsoleOverlayAppearance() {
  const direction = inject(consoleAppearanceKey, undefined)
  const surface = inject(prismSurfaceKey, undefined)
  return computed(() => {
    if (!direction?.value) return {}
    const prism = direction.value === 'prism' ? surface?.value : undefined
    return {
      class: {
        'console-overlay-theme': true,
        'prism-author-home ag-v2-stage': !!prism,
        dark: prism?.['data-theme'] === 'dark',
      },
      'data-direction': direction.value,
      ...prism,
    }
  })
}
