import { nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { settingsLocation, type SettingsTab } from '@/utils/settingsSearch'

export function focusSetting(target: HTMLElement) {
  for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor instanceof HTMLDetailsElement) ancestor.open = true
  }
  if (!target.hasAttribute('tabindex') && target.tagName !== 'SUMMARY') target.tabIndex = -1
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}

export function focusSettingsLocation(tab: unknown, hash: string, root: ParentNode = document) {
  const location = settingsLocation(tab, hash)
  if (!location.linked) return
  const target = root.querySelector<HTMLElement>(`#${location.anchor ?? `settings-tab-${location.tab}`}`)
    ?? root.querySelector<HTMLElement>(`#settings-panel-${location.tab} [data-settings-start]`)
  if (target) focusSetting(target instanceof HTMLDetailsElement ? target.querySelector('summary') ?? target : target)
}

export function useSettingsNavigation() {
  const route = useRoute()
  const router = useRouter()
  const activeTab = ref<SettingsTab>(settingsLocation(route.query.tab, route.hash).tab)
  function focusLinkedSection(root?: ParentNode) {
    const location = settingsLocation(route.query.tab, route.hash)
    if (location.tab === activeTab.value && location.anchor) focusSettingsLocation(location.tab, route.hash, root)
  }
  watch(() => [route.query.tab, route.hash], () => {
    const tab = settingsLocation(route.query.tab, route.hash).tab
    if (tab === activeTab.value) void nextTick(focusLinkedSection)
    else activeTab.value = tab
  })

  function selectSettingsTab(tab: SettingsTab) {
    activeTab.value = tab
    void nextTick(() => document.getElementById(`settings-tab-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    void router.replace({ query: { ...route.query, tab }, hash: '' })
  }
  return { activeTab, selectSettingsTab, focusLinkedSection }
}
