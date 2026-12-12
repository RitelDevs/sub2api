<template>
  <div
    class="console-frame prism-shell prism-author-home ag-v2-stage"
    data-direction="prism"
    v-bind="surface"
    :class="{ dark: night, 'spectrum-shell': spectrum }"
    :data-rail="smallRail"
    :data-page="activeId"
  >
    <PrismWallpaper v-if="wallpaper?.image.value" />
    <component
      v-if="!spectrum"
      :is="mobile ? 'dialog' : 'aside'"
      :id="railId"
      ref="rail"
      class="prism-rail"
      :aria-label="navLabel"
      @close="onRailClose"
      @click.self="onRailBackdrop"
    >
      <div class="prism-rail-inner">
        <div class="prism-rail-top">
          <a :href="homeHref" class="prism-workspace-link" :aria-label="brandLabel" @click="goHome">
            <RitelLockup :name="brandLabel" :logo="brandLogo" :compact="smallRail" />
          </a>
          <button
            class="prism-icon rail-toggle"
            type="button"
            :aria-label="mobile ? copy.close : smallRail ? copy.expand : copy.collapse"
            :aria-expanded="!smallRail"
            :aria-controls="railId"
            @click="toggleRail"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
              <rect x="2.4" y="3.6" width="15.2" height="12.8" rx="2.4" />
              <path d="M7.4 4v12" />
            </svg>
          </button>
        </div>
        <button type="button" class="prism-quick" :aria-label="copy.search" @click="openSearch">
          <Icon name="search" size="sm" /><span>{{ copy.search }}</span
          ><kbd>{{ shortcut }}</kbd>
        </button>
        <nav class="prism-rail-nav" :aria-label="navLabel">
          <template v-for="section in groups" :key="section.label">
            <p class="prism-group-title">{{ section.label }}</p>
            <component
              :is="item.href ? 'a' : 'button'"
              v-for="item in section.items"
              :key="item.id"
              :href="item.href"
              :type="item.href ? undefined : 'button'"
              class="prism-nav-row"
              :aria-current="item.id === activeId ? 'page' : undefined"
              :aria-label="item.label"
              :title="item.label"
              @click="onLink($event, item)"
              ><Icon v-if="item.icon" :name="item.icon" size="sm" /><span>{{ item.label }}</span
              ><i v-if="item.id === activeId" aria-hidden="true"
            /></component>
          </template>
        </nav>
        <div class="prism-rail-bottom">
          <button
            v-if="menuLabel"
            type="button"
            class="prism-nav-row"
            :aria-label="copy.more"
            @click="openMore"
          >
            <Icon name="menu" size="sm" /><span>{{ copy.more }}</span>
          </button>
          <PrismControls />
        </div>
      </div>
    </component>
    <div class="prism-canvas">
      <SpectrumHeader v-if="spectrum" :items="items" :active-id="activeId" :brand-label="brandLabel"
        :brand-logo="brandLogo" :home-href="homeHref" :nav-label="navLabel" :menu-expanded="menuExpanded"
        :menu-controls="menuControls" @menu="openMore" @search="openSearch" @home="goHome" @link="onLink">
        <slot name="tools" />
      </SpectrumHeader>
      <header v-else class="prism-titlebar">
        <button
          v-if="mobile"
          ref="opener"
          type="button"
          class="prism-icon"
          :aria-label="copy.show"
          aria-haspopup="dialog"
          :aria-controls="railId"
          :aria-expanded="railOpen"
          @click="toggleRail"
        >
          <Icon name="menu" size="sm" />
        </button>
        <div class="prism-breadcrumb">
          <a v-if="mobile" :href="homeHref" class="prism-compact-home" :aria-label="brandLabel" @click="goHome">
            <RitelLockup :name="brandLabel" :logo="brandLogo" compact />
          </a>
          <span v-else class="prism-palette-caption">{{ paletteTitle }}</span>
          <span class="prism-session-name">{{ current?.label || navLabel }}</span>
        </div>
        <div class="prism-bar-tools">
          <div v-if="$slots.activity" class="console-activity"><slot name="activity" /></div>
          <slot name="tools" />
        </div>
      </header>
      <div v-if="(spectrum || activeId === 'overview') && scene !== 'eco'" class="prism-backdrop">
        <PrismSkyline :palette="palette" :scene="scene" />
      </div>
      <main id="console-main" ref="main" class="console-main prism-page" tabindex="-1">
        <div v-if="spectrum && $slots.activity" class="spectrum-activity"><slot name="activity" /></div>
        <slot />
      </main>
    </div>
    <dialog
      ref="finder"
      class="prism-finder"
      :aria-label="copy.search"
      @close="onFinderClose"
      @click.self="onFinderBackdrop"
    >
      <header>
        <Icon name="search" size="md" /><input
          ref="finderInput"
          v-model="query"
          :placeholder="copy.search"
          :aria-label="copy.search"
          type="search"
          autocomplete="off"
          @keydown.down.prevent="focusResult(0)"
          @keydown.enter="chooseFirst"
        /><button class="prism-icon" type="button" :aria-label="copy.close" @click="finder?.close()">
          <Icon name="x" size="sm" />
        </button>
      </header>
      <ul>
        <li v-for="(item, index) in matches" :key="item.id">
          <button
            type="button"
            @click="go(item.id)"
            @keydown.down.prevent="focusResult(index + 1)"
            @keydown.up.prevent="focusResult(index - 1)"
          >
            <Icon v-if="item.icon" :name="item.icon" size="sm" />{{ item.label
            }}<span aria-hidden="true">↵</span>
          </button>
        </li>
      </ul>
      <p v-if="!matches.length" role="status">{{ copy.empty }}</p>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, provide, ref, useId, watch } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'
import { type ConsoleDestination } from '../../appearance'
import { defineOptionalEffect } from '../optionalEffect'
import { prismSurfaceKey } from '../../overlayAppearance'
import { usePrismPreferences } from '../preferences'
import { usePrismWallpaper } from '../wallpaper'
import PrismControls from '../PrismControls.vue'
import SpectrumHeader from './SpectrumHeader.vue'
import RitelLockup from '../../RitelLockup.vue'
import { prismNavigationKey, searchPrismPages, usePrismLabels } from './navigation'
import '../upstream/home-material.css'
// Load the backdrop geometry before the dashboard starts measuring its rows.
import './skyline.css'
import './shell.css'

const PrismWallpaper = defineOptionalEffect(() => import('../PrismWallpaper.vue'))
const PrismSkyline = defineOptionalEffect(() => import('./PrismSkyline.vue'))
const props = defineProps<{
  items: readonly ConsoleDestination[]
  lookup?: readonly ConsoleDestination[]
  activeId: string
  navLabel: string
  brandLabel: string
  brandLogo?: string
  homeHref?: string
  menuLabel?: string
  spectrum?: boolean
  menuExpanded?: boolean
  menuControls?: string
}>()
const emit = defineEmits<{ navigate: [id: string]; menu: [] }>()
const { palette, scene, surface, night, collapsed } = usePrismPreferences()
provide(prismSurfaceKey, surface)
const wallpaper = usePrismWallpaper()
const copy = usePrismLabels()
const mobile = useMediaQuery('(max-width: 740px)')
const smallRail = computed(() => !mobile.value && collapsed.value)
const current = computed(() => props.items.find((item) => item.id === props.activeId))
const groups = computed(() => {
  const secondary = (item: ConsoleDestination) => ['keys', 'accounts', 'connection'].includes(item.id)
  return [
    { label: copy.value.pages, items: props.items.filter((item) => !secondary(item)) },
    { label: copy.value.inspect, items: props.items.filter(secondary) },
  ].filter((group) => group.items.length)
})
const names = {
  obsidian: 'Obsidian Dark',
  charcoal: 'Warm Charcoal',
  crystal: 'Daylight Crystal',
  alabaster: 'Warm Alabaster',
}
const paletteTitle = computed(() => names[palette.value])
const railId = `prism-rail-${useId()}`
const rail = ref<HTMLElement>()
const opener = ref<HTMLButtonElement>()
const railOpen = ref(false)
const finder = ref<HTMLDialogElement>()
const finderInput = ref<HTMLInputElement>()
const main = ref<HTMLElement>()
const query = ref('')
const lookup = computed(() => props.lookup ?? props.items)
const matches = computed(() => searchPrismPages(lookup.value, query.value))
const shortcut =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
const railDialog = () => (rail.value instanceof HTMLDialogElement ? rail.value : null)
function toggleRail() {
  const drawer = railDialog()
  if (!drawer) {
    collapsed.value = !collapsed.value
    return
  }
  if (drawer.open) drawer.close()
  else {
    drawer.showModal()
    railOpen.value = true
  }
}
function onRailClose() {
  railOpen.value = false
  opener.value?.focus({ preventScroll: true })
}
function outside(event: MouseEvent, el: HTMLElement) {
  const box = el.getBoundingClientRect()
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
}
function onRailBackdrop(event: MouseEvent) {
  const drawer = railDialog()
  if (drawer && outside(event, drawer)) drawer.close()
}
function onFinderBackdrop(event: MouseEvent) {
  if (finder.value && outside(event, finder.value)) finder.value.close()
}
function openMore() {
  railDialog()?.close()
  emit('menu')
}
async function openSearch() {
  if (railDialog()?.open) railDialog()?.close()
  query.value = ''
  await nextTick()
  if (!finder.value?.open) finder.value?.showModal()
  finderInput.value?.focus()
}
function onFinderClose() {
  if (!props.spectrum && mobile.value) opener.value?.focus({ preventScroll: true })
}
function focusResult(index: number) {
  const nodes = finder.value?.querySelectorAll<HTMLElement>('li button')
  if (nodes?.length) nodes[(index + nodes.length) % nodes.length]?.focus()
}
function chooseFirst(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (matches.value[0]) go(matches.value[0].id)
}
function go(id: string) {
  if (finder.value?.open) finder.value.close()
  if (railDialog()?.open) railDialog()?.close()
  emit('navigate', id)
}
function onLink(event: MouseEvent, item: ConsoleDestination) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  go(item.id)
}
function goHome(event: MouseEvent) {
  const home = props.items.find((item) => item.href && item.href === props.homeHref)
  if (home) onLink(event, home)
}
provide(prismNavigationKey, { items: computed(() => props.items), lookup, navigate: go })
watch(mobile, () => {
  railOpen.value = false
})
watch(
  () => props.activeId,
  async () => {
    await nextTick()
    main.value?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  },
)
useEventListener('keydown', (event: KeyboardEvent) => {
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey && !event.shiftKey && !event.isComposing && !event.repeat &&
    event.key.toLowerCase() === 'k' &&
    !document.querySelector('dialog[open], [aria-modal="true"]')
  ) {
    event.preventDefault()
    void openSearch()
  }
})
</script>
