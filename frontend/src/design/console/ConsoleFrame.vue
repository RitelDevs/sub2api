<template>
  <PrismShell v-if="direction === 'prism'" :items="items" :lookup="lookup" :active-id="activeId" :brand-label="brandLabel" :brand-logo="brandLogo" :home-href="homeHref" :nav-label="navLabel" :menu-label="menuLabel" :spectrum="spectrum" :menu-expanded="menuExpanded" :menu-controls="menuControls" @navigate="emit('navigate', $event)" @menu="emit('menu')">
    <template v-if="$slots.tools" #tools><slot name="tools" /></template>
    <template v-if="$slots.activity" #activity><slot name="activity" /></template>
    <slot />
  </PrismShell>
  <div v-else class="console-frame" :data-direction="direction" :data-navigation="usesFloatingConsole(direction) ? 'floating' : undefined">
    <div class="console-atmosphere" aria-hidden="true" />
    <div class="console-layout" :data-has-tools="$slots.tools ? '' : undefined">
      <header class="console-chrome">
        <div class="console-identity">
          <component :is="homeHref ? 'a' : 'span'" class="console-brand" :href="homeHref">
            <span class="console-brand-mark" :data-ritel="brandParts.brand ? '' : undefined" aria-hidden="true">
              <img v-if="brandLogo" :src="brandLogo" alt="" />
              <span v-else>{{ Array.from(brandLabel.trim())[0] }}</span>
            </span>
            <span class="console-brand-name"><span v-if="brandParts.brand" class="console-brand-family">{{ brandParts.brand }}</span><span v-if="brandParts.suffix" class="console-brand-suffix">{{ brandParts.suffix }}</span></span>
          </component>
        </div>

        <nav v-if="items.length" ref="navigation" class="console-navigation" :aria-label="navLabel">
          <div ref="track" class="console-nav-track">
            <span ref="marker" class="console-nav-marker" aria-hidden="true" />
            <component
              :is="item.href ? 'a' : 'button'"
              v-for="item in items"
              :key="item.id"
              class="console-nav-link"
              :href="item.href"
              :type="item.href ? undefined : 'button'"
              :aria-current="item.id === activeId ? 'page' : undefined"
              :title="item.label"
              @click="navigate($event, item)"
            >
              <Icon v-if="item.icon" :name="item.icon" size="sm" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </component>
          </div>
        </nav>

        <div v-if="$slots.activity" class="console-activity"><slot name="activity" /></div>
        <div v-if="$slots.tools || menuLabel" class="console-tools">
          <button v-if="menuLabel" type="button" class="console-icon-button console-menu-trigger" :aria-label="menuLabel" :title="menuLabel" :aria-expanded="menuExpanded" :aria-controls="menuControls" :aria-haspopup="menuControls ? 'dialog' : undefined" @click="emit('menu')">
            <Icon :name="usesFloatingConsole(direction) ? 'grid' : 'menu'" size="md" aria-hidden="true" />
          </button>
          <slot name="tools" />
        </div>
      </header>
      <main id="console-main" class="console-main" tabindex="-1"><slot /></main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, provide, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import type { ConsoleDestination, ConsoleDirection } from './appearance'
import { splitBrandName } from '@/utils/branding'
import { consoleAppearanceKey, usesFloatingConsole } from './appearance'
import { providePrismWallpaper } from './prism/wallpaper'
import './materials.css'

const PrismShell = defineAsyncComponent(() => import('./prism/workspace/PrismShell.vue'))
providePrismWallpaper()

const props = withDefaults(defineProps<{
  direction: ConsoleDirection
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
}>(), { menuExpanded: undefined })

provide(consoleAppearanceKey, computed(() => props.direction))
const brandParts = computed(() => splitBrandName(props.brandLabel))
const emit = defineEmits<{ navigate: [id: string]; menu: [] }>()
const navigation = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const marker = ref<HTMLElement | null>(null)
let observer: ResizeObserver | undefined
let frame: number | undefined

function navigate(event: MouseEvent, item: ConsoleDestination) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if (item.href) event.preventDefault()
  emit('navigate', item.id)
}

// The same indicator follows a horizontal strip, vertical rail or dock. Measure the
// real label because its width changes with locale, icon, zoom and font loading.
function placeMarker() {
  frame = undefined
  const bar = navigation.value
  const indicator = marker.value
  if (!bar || !indicator) return
  const link = track.value?.querySelector<HTMLElement>('[aria-current="page"]')
  if (!link) { indicator.removeAttribute('data-ready'); return }

  indicator.style.width = `${link.offsetWidth}px`
  indicator.style.height = `${link.offsetHeight}px`
  indicator.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`
  indicator.setAttribute('data-ready', '')

  // Scroll only this navigation surface. A deep link must not move the document.
  const item = link.getBoundingClientRect()
  const bounds = bar.getBoundingClientRect()
  if (bar.scrollWidth > bar.clientWidth) {
    if (item.right > bounds.right - 4) bar.scrollLeft += item.right - bounds.right + 5
    else if (item.left < bounds.left + 4) bar.scrollLeft += item.left - bounds.left - 5
  }
  if (bar.scrollHeight > bar.clientHeight) {
    if (item.bottom > bounds.bottom - 4) bar.scrollTop += item.bottom - bounds.bottom + 5
    else if (item.top < bounds.top + 4) bar.scrollTop += item.top - bounds.top - 5
  }
}

function queueMarker() {
  if (!window.requestAnimationFrame) { placeMarker(); return }
  if (frame === undefined) frame = window.requestAnimationFrame(placeMarker)
}

watch([() => props.direction, () => props.items, () => props.activeId], queueMarker, { deep: true, flush: 'post' })
watch([navigation, track], ([bar, links]) => {
  observer?.disconnect()
  if (bar && links) { observer?.observe(bar); observer?.observe(links); queueMarker() }
}, { flush: 'post' })

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(queueMarker)
    if (navigation.value) observer.observe(navigation.value)
    if (track.value) observer.observe(track.value)
  }
  document.fonts?.addEventListener?.('loadingdone', queueMarker)
  window.addEventListener('resize', queueMarker)
  queueMarker()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.fonts?.removeEventListener?.('loadingdone', queueMarker)
  window.removeEventListener('resize', queueMarker)
  if (frame !== undefined) window.cancelAnimationFrame(frame)
})
</script>
