<script lang="ts">
// Each route owns its layout. Carry only the previous tab across the route change.
let previousTab: { id: string; time: number } | undefined
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import RitelLockup from '../../RitelLockup.vue'
import type { ConsoleDestination } from '../../appearance'
import PrismControls from '../PrismControls.vue'
import { usePrismPreferences } from '../preferences'
import { usePrismLabels } from './navigation'

const props = defineProps<{
  items: readonly ConsoleDestination[]
  activeId: string
  brandLabel: string
  brandLogo?: string
  homeHref?: string
  navLabel: string
}>()
defineEmits<{
  search: [event: MouseEvent]
  home: [event: MouseEvent]
  link: [event: MouseEvent, item: ConsoleDestination]
}>()
const copy = usePrismLabels()
const { locale } = useI18n()
const { night, theme, scene } = usePrismPreferences()
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const toolbar = ref<HTMLElement>()
const selected = computed(() => props.items.findIndex(item => item.id === props.activeId))
const position = (index: number) => `translateX(${100 * index}%)`
const themeLabel = computed(() => night.value ? copy.value.light : copy.value.dark)
let glide: Animation | undefined

onMounted(() => {
  const old = previousTab
  previousTab = undefined
  if (!old || performance.now() - old.time > 800 || selected.value < 0 || reduced.value || scene.value !== 'full') return
  const index = props.items.findIndex(item => item.id === old.id)
  if (index < 0 || index === selected.value) return
  const lens = toolbar.value?.querySelector<HTMLElement>('.spectrum-page-lens')
  if (!lens?.animate) return
  const style = getComputedStyle(lens)
  glide = lens.animate([{ transform: position(index) }, { transform: position(selected.value) }], {
    duration: parseFloat(style.getPropertyValue('--prism-spring-duration')) || 280,
    easing: style.getPropertyValue('--prism-spring-ease').trim() || 'ease-out',
  })
})

onBeforeUnmount(() => {
  glide?.cancel()
  previousTab = { id: props.activeId, time: performance.now() }
})
</script>

<template>
  <header class="spectrum-mast" :lang="locale">
    <div ref="toolbar" class="spectrum-toolbar">
      <div class="spectrum-identity">
        <a :href="homeHref" :aria-label="brandLabel" @click="$emit('home', $event)">
          <RitelLockup :name="brandLabel" :logo="brandLogo" />
        </a>
      </div>
      <slot v-if="$slots.navigation" name="navigation" />
      <nav v-else-if="items.length" class="spectrum-pages" :aria-label="navLabel"
        :style="{ '--tabs': items.length }">
        <span v-if="selected >= 0" class="spectrum-page-lens" aria-hidden="true"
          :style="{ transform: position(selected) }" />
        <a v-for="item in items" :key="item.id" class="spectrum-tab" :href="item.href" :title="item.label"
          :aria-current="item.id === activeId ? 'page' : undefined" @click="$emit('link', $event, item)">
          <Icon v-if="item.icon" :name="item.icon" size="sm" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </a>
      </nav>
      <div class="spectrum-tools">
        <button type="button" class="prism-icon" :aria-label="copy.search" :title="copy.search" aria-haspopup="dialog" @click="$emit('search', $event)">
          <Icon name="search" size="md" />
        </button>
        <PrismControls compact />
        <button type="button" class="prism-icon spectrum-theme" :aria-label="themeLabel" :title="themeLabel" @click="theme.setTheme(night ? 'light' : 'dark')">
          <Icon :name="night ? 'sun' : 'moon'" size="md" />
        </button>
        <slot />
      </div>
    </div>
  </header>
</template>

<style scoped>
.spectrum-mast {
  position: sticky;
  z-index: 40;
  top: 0;
  padding: max(18px, env(safe-area-inset-top)) 4% 0;
  pointer-events: none;
}
.spectrum-toolbar {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(162px, 1fr) minmax(0, auto) minmax(max-content, 1fr);
  grid-template-areas: 'brand nav tools';
  align-items: center;
  gap: 12px;
  max-width: 1260px;
  min-height: 62px;
  margin: auto;
  padding: 8px 14px;
  border-radius: 17px;
  pointer-events: auto;
}
/* Keep the glass from becoming the containing block for viewport-positioned menus. */
.spectrum-toolbar::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--surface-2);
  backdrop-filter: blur(24px) saturate(140%);
  -webkit-backdrop-filter: blur(24px) saturate(140%);
  box-shadow: inset 0 0 0 1px var(--border), inset 0 1px 0 var(--specular-color), 0 6px 26px #0000000a;
  pointer-events: none;
}
@supports (background: color-mix(in srgb, white, transparent)) {
  /* WebKit may composite scrolling rows without blurring them. Keep the
     translucent rim, but give the controls a denser reading surface. */
  .spectrum-toolbar::before {
    --rim: color-mix(in srgb, var(--surface-2) 77%, transparent);
    --tint: color-mix(in srgb, var(--surface-2) 96%, transparent);
    background: linear-gradient(var(--rim), var(--tint) 10px calc(100% - 10px), var(--rim));
  }
}
.spectrum-identity, .spectrum-identity a, .spectrum-tools, .spectrum-tab {
  display: flex;
  align-items: center;
  min-width: 0;
}
.spectrum-identity { grid-area: brand; }
.spectrum-identity a { min-height: 40px; width: 162px; color: var(--foreground); }
.spectrum-tools { grid-area: tools; gap: 4px; justify-self: end; }
.spectrum-toolbar :is(.prism-icon, :deep(.prism-switch)) {
  display: inline-grid;
  place-content: center;
  width: 36px;
  min-width: 36px;
  height: 40px;
  padding: 0;
  border-radius: 9px;
}
.spectrum-toolbar :deep(.prism-switch) { color: var(--ag-prism-cobalt); }
.spectrum-toolbar :deep(.prism-switch svg), .spectrum-toolbar .prism-icon svg { width: 18px; height: 18px; }
.spectrum-pages {
  grid-area: nav;
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(var(--tabs), minmax(0, 1fr));
  container-type: inline-size;
  width: calc(var(--tabs) * 112px);
  border-radius: 10px;
  overflow: clip;
}
.spectrum-mast:lang(en) .spectrum-pages { width: calc(var(--tabs) * 142px); }
.spectrum-page-lens {
  position: absolute;
  z-index: -1;
  inset: 0 auto 0 0;
  width: calc(100% / var(--tabs));
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(165deg, color-mix(in srgb, var(--foreground) 12%, transparent), color-mix(in srgb, var(--foreground) 6%, transparent));
  box-shadow: inset 0 0 0 1px var(--border),inset 0 1px 0 var(--specular-color),0 2px 5px #0001;
}
.spectrum-tab {
  gap: 8px;
  justify-content: center;
  min-height: 38px;
  padding: 0 6px;
  font: 500 13px/1.25 var(--console-font);
  color: var(--secondary-foreground);
  text-decoration: none;
  border-radius: inherit;
  text-align: center;
}
.spectrum-tab svg { width: 16px; height: 16px; flex: none; }
.spectrum-tab[aria-current] { color: var(--foreground); }
.spectrum-tab:focus-visible { outline-offset: -2px; }
@media (hover: hover) and (pointer:fine) {
  .spectrum-tab:hover { color: var(--foreground); background: var(--hover-wash); }
}
@media (prefers-reduced-motion:no-preference) {
  [data-prism-scene='full'] .spectrum-pages:not(:has(:focus-visible)) .spectrum-page-lens {
    transition: transform var(--prism-spring-duration) var(--prism-spring-ease);
  }
  [data-prism-scene='full'] .spectrum-tab { transition: color 140ms ease-out, background-color 140ms ease-out; }
}
@media (max-width: 1110px) {
  .spectrum-mast { padding: 12px 2.8% 0; }
  .spectrum-toolbar { gap: 8px; padding-inline: 10px; }
  .spectrum-tools { gap: 0; }
  .spectrum-pages { width: calc(var(--tabs) * 93px); }
  .spectrum-mast:lang(en) .spectrum-pages { width: calc(var(--tabs) * 119px); }
  .spectrum-mast:lang(en) .spectrum-tab svg { display:none; }
}
@media (max-width: 950px) {
  .spectrum-toolbar { grid-template-columns: 132px minmax(0, 1fr) auto; }
  .spectrum-toolbar .spectrum-pages, .spectrum-mast:lang(en) .spectrum-pages { width: 100%; }
  .spectrum-tab svg { display: none; }
  .spectrum-tab { font-size: 12px; padding-inline: 3px; }
}
@media (max-width: 760px) {
  .spectrum-mast { padding: max(9px, env(safe-area-inset-top)) 12px 0; }
  .spectrum-toolbar { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'brand tools' 'nav nav'; padding: 4px 8px 7px; gap: 2px; border-radius: 15px; }
  .spectrum-identity a { width: 124px; }
  .spectrum-pages { grid-column: 1/-1; grid-row: 2; border-radius: 7px; }
  .spectrum-tab { min-height: 36px; }
  .spectrum-toolbar .spectrum-theme { display: none; }
  .spectrum-mast:lang(en) .spectrum-tab { font-size: 11px; overflow-wrap: anywhere; }
}
@media (max-width: 420px) {
  .spectrum-mast { padding-inline: 8px; }
  .spectrum-toolbar { padding-inline: 6px; }
  .spectrum-tools :deep(.console-account-chevron) { display:none; }
}
@media (max-width: 360px) { .spectrum-identity a { width: 110px; } }
@media (pointer:coarse) {
  .spectrum-toolbar .prism-icon, .spectrum-toolbar :deep(.prism-switch) { min-height: 44px; min-width: 40px; }
  .spectrum-tab { min-height: 40px; }
}
@media (prefers-reduced-transparency:reduce), (forced-colors:active) {
  .spectrum-toolbar::before { background: var(--surface-2); backdrop-filter:none; -webkit-backdrop-filter:none; }
  .spectrum-tab[aria-current] { text-decoration: underline; }
}
</style>
