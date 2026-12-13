<script setup lang="ts">
import { computed, inject, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { ConsoleDirection } from '@/design/console/appearance'
import { skipUnavailableEffect } from '@/design/console/prism/optionalEffect'
import { authorizedPrismPages, supportsPrismPath, usePrismLabels } from '@/design/console/prism/workspace/navigation'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleProductLinks, isConsoleLocationActive, prepareConsoleMenuKey, sectionBadge } from '@/navigation/consoleNavigation'
import { usePrismPreferences } from '@/design/console/prism/preferences'
import { useAppStore, useAuthStore } from '@/stores'
import { consoleShellCopy, formatNavBadge } from '@/utils/consoleShellUi'
import { sanitizeUrl } from '@/utils/url'
import { createSvgSanitizer } from '@/utils/svgSanitizer'
import { usageViewForQuery } from '@/router/usageNavigation'

const props = defineProps<{ direction?: ConsoleDirection }>()
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const auth = useAuthStore()
const { sections, navText, workspace, workspaceOptions, switchWorkspace, handleNavigate, activeLocation } = useConsoleNav()
const labels = usePrismLabels()
const prepareMenu = inject(prepareConsoleMenuKey, null)
const copy = computed(() => consoleShellCopy(locale.value))
const docUrl = computed(() => sanitizeUrl(app.docUrl))
const menuId = `console-destinations-${useId()}`
const navigation = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const open = ref(false)
const primary = computed(() => authorizedPrismPages(sections.value))
const activePath = computed(() => {
  if (route.path === '/usage') return `/usage?view=${usageViewForQuery(route.query, props.direction === 'prism')}`
  const tab = activeLocation.value?.tab
  return tab?.matches.find(path => isConsoleLocationActive(path, route.path, route.query)) ?? tab?.path
})
const selected = computed(() => primary.value.findIndex(page => page.path === activePath.value))
const unread = computed(() => sections.value.reduce((total, section) => total + sectionBadge(section), 0))
const groups = computed(() => {
  const shortcuts = new Set<string>(primary.value.map(page => page.path))
  return sections.value
    .filter(section => !section.hidden)
    .map(section => ({
      ...section,
      links: section.tabs.flatMap(tab => tab.children ?? [tab.item]).filter(item => !shortcuts.has(item.path)),
    }))
    .filter(group => group.links.length)
})
const { night: prismNight, theme: prismTheme } = usePrismPreferences()
const mobileThemeLabel = computed(() => prismNight.value ? labels.value.light : labels.value.dark)
function toggleMobilePrismTheme() {
  prismTheme.setTheme(prismNight.value ? 'light' : 'dark')
}
const sanitizeSvg = shallowRef<ReturnType<typeof createSvgSanitizer>>()
watch(() => open.value && groups.value.some(group => group.links.some(item => item.iconSvg)), async needed => {
  if (!needed || sanitizeSvg.value) return
  const purifier = await import('dompurify').catch(skipUnavailableEffect)
  if (purifier) sanitizeSvg.value = createSvgSanitizer(purifier.default)
})
const notices: Record<string, string> = {
  '/admin/settings': NEW_FEATURE_NOTICES.protocolFeatureSwitches,
  '/settings/mcp': NEW_FEATURE_NOTICES.managementMCP,
  '/admin/ai-ops': NEW_FEATURE_NOTICES.aiOpsCodex,
  '/admin/auto-config': NEW_FEATURE_NOTICES.oauthInitialModelSelection,
  '/admin/account-quality': NEW_FEATURE_NOTICES.qualityRetestRest,
  '/admin/channel-operations': NEW_FEATURE_NOTICES.matureProviders,
  '/admin/profit-operations': NEW_FEATURE_NOTICES.providerProfit,
  '/admin/qqbot/overview': NEW_FEATURE_NOTICES.qqCommunity,
}

function destination(path: string) {
  if (props.direction !== 'prism' || !supportsPrismPath(path) ||
      (route.query.appearance !== 'prism' && workspace.value !== 'management')) return path
  const target = router.resolve(path)
  return { path: target.path, query: { ...target.query, appearance: 'prism' }, hash: target.hash }
}

function close(restore = false) {
  open.value = false
  if (restore) trigger.value?.focus({ preventScroll: true })
}

function navigate(path: string) {
  close()
  handleNavigate(path)
}

function changeWorkspace(value: string) {
  close(true)
  switchWorkspace(value)
}

function moveFocus(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  const inside = panel.value?.contains(event.target as Node)
  const keys = inside ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
  const direction = keys.indexOf(event.key)
  if (direction < 0 && event.key !== 'Home' && event.key !== 'End') return
  const region = inside ? panel.value : navigation.value
  const selector = inside ? 'a[href], button:not([disabled])' : '.spectrum-tab, .workspace-more'
  const controls = Array.from(region?.querySelectorAll<HTMLElement>(selector) ?? []).filter(el => el.getClientRects().length)
  if (!controls.length) return
  event.preventDefault()
  const index = controls.indexOf(event.target as HTMLElement)
  const next = (index + (direction === 0 ? -1 : 1) + controls.length) % controls.length
  controls[event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : next]?.focus()
}

async function reveal(first: boolean) {
  open.value = true
  await nextTick()
  const links = panel.value?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
  links?.[first ? 0 : links.length - 1]?.focus()
}

watch(() => route.fullPath, () => close())
watch(open, (visible, _, cleanup) => {
  if (!visible) return
  prepareMenu?.()
  const outside = (event: Event) => {
    if (!navigation.value?.contains(event.target as Node)) close()
  }
  cleanup(useEventListener(document, 'pointerdown', outside, true))
  cleanup(useEventListener(document, 'focusin', outside))
  // Nested popovers consume Escape at document level before it reaches the window.
  cleanup(useEventListener(window, 'keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    close(true)
  }))
})
</script>

<template>
  <nav ref="navigation" class="workspace-menu" :aria-label="navText.navigation" :lang="locale" @keydown="moveFocus">
    <div v-if="primary.length" class="spectrum-pages" :style="{ '--tabs': primary.length }">
      <span v-if="selected >= 0" class="spectrum-page-lens" aria-hidden="true" :style="{ transform: `translateX(${100 * selected}%)` }" />
      <router-link v-for="page in primary" :key="page.id" :to="destination(page.path)" class="spectrum-tab"
        :aria-current="page.path === activePath ? 'page' : undefined" :aria-label="labels[page.title]" @click="navigate(page.path)">
        <Icon :name="page.icon" size="sm" aria-hidden="true" /><span>{{ labels[page.title] }}</span>
      </router-link>
    </div>
    <button ref="trigger" type="button" class="workspace-more" :aria-expanded="open" :aria-controls="open ? menuId : undefined"
      :class="{ 'is-current': selected < 0 && activeLocation }" @click="open = !open"
      @keydown.down.prevent="reveal(true)" @keydown.up.prevent="reveal(false)">
      <span>{{ selected < 0 && activeLocation ? activeLocation.section.label : navText.sections.more }}</span>
      <Icon name="chevronDown" size="xs" aria-hidden="true" />
      <span v-if="unread" class="console-nav-badge" :aria-label="copy.unread(unread)">{{ formatNavBadge(unread) }}</span>
    </button>
    <div v-if="open" :id="menuId" ref="panel" class="workspace-panel">
      <div class="workspace-actions">
        <div v-if="workspaceOptions.length > 1" id="console-workspace" role="group" class="console-workspace-switch" :aria-label="navText.workspace">
          <button v-for="option in workspaceOptions" :key="option.value" class="console-segment" type="button"
            :aria-pressed="option.value === workspace" @click="changeWorkspace(option.value)">{{ option.label }}</button>
        </div>
        <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="workspace-docs" @click="close()">
          <Icon name="book" size="sm" />{{ t('nav.docs') }}
        </a>
        <button
          v-if="direction === 'prism'"
          type="button"
          class="workspace-theme-mobile"
          :aria-label="mobileThemeLabel"
          :title="mobileThemeLabel"
          @click="toggleMobilePrismTheme"
        >
          <Icon :name="prismNight ? 'sun' : 'moon'" size="sm" aria-hidden="true" />
          <span>{{ mobileThemeLabel }}</span>
        </button>
        <ThemeSwitcher v-else />
        <LocaleSwitcher />
      </div>
      <div class="workspace-groups">
        <section v-for="group in groups" :key="group.key" :aria-label="group.label">
          <h2>{{ group.label }}</h2>
          <div v-for="item in group.links" :key="item.path" class="workspace-item">
            <router-link :to="destination(item.path)" :aria-current="activePath === item.path ? 'page' : undefined" @click="navigate(item.path)">
              <span v-if="item.iconSvg" class="workspace-glyph" aria-hidden="true" v-html="sanitizeSvg?.(item.iconSvg) ?? ''" />
              <component v-else-if="item.icon" :is="item.icon" class="workspace-glyph" aria-hidden="true" />
              <span>{{ item.label }}</span>
              <span v-if="item.badge?.()" class="console-nav-badge" :aria-label="copy.unread(item.badge())">{{ formatNavBadge(item.badge()) }}</span>
            </router-link>
            <NewFeatureBadge v-if="notices[item.path] && (item.path !== '/settings/mcp' || auth.isAdmin)" :notice-id="notices[item.path]!" :user-id="auth.user?.id" />
          </div>
        </section>
      </div>
      <div v-if="workspace === 'personal'" class="workspace-products">
        <a v-for="item in consoleProductLinks" :key="item.href" :href="item.href" target="_blank" rel="noopener noreferrer" @click="close()">
          {{ item.label }}<Icon name="externalLink" size="xs" aria-hidden="true" />
        </a>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.workspace-menu {
  --nav-color: var(--console-text, var(--ritel-fg));
  --nav-muted: var(--secondary-foreground, var(--ritel-muted));
  --nav-line: var(--console-line, var(--ritel-border));
  --nav-panel: var(--console-panel-solid, var(--ritel-surface-raised, var(--ritel-bg)));
  --nav-hover: var(--hover-wash, var(--theme-hover));
  display: flex;
  align-items: center;
  justify-content: center;
  grid-area: nav;
  gap: 3px;
  min-width: 0;
  color: var(--nav-color);
  font: 500 13px/1.35 var(--console-font, var(--ritel-ui));
  letter-spacing: 0;
}
.spectrum-pages {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--tabs), minmax(0, 1fr));
  width: calc(var(--tabs) * 110px);
  min-width: 0;
  isolation: isolate;
  border-radius: 9px;
}
.workspace-menu:lang(en) .spectrum-pages { width: calc(var(--tabs) * 145px); }
.spectrum-page-lens {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: -1;
  width: calc(100% / var(--tabs));
  border-radius: inherit;
  background: color-mix(in srgb, var(--nav-color) 9%, transparent);
  box-shadow: inset 0 0 0 1px var(--nav-line), inset 0 1px 0 var(--specular-color, transparent);
}
.spectrum-tab, .workspace-more, .workspace-panel a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  min-height: 39px;
  color: var(--nav-muted);
  font: inherit;
  text-decoration: none;
  border-radius: 8px;
  touch-action: manipulation;
}
.spectrum-tab { padding: 3px; text-align: center; }
.spectrum-tab svg, .workspace-more svg, .workspace-glyph { flex: none; width: 16px; height: 16px; }
.workspace-more { flex: none; padding: 0 11px; gap: 4px; cursor: pointer; }
.workspace-more svg { width: 13px; height: 13px; }
.workspace-more[aria-expanded=true] svg { transform: rotate(180deg); }
.workspace-menu [aria-current=page], .workspace-more.is-current { color: var(--nav-color); }
.workspace-panel a[aria-current=page], .workspace-more.is-current, .workspace-more[aria-expanded=true] { background: var(--nav-hover); }
.workspace-menu :is(a,button):focus-visible { outline: 2px solid var(--ag-prism-cobalt, var(--ritel-focus)); outline-offset: -2px; }
.workspace-panel {
  position: absolute;
  inset: calc(100% + 8px) 0 auto;
  z-index: 51;
  width: min(700px, 100%);
  max-height: calc(100dvh - 144px - env(safe-area-inset-bottom));
  margin-inline: auto;
  padding: 10px 16px;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--nav-panel);
  border: 1px solid var(--nav-line);
  border-radius: 14px;
  box-shadow: 0 15px 44px #0002, inset 0 1px var(--specular-color, transparent);
}
.workspace-actions, .workspace-products, .console-workspace-switch, .workspace-item { display: flex; align-items: center; gap: 4px; }
.workspace-actions, .workspace-products { flex-wrap: wrap; }
.workspace-actions { justify-content: flex-end; padding-bottom: 8px; border-bottom: 1px solid var(--nav-line); }
.workspace-theme-mobile {
  display: none;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  color: var(--nav-color);
  cursor: pointer;
}
.console-workspace-switch { margin-right: auto; padding: 3px; border: 1px solid var(--nav-line); border-radius: 9px; }
.workspace-actions .console-segment { min-height: 32px; border-radius: 6px; }
.workspace-actions .console-segment[aria-pressed=true] { background: var(--theme-selected); color: var(--nav-color); }
.workspace-groups { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 12px 16px; padding-block: 10px; }
.workspace-groups:empty { display: none; }
.workspace-groups section { padding-bottom: 4px; min-width: 0; }
.workspace-groups h2 { margin: 0; padding: 8px; font: 600 12px/1.4 var(--console-font, var(--ritel-ui)); color: var(--ritel-muted); letter-spacing: 0; }
.workspace-panel a { justify-content: flex-start; gap: 9px; min-height: 36px; padding: 6px 8px; overflow-wrap: anywhere; color: var(--nav-color); }
.workspace-item > a { flex: 1; }
.workspace-products { padding-top: 8px; border-top: 1px solid var(--nav-line); }
.workspace-products a, .workspace-glyph { color: var(--nav-muted); }
@media (hover: hover) {
  .workspace-menu :is(a, .workspace-more):hover { background: var(--nav-hover); color: var(--nav-color); }
}
@media (prefers-reduced-motion: no-preference) {
  /* A transform here would temporarily re-anchor the fixed language popover. */
  .workspace-panel { animation: workspace-open 155ms cubic-bezier(.2,.85,.28,1); }
  .workspace-more svg { transition: transform 160ms ease-out; }
  .spectrum-page-lens { transition: transform var(--prism-spring-duration, 220ms) var(--prism-spring-ease, ease-out); }
}
@keyframes workspace-open { from { opacity: 0; } }
@media (max-width: 1160px) {
  .workspace-menu .spectrum-pages { width: calc(var(--tabs) * 94px); }
  .workspace-menu:lang(en) .spectrum-tab svg { display: none; }
}
@media (max-width: 950px) {
  .workspace-menu { font-size: 12px; }
  .spectrum-tab svg { display: none; }
}
@media (max-width: 760px) {
  .workspace-menu { gap: 1px; }
  .workspace-menu .spectrum-pages { flex: 1; }
  .workspace-theme-mobile { display: inline-flex; }
  .workspace-panel { width: min(100%, 480px); padding-inline: 12px; padding-bottom: 16px; }
  .workspace-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
  .workspace-more { padding-inline: 5px; }
  .workspace-panel a { min-height: 42px; font-size: 13px; }
}
@media (max-width: 500px) {
  .workspace-menu:lang(en) .spectrum-tab { font-size: 11px; }
}
@media (max-width: 400px) {
  .workspace-groups { grid-template-columns: minmax(0, 1fr); }
  .spectrum-tab { font-size: 11px; padding-inline: 1px; }
  .spectrum-tab span { overflow-wrap: anywhere; }
  .workspace-more { padding-inline: 3px; }
}
@media (pointer: coarse) {
  .spectrum-tab, .workspace-more, .workspace-actions .console-segment { min-height: 42px; }
}
</style>
