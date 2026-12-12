<template>
  <div>
    <a href="#console-main" class="console-skip" :inert="app.mobileOpen || undefined" @click.prevent="focusMain">{{ skipLabel }}</a>
    <AppSidebar :prism="direction === 'prism'" />
    <ConsoleFrame
      :direction="direction" :items="destinations" :lookup="lookup" :active-id="currentId"
      :brand-label="app.siteName || BRAND_NAME" :brand-logo="brandLogo" :home-href="homeHref"
      :nav-label="navText.navigation" :menu-label="t('common.toggleMenu')" :inert="app.mobileOpen || undefined"
      :menu-expanded="app.mobileOpen" menu-controls="console-sidebar"
      :spectrum="workspace === 'personal' && direction === 'prism'"
      @navigate="navigate" @menu="app.setMobileOpen(true)"
    >
      <template #tools>
        <div class="material-utilities">
          <ConsoleUtilities :compact="usesFloatingConsole(direction)" :show-search="direction !== 'prism'">
            <template #account>
              <div v-if="direction !== 'prism'" class="account-appearance">
                <span>{{ copy.label }}</span>
                <AppearancePicker :model-value="direction" :locale="locale" @update:model-value="changeDirection" />
              </div>
              <button class="dropdown-item w-full" type="button" @click="switchConsole(router, null)">{{ copy.classic }}</button>
            </template>
          </ConsoleUtilities>
        </div>
      </template>
      <template v-if="$slots.activity" #activity><slot name="activity" /></template>
      <ConsolePageTitle v-if="showPageTitle" />
      <slot />
    </ConsoleFrame>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleSectionIcon } from '@/navigation/consoleSectionIcon'
import { buildFeatureSearchEntries } from '@/utils/featureSearch'
import { withSettingsSearch } from '@/utils/settingsSearch'
import { BRAND_LOGO, BRAND_NAME } from '@/utils/branding'
import { sanitizeUrl } from '@/utils/url'
import { usesFloatingConsole, consoleAppearanceLocation, consoleAppearanceText, switchConsole, type ConsoleDestination, type ConsoleDirection } from '@/design/console/appearance'
import { prismPages, usePrismLabels } from '@/design/console/prism/workspace/navigation'
import { usageViewForQuery } from '@/views/user/usageLocation'
import AppearancePicker from '@/design/console/AppearancePicker.vue'
import ConsoleFrame from '@/design/console/ConsoleFrame.vue'
import '@/design/console/overlays.css'
import AppSidebar from './AppSidebar.vue'
import ConsolePageTitle from './ConsolePageTitle.vue'
import ConsoleUtilities from './ConsoleUtilities.vue'

const props = defineProps<{ direction: ConsoleDirection; showPageTitle: boolean; skipLabel: string }>()
const app = useAppStore()
const brandLogo = computed(() => props.direction === 'prism'
  ? sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }) || BRAND_LOGO
  : BRAND_LOGO)
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const copy = computed(() => consoleAppearanceText(locale.value))
const { sections, searchItems, activeLocation, navText, homePath, handleNavigate, workspace } = useConsoleNav()
const sectionDestinations = computed<ConsoleDestination[]>(() => sections.value.filter(section => !section.hidden).map(section => ({
  id: section.key, label: section.label, icon: consoleSectionIcon(section.key),
  href: router.resolve(section.path === route.path ? consoleAppearanceLocation(route, props.direction) : section.path).href,
})))

const prismCopy = usePrismLabels()
const permittedPrismPages = computed(() => {
  const tabs = new Set(sections.value.flatMap(section => section.tabs.flatMap(tab => tab.matches)))
  return prismPages.filter(page => tabs.has(page.path))
})
function prismLocation(path:string) {
  const target = router.resolve(path)
  const query = { ...target.query }
  if (route.query.appearance === 'prism' || workspace.value === 'management') query.appearance = 'prism'
  return {path:target.path, query, hash:target.hash}
}
const destinations = computed<ConsoleDestination[]>(() => props.direction === 'prism'
  ? permittedPrismPages.value.map(page => ({id:page.id, label:prismCopy.value[page.title], icon:page.icon, href:router.resolve(prismLocation(page.path)).href}))
  : sectionDestinations.value)
const lookup = computed<ConsoleDestination[]>(() => {
  if (props.direction !== 'prism') return destinations.value
  const entries = buildFeatureSearchEntries(withSettingsSearch(searchItems.value, t, locale.value))
  const icons = new Map<string, ConsoleDestination['icon']>()
  for (const section of sections.value) {
    const icon = consoleSectionIcon(section.key)
    for (const tab of section.tabs) {
      for (const path of tab.matches) icons.set(path, icon)
    }
  }
  return entries.filter(entry => entry.path.startsWith('/')).map(({ path, label, keywords }) => {
    const page = permittedPrismPages.value.find(item => item.path === path)
    if (page) return { id: page.id, label: prismCopy.value[page.title], icon: page.icon, keywords }
    return { id: `route:${path}`, label, icon: icons.get(path) ?? icons.get(path.split('?')[0]), keywords }
  })
})
const currentId = computed(() => {
  if (props.direction !== 'prism') return activeLocation.value?.section.key ?? ''
  if (route.path === '/usage') {
    return usageViewForQuery(route.query, true) === 'analysis' ? 'analytics' : 'records'
  }
  return permittedPrismPages.value.find(page => page.path === route.path)?.id ?? ''
})
const homeHref = computed(() => router.resolve(props.direction === 'prism' ? prismLocation(homePath.value) : homePath.value).href)

function changeDirection(direction: ConsoleDirection) {
  void switchConsole(router, direction)
}

function navigate(id: string) {
  if (props.direction === 'prism') {
    const page = permittedPrismPages.value.find(item => item.id === id)
    if (page) { handleNavigate(page.path); void router.push(prismLocation(page.path)) }
    else if (id.startsWith('route:') && lookup.value.some(item => item.id === id)) {
      const path = id.slice(6)
      handleNavigate(path)
      void router.push(path)
    }
    return
  }
  const section = sections.value.find(section => section.key === id && !section.hidden)
  if (!section) return
  handleNavigate(section.path)
  if (route.path !== section.path) void router.push(section.path)
}

function focusMain() { document.getElementById('console-main')?.focus({ preventScroll: true }) }
</script>

<style scoped>
.material-utilities { display: flex; align-items: center; gap: 4px; }
.account-appearance { display: grid; gap: 7px; margin: 5px 0; padding: 9px 13px 12px; border-block: 1px solid var(--console-line); }
.account-appearance > span { color: var(--console-muted); font: 500 .8rem/1.4 var(--console-font); }
</style>
