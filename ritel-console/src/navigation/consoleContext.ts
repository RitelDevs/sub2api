import { computed, inject, type InjectionKey } from 'vue'
import type { ConsoleNavSource } from './useConsoleNavSource'

export const ConsoleNavSourceKey: InjectionKey<ConsoleNavSource> = Symbol('consoleNavSource')

/** A contextual shortcut only exists if the current shell offers that destination. */
export function useConsoleDestination(path: string, standalone = false) {
  const source = inject(ConsoleNavSourceKey, null)
  return computed(() => source?.sections.value.some(section => section.tabs.some(tab => tab.path === path)) ?? standalone)
}
