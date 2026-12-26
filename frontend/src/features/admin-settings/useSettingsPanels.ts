import { shallowReactive, watch, type Component, type Ref } from 'vue'
import type { SettingsTab } from '@/utils/settingsSearch'
import { panelLoaders } from './settingsTabRegistry'

// Retain visited editors and their local drafts for the lifetime of this route only.
export function useSettingsPanels(active: Ref<SettingsTab>) {
  const panels = shallowReactive<Partial<Record<SettingsTab, Component>>>({})
  const failed = shallowReactive(new Set<SettingsTab>())
  const pending = new Set<SettingsTab>()
  async function open(tab: SettingsTab) {
    if (panels[tab] || pending.has(tab)) return
    failed.delete(tab)
    pending.add(tab)
    try {
      const module = await panelLoaders[tab]()
      if (active.value === tab) panels[tab] = module.default
    } catch {
      failed.add(tab)
    } finally {
      pending.delete(tab)
    }
  }
  watch(active, open, { immediate: true })
  return { panels, failed, retry: () => open(active.value) }
}
