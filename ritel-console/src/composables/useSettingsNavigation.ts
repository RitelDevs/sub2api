import { nextTick, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { settingsLocation, type SettingsTab } from '@/utils/settingsSearch'

export function focusSetting(target: HTMLElement, block: ScrollLogicalPosition = 'start') {
  for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor instanceof HTMLDetailsElement) ancestor.open = true
  }
  if (target.checkVisibility?.() === false) return false
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex') && target.tagName !== 'SUMMARY') target.tabIndex = -1
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block })
  return true
}

export function focusSettingsLocation(tab: unknown, hash: string, field?: unknown, onHidden?: () => void, root: ParentNode = document) {
  const location = settingsLocation(tab, hash)
  if (!location.linked) return
  const tabButton = root.querySelector<HTMLElement>(`#settings-tab-${location.tab}`)
  const panel = root.querySelector<HTMLElement>(`#settings-panel-${location.tab}`)
  const container = panel ?? tabButton?.closest('form')
  const id = typeof field === 'string' && /^[\w.-]+$/.test(field) ? field : undefined
  function revealField() {
    if (!id) return false
    const target = container?.querySelector<HTMLElement>(`[data-settings-field~="${id}"]`)
    if (!target) return false
    if (target instanceof HTMLDetailsElement) return focusSetting(target.querySelector('summary') ?? target, 'center')
    const choices = target.dataset.settingsField?.split(' ') ?? []
    if (choices.length > 1) {
      const radio = target.querySelectorAll<HTMLElement>('[role="radio"]')[choices.indexOf(id)]
      if (radio) return focusSetting(radio, 'center')
    }
    // Leave native controls in the tab order. Disabled switches still have a readable label.
    const label = target instanceof HTMLButtonElement && target.disabled && target.labels?.[0]
    return focusSetting(label || target, 'center')
  }
  if (revealField()) return
  const fallback = (location.anchor && (panel ?? root).querySelector<HTMLElement>(`#${location.anchor}`))
    || panel?.querySelector<HTMLElement>('[data-settings-start]')
    || (tabButton?.checkVisibility?.() === false ? root.querySelector<HTMLElement>('.settings-mobile') : tabButton)
  if (!fallback) return
  const target = fallback instanceof HTMLDetailsElement ? fallback.querySelector('summary') ?? fallback : fallback
  focusSetting(target)
  if (!id || !container || !onHidden || document.activeElement !== target) return

  // Resource panels can finish after their tab mounts. Stop as soon as the user takes over.
  const observer = new MutationObserver(() => {
    if (document.activeElement !== target || revealField()) stop()
  })
  const timer = window.setTimeout(() => {
    stop()
    if (document.activeElement === target) onHidden()
  }, 1500)
  function stop() {
    observer.disconnect()
    window.clearTimeout(timer)
    document.removeEventListener('focusin', stop)
  }
  document.addEventListener('focusin', stop)
  observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'disabled'] })
  return stop
}

export function useSettingsNavigation() {
  const route = useRoute()
  const router = useRouter()
  const app = useAppStore()
  const { t } = useI18n()
  const activeTab = ref<SettingsTab>(settingsLocation(route.query.tab, route.hash).tab)
  let stop: (() => void) | undefined
  onScopeDispose(() => stop?.())
  function focusLinkedSection(root?: ParentNode) {
    const location = settingsLocation(route.query.tab, route.hash)
    if (location.tab !== activeTab.value || (!location.anchor && !route.query.field)) return
    stop?.()
    stop = focusSettingsLocation(location.tab, route.hash, route.query.field,
      () => app.showInfo(t('common.featureSearch.fieldHidden')), root)
  }
  watch(() => [route.query.tab, route.hash, route.query.field], () => {
    stop?.()
    const tab = settingsLocation(route.query.tab, route.hash).tab
    // SettingsView calls focusLinkedSection after measuring a newly loaded panel.
    if (tab === activeTab.value) void nextTick(focusLinkedSection)
    else activeTab.value = tab
  })

  function selectSettingsTab(tab: SettingsTab) {
    activeTab.value = tab
    void nextTick(() => document.getElementById(`settings-tab-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    void router.replace({ query: { ...route.query, tab, field: undefined }, hash: '' })
  }
  return { activeTab, selectSettingsTab, focusLinkedSection }
}
