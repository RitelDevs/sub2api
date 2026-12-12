<template>
  <header class="console-top-bar" :class="{ 'console-top-bar-compact': compactNav }" :inert="mobileOpen ? true : undefined" role="banner">
    <div ref="barRef" class="console-top-bar-inner">
      <div ref="leftRef" class="console-top-bar-left">
        <button
          type="button"
          v-show="compactNav"
          ref="menuRef"
          class="console-icon-btn"
          :aria-label="t('common.toggleMenu')"
          :aria-expanded="mobileOpen"
          aria-controls="console-sidebar"
          @click="appStore.toggleMobileSidebar()"
        >
          <Icon name="menu" size="md" aria-hidden="true" />
        </button>
        <router-link :to="homePath" class="console-wordmark" :aria-label="siteName" @click="handleNavigate(homePath)">
          <img :src="siteLogo" alt="" class="ritel-logo console-wordmark-logo" />
          <span class="console-wordmark-name"><span v-if="brandName.brand" class="ritel-brand-mark">{{ brandName.brand }}</span><span v-if="brandName.suffix" class="ritel-brand-suffix">{{ brandName.suffix }}</span></span>
        </router-link>

        <div
          v-if="workspaceOptions.length > 1"
          id="console-workspace"
          role="group"
          :aria-label="navText.workspace"
          class="console-workspace-switch"
        >
          <button
            v-for="option in workspaceOptions"
            :key="option.value"
            type="button"
            class="console-segment"
            :aria-pressed="workspace === option.value ? 'true' : 'false'"
            @click="switchWorkspace(option.value)"
          >{{ option.label }}</button>
        </div>
      </div>
      <nav
        v-if="sections.length"
        ref="sectionRef"
        class="console-section-nav"
        :inert="compactNav ? true : undefined"
        :aria-hidden="compactNav ? 'true' : undefined"
        :aria-label="navText.navigation"
      >
        <router-link
          v-for="section in visibleSections"
          :key="section.key"
          :to="section.path"
          class="console-section-link"
          :class="{ 'console-section-link-active': activeLocation?.section === section }"
          :aria-current="activeLocation?.section === section ? 'page' : undefined"
          @click="handleNavigate(section.path)"
        >
          {{ section.label }}
          <span
            v-if="sectionBadge(section)"
            class="console-nav-badge"
            :aria-label="shellCopy.unread(sectionBadge(section))"
          >{{ formatNavBadge(sectionBadge(section)) }}</span>
        </router-link>
        <template v-if="workspace === 'personal'">
          <a v-for="link in consoleProductLinks" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer" class="console-section-link">{{ link.label }}</a>
        </template>
      </nav>
      <div ref="rightRef" class="console-top-bar-right">
        <ConsoleUtilities>
          <template v-if="workspace === 'personal'" #account><ConsoleAppearanceEntry class="dropdown-item" /></template>
          <template #caption>
            <span v-if="compactNav" ref="captionRef" class="console-mobile-section">{{ activeLocation?.section?.label }}</span>
          </template>
        </ConsoleUtilities>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import ConsoleUtilities from './ConsoleUtilities.vue'
import ConsoleAppearanceEntry from './ConsoleAppearanceEntry.vue'
import Icon from '@/components/icons/Icon.vue'
import { BRAND_LOGO, BRAND_NAME, splitBrandName } from '@/utils/branding'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy, formatNavBadge } from '@/utils/consoleShellUi'
import { consoleProductLinks, sectionBadge } from '@/navigation/consoleNavigation'

const { t, locale } = useI18n()
const shellCopy = computed(() => consoleShellCopy(locale.value))
const appStore = useAppStore()

const {
  navText, sections, activeLocation, workspaceOptions, workspace,
  homePath, switchWorkspace, handleNavigate,
} = useConsoleNav()

const siteName = computed(() => appStore.siteName || BRAND_NAME)
const brandName = computed(() => splitBrandName(siteName.value))
const siteLogo = BRAND_LOGO
const mobileOpen = computed(() => appStore.mobileOpen)
const visibleSections = computed(() => sections.value.filter(s => !s.hidden))

const compactNav = ref(true)
const barRef = ref<HTMLElement | null>(null)
const leftRef = ref<HTMLElement | null>(null)
const sectionRef = ref<HTMLElement | null>(null)
const rightRef = ref<HTMLElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const captionRef = ref<HTMLElement | null>(null)
let resizeObserver: ResizeObserver | undefined
let navObserver: MutationObserver | undefined
let measureFrame = 0

function measureNavigation() {
  const bar = barRef.value, left = leftRef.value, nav = sectionRef.value, right = rightRef.value
  if (!bar || !left || !nav || !right) return
  const style = getComputedStyle(bar)
  const gap = parseFloat(style.columnGap) || 0
  const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
  // Exclude compact-only controls from both groups so showing the menu cannot
  // change the fit decision and cause a collapse/expand loop.
  const leftGap = parseFloat(getComputedStyle(left).columnGap) || 0
  const utilityGap = parseFloat(getComputedStyle(right).columnGap) || 0
  const menuWidth = menuRef.value?.offsetWidth || 0
  const captionWidth = captionRef.value?.offsetWidth || 0
  const leftWidth = left.offsetWidth - (menuWidth ? menuWidth + leftGap : 0)
  const rightWidth = right.offsetWidth - (captionWidth ? captionWidth + utilityGap : 0)
  const available = bar.clientWidth - padding - leftWidth - rightWidth - gap * 2
  const links = [...nav.querySelectorAll<HTMLElement>('.console-section-link')]
  const linkGap = parseFloat(getComputedStyle(nav).columnGap) || 0
  const required = links.reduce((sum, link) => sum + link.getBoundingClientRect().width, 0) + Math.max(0, links.length - 1) * linkGap
  compactNav.value = window.innerWidth < 1024 || required + 8 > available
}
function scheduleMeasure() {
  cancelAnimationFrame(measureFrame)
  measureFrame = requestAnimationFrame(measureNavigation)
}
watch([locale, sections, workspace, siteName], async () => { await nextTick(); scheduleMeasure() })

onMounted(() => {
  window.addEventListener('resize', scheduleMeasure)
  resizeObserver = new ResizeObserver(scheduleMeasure)
  for (const element of [barRef.value, leftRef.value, rightRef.value, sectionRef.value]) {
    if (element) resizeObserver.observe(element)
  }
  navObserver = new MutationObserver(scheduleMeasure)
  if (sectionRef.value) navObserver.observe(sectionRef.value, { childList: true, subtree: true, characterData: true })
  void document.fonts?.ready.then(scheduleMeasure)
  scheduleMeasure()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleMeasure)
  resizeObserver?.disconnect()
  navObserver?.disconnect()
  cancelAnimationFrame(measureFrame)
})
</script>

<style scoped>
.console-top-bar {
  position: sticky;
  top: 0;
  z-index: 50;
  height: 60px;
  background: color-mix(in srgb, var(--ritel-bg) 95%, transparent);
  border-bottom: 1px solid var(--ritel-border);
  backdrop-filter: blur(12px);
}
.console-top-bar-inner {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 100%;
  max-width: var(--console-content-width, 1296px);
  margin: 0 auto;
  padding: 0 clamp(24px, 3vw, 64px);
}
@media (max-width: 767px)  { .console-top-bar-inner { padding: 0 20px; } }

.console-top-bar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}
.console-wordmark {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: var(--ritel-fg);
}
.console-wordmark-logo {
  width: 24px;
  height: 24px;
  object-fit: contain;
  flex-shrink: 0;
}
.console-wordmark-name {
  line-height: 1.2;
  font-family: var(--ritel-heading);
  font-size: 18px;
  font-weight: 400;
  letter-spacing: -.025em;
  white-space: nowrap;
}
.console-top-bar-compact .console-top-bar-left {
  flex: 0 1 auto;
  min-width: 0;
}
.console-top-bar-compact .console-wordmark {
  min-width: 0;
}
.console-top-bar-compact .console-wordmark-name {
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
}
.console-top-bar-compact .console-top-bar-left > .console-icon-btn {
  flex-shrink: 0;
}

.console-workspace-switch {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--ritel-border);
  border-radius: var(--ritel-radius-pill);
}

.console-section-nav {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: visible;
}
.console-top-bar-compact .console-section-nav {
  position: absolute;
  width: 0;
  overflow: hidden;
  visibility: hidden;
  pointer-events: none;
}
.console-section-link {
  flex: 0 0 auto;
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  border-radius: var(--ritel-radius-control);
  font-size: 14px;
  font-weight: 400;
  color: var(--ritel-muted);
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
}
.console-section-link:hover { color: var(--ritel-fg); background: var(--theme-hover); }
.console-section-link-active { color: var(--ritel-fg) !important; }
.console-section-link-active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 10px;
  right: 10px;
  height: 2px;
  background: var(--ritel-fg);
  border-radius: 1px;
}

.console-top-bar-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-left: auto;
}
.console-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--ritel-radius-control);
  color: var(--ritel-muted);
  transition: color 0.15s, background 0.15s;
}
.console-icon-btn:hover { color: var(--ritel-fg); background: var(--theme-hover); }
.console-mobile-section {
  font-size: 14px;
  font-weight: 500;
  color: var(--ritel-fg);
  margin: 0 4px;
}
@media (max-width: 1023px) { .console-workspace-switch { display: none; } }
@media (max-width: 639px) { .console-mobile-section { display: none; } }
@media (max-width: 359px) { .console-wordmark-name { display: none; } }
</style>
