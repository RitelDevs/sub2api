<template>
  <div
    class="console-frame prism-shell prism-author-home ag-v2-stage"
    data-direction="prism"
    v-bind="surface"
    :class="{ dark: night, 'spectrum-shell': spectrum }"
    :data-page="activeId"
  >
    <PrismWallpaper v-if="wallpaper?.image.value" />
    <div class="prism-canvas">
      <SpectrumHeader :items="items" :active-id="activeId" :brand-label="brandLabel" :brand-logo="brandLogo"
        :home-href="homeHref" :nav-label="navLabel" @search="openSearch" @home="goHome" @link="onLink">
        <template v-if="$slots.navigation" #navigation><slot name="navigation" /></template>
        <slot name="tools" />
      </SpectrumHeader>
      <div v-if="!globalBackdrop && (spectrum || activeId === 'overview') && scene !== 'eco'" class="prism-backdrop">
        <PrismSkyline :palette="palette" :scene="scene" />
      </div>
      <main id="console-main" ref="main" class="console-main prism-page" tabindex="-1">
        <div v-if="$slots.activity" class="spectrum-activity"><slot name="activity" /></div>
        <slot />
      </main>
    </div>
    <dialog v-if="searchOpen" ref="finder" class="prism-finder" :aria-label="copy.search" @close="searchOpen = false"
      @keydown.esc="onFinderEscape" @click.self="onFinderBackdrop">
      <header>
        <Icon name="search" size="md" />
        <input ref="finderInput" v-model="query" :placeholder="copy.search" :aria-label="copy.search"
          type="search" autocomplete="off" @keydown="onQueryKeydown" />
        <button class="prism-icon" type="button" :aria-label="copy.close" @click="finder?.close()">
          <Icon name="x" size="sm" />
        </button>
      </header>
      <ul>
        <li v-for="(item, index) in matches" :key="item.id">
          <button type="button" @click="go(item.id)" @keydown.down.prevent="focusResult(index + 1)" @keydown.up.prevent="focusResult(index - 1)">
            <Icon v-if="item.icon" :name="item.icon" size="sm" />{{ item.label }}<span aria-hidden="true">↵</span>
          </button>
        </li>
      </ul>
      <p v-if="!matches.length" role="status">{{ copy.empty }}</p>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, watch, watchEffect } from 'vue'
import { useEventListener } from '@vueuse/core'
import { prepareConsoleMenuKey } from '@/navigation/consoleNavigation'
import Icon from '@/components/icons/Icon.vue'
import type { ConsoleDestination } from '../../appearance'
import { defineOptionalEffect } from '../optionalEffect'
import { clearActiveConsoleOverlay, prismSurfaceKey, setActiveConsoleOverlay } from '../../overlayAppearance'
import { usePrismPreferences } from '../preferences'
import { usePrismWallpaper } from '../wallpaper'
import SpectrumHeader from './SpectrumHeader.vue'
import { prismBackdropKey, prismLookupKey, prismNavigationKey, searchPrismPages, usePrismLabels } from './navigation'
import '../upstream/home-material.css'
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
  spectrum?: boolean
}>()
const emit = defineEmits<{ navigate: [id: string] }>()
const { palette, scene, surface, night } = usePrismPreferences()
provide(prismSurfaceKey, surface)
const overlayOwner = Symbol('prismShell')
watchEffect(() => setActiveConsoleOverlay(overlayOwner, 'prism', surface.value))
onBeforeUnmount(() => clearActiveConsoleOverlay(overlayOwner))
const globalBackdrop = inject(prismBackdropKey, false)
const wallpaper = usePrismWallpaper()
const copy = usePrismLabels()
const searchOpen = ref(false)
const finder = ref<HTMLDialogElement>()
const finderInput = ref<HTMLInputElement>()
const main = ref<HTMLElement>()
const query = ref('')
const lookup = inject(prismLookupKey, computed(() => props.lookup ?? props.items))
const prepareMenu = inject(prepareConsoleMenuKey, null)
const matches = computed(() => searchPrismPages(lookup.value, query.value))
function onFinderEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  finder.value?.close()
}
function onFinderBackdrop(event: MouseEvent) {
  const box = finder.value?.getBoundingClientRect()
  if (box && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) {
    finder.value?.close()
  }
}
async function openSearch(event?: MouseEvent) {
  prepareMenu?.()
  // Native dialogs restore the element focused at showModal(). WebKit leaves
  // tapped buttons unfocused, and a focused menu item disappears on focusout.
  const opener = event?.currentTarget ?? document.activeElement?.closest('.workspace-menu')?.querySelector('.workspace-more[aria-expanded=true]')
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
  query.value = ''
  searchOpen.value = true
  await nextTick()
  if (!finder.value?.open) finder.value?.showModal()
  finderInput.value?.focus()
}
function focusResult(index: number) {
  const nodes = finder.value?.querySelectorAll<HTMLElement>('li button')
  if (nodes?.length) nodes[(index + nodes.length) % nodes.length]?.focus()
}
function onQueryKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  if (event.key !== 'ArrowDown' && event.key !== 'Enter') return
  event.preventDefault()
  if (event.key === 'ArrowDown') focusResult(0)
  else if (matches.value[0]) go(matches.value[0].id)
}
function go(id: string) {
  if (finder.value?.open) finder.value.close()
  emit('navigate', id)
}
function onLink(event: MouseEvent, item: ConsoleDestination) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  go(item.id)
}
function goHome(event: MouseEvent) {
  const home = props.items.find(item => item.href && item.href === props.homeHref)
  if (home) onLink(event, home)
}
provide(prismNavigationKey, { items: computed(() => props.items), lookup, navigate: go })
watch(() => props.activeId, async () => {
  await nextTick()
  main.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: 'instant' })
})
useEventListener('keydown', (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.isComposing && !event.repeat &&
      event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open], [aria-modal="true"]')) {
    event.preventDefault()
    void openSearch()
  }
})
</script>
