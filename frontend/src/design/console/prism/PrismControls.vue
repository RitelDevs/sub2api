<template>
  <button ref="trigger" type="button" class="prism-switch" :aria-label="copy.controls" :title="copy.controls" aria-haspopup="dialog" @click="dialog?.showModal()">
    <Icon v-if="compact" name="sparkles" size="md" aria-hidden="true" />
    <template v-else><span class="prism-swatch-wheel" aria-hidden="true" /><span>{{ copy.controls }}</span></template>
  </button>
  <dialog ref="dialog" class="prism-controls console-overlay-theme prism-author-home ag-v2-stage" :class="{dark:night}" data-direction="prism" v-bind="surface" :aria-labelledby="titleId" @close="trigger?.focus({ preventScroll: true })" @click.self="closeBackdrop">
    <header><h2 :id="titleId">{{ copy.controls }}</h2><button class="console-icon-button" type="button" :aria-label="copy.close" @click="dialog?.close()"><Icon name="x" size="sm" /></button></header>
    <!-- A form scopes stable radio names without registering new document groups on every route. -->
    <form @submit.prevent>
      <fieldset>
        <legend>{{ copy.palette }}</legend>
        <div class="prism-palette-grid">
          <label v-for="item in palettes" :key="item" class="prism-palette-choice" :data-swatch="item">
            <input type="radio" name="prism-palette" :checked="palette === item" @change="choosePalette(item)" />
            <span class="prism-palette-sample" aria-hidden="true"><i /><b /><i /></span><span>{{ copy[item] }}</span><Icon v-if="item === palette" name="check" size="xs" />
          </label>
        </div>
        <label class="prism-follow"><input type="checkbox" :checked="theme.preference.value === 'system'" @change="theme.setTheme(theme.preference.value === 'system' ? theme.resolvedTheme.value : 'system')" />{{ copy.system }}</label>
      </fieldset>
      <fieldset><legend>{{ copy.scene }}</legend><div class="prism-segment"><label v-for="item in scenes" :key="item"><input v-model="scene" type="radio" name="prism-scene" :value="item" /><span>{{ copy[item] }}</span></label></div></fieldset>
      <fieldset><legend>{{ copy.models }}</legend><div class="prism-segment"><label v-for="value in [false, true]" :key="String(value)"><input v-model="keycaps" type="radio" name="prism-keys" :value="value" /><span>{{ value ? copy.depth : copy.flat }}</span></label></div></fieldset>
    </form>
    <details class="prism-wallpaper-options"><summary><span>{{ copy.wallpaper }}<small v-if="image"> · {{ image.name }}</small></span><Icon name="chevronDown" size="xs" aria-hidden="true" /></summary>
      <label class="prism-file">{{ copy.chooseFile }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm" @change="chooseFile" /></label>
      <p v-if="failure" role="alert">{{ copy[failure] }}</p>
      <p>{{ copy.session }}</p>
      <template v-if="image">
        <label>{{ copy.opacity }} <output>{{ opacity }}%</output><input v-model.number="opacity" type="range" min="0" max="100" :aria-label="copy.opacity" /></label>
        <label>{{ copy.blur }} <output>{{ blur }} px</output><input v-model.number="blur" type="range" min="0" max="20" :aria-label="copy.blur" /></label>
        <label>{{ copy.dim }} <output>{{ dim }}%</output><input v-model.number="dim" type="range" min="0" max="100" :aria-label="copy.dim" /></label>
        <button type="button" @click="clear">{{ copy.clearFile }}</button>
      </template>
    </details>
    <footer>
      <a :href="prismUpstreamUrl" target="_blank" rel="noopener noreferrer">Obsidian Prism</a> © 2026 <a :href="prismAuthorUrl" target="_blank" rel="noopener noreferrer">RMvdesi</a> · GPL-3.0-only<br />
      <a :href="deskPetUrl" target="_blank" rel="noopener noreferrer">Grok Bot Desk Pet</a> · Jun Lee · Apache-2.0<br />
      <a :href="prismSourceUrl" download="prism-optics-source.zip">{{ sourceLabel }}</a><template v-if="studioSourceUrl"> · <a :href="studioSourceUrl" download="prism-studio-source.zip">{{ fullSourceLabel }}</a></template><span v-if="studioSourceUrl" role="status" data-download-status />
    </footer>
  </dialog>
</template>

<script setup lang="ts">
defineProps<{ compact?: boolean }>()
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { deskPetUrl, prismAuthorUrl, prismSourceUrl, prismUpstreamUrl } from './upstream/credits'
import { usePrismWallpaper } from './wallpaper'
import { palettes, scenes, prismText, usePrismPreferences } from './preferences'
const { locale } = useI18n()
const copy = computed(() => prismText(locale.value))
const { palette, scene, keycaps, surface, choosePalette, theme, night } = usePrismPreferences()
const { image, opacity, blur, dim, select, clear, failure } = usePrismWallpaper()
function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) select(file)
  input.value = ''
}
const sourceLabel = computed(() => locale.value.startsWith('zh') ? '光学组件源码' : 'Optics source')
const fullSourceLabel = computed(() => locale.value.startsWith('zh') ? '工作台源码' : 'Studio source')
const studioSourceUrl = document.querySelector<HTMLLinkElement>('link[rel="prism-source"]')?.getAttribute('href')
const titleId = `prism-controls-${useId()}`
const dialog = ref<HTMLDialogElement>()
const trigger = ref<HTMLButtonElement>()
function closeBackdrop(event: MouseEvent) {
  const bounds = dialog.value?.getBoundingClientRect()
  if (bounds && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.value?.close()
}
</script>

<style scoped>
.prism-switch { display: inline-flex; align-items: center; gap: 7px; flex: none; border: 0; background: transparent; min-height: 40px; padding: 4px 7px; border-radius: 6px; color: var(--console-text); font: 550 12px/1 var(--console-font); cursor: pointer; }
.prism-switch:hover { background: var(--console-selected); }
.prism-swatch-wheel { width: 17px; aspect-ratio: 1; border-radius: 50%; background: conic-gradient(from 215deg,#e5bb8e,#ddadbf,#aba9e7,#9cc9e9,#a7d1c8,#e5bb8e); box-shadow: inset 0 0 0 1px #32313b2b; }
.prism-controls { position: fixed; inset: 0; box-sizing: border-box; margin: auto; width: min(400px, calc(100vw - 24px)); height: max-content; max-height: calc(100dvh - 28px); overflow: auto; overscroll-behavior: contain; color: var(--console-text); background: var(--console-panel-solid); border: 1px solid var(--console-line); border-radius: 16px; padding: 21px; box-shadow: var(--prism-bevel), 0 22px 80px #17131e55; font: 400 14px/1.45 var(--console-font); text-align: start; }
.prism-controls::backdrop { background: #12101765; }
.prism-controls header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.prism-controls h2 { margin: 0; font: 550 26px/1.16 var(--ritel-display, Georgia, serif); }
.prism-controls fieldset { min-width: 0; padding: 0; margin: 0 0 15px; border: 0; }
.prism-controls legend { font-weight: 600; padding: 0; margin-bottom: 7px; }
.prism-palette-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.prism-palette-choice { position: relative; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 5px 8px; border: 1px solid var(--console-line); border-radius: 7px; color: var(--console-text); font-size: 12px; cursor: pointer; }
.prism-palette-choice:has(:checked) { border-color: var(--console-accent-ink); background: var(--console-selected); }
.prism-palette-choice svg { margin-left: auto; flex: none; }
.prism-palette-choice input, .prism-segment input { position: absolute; inset: 0; opacity: 0; height: 100%; width: 100%; margin: 0; cursor: pointer; }
.prism-palette-choice:has(:focus-visible), .prism-segment label:has(:focus-visible) { outline: 2px solid var(--console-accent-ink); outline-offset: 2px; }
.prism-palette-sample { flex: none; display: flex; overflow: hidden; width: 24px; height: 22px; border: 1px solid #8887; border-radius: 4px; transform: skewY(-7deg); }
.prism-palette-sample > * { flex: 1; background: var(--paper); }
.prism-palette-sample > :first-child { background: var(--side); }.prism-palette-sample > :last-child { background: var(--spark); }
[data-swatch=alabaster] { --paper:#f6f4ee; --side:#ded4c3; --spark:#b68d6e; } [data-swatch=crystal] { --paper:#f4f7fb; --side:#cbd8e8; --spark:#a6b9e4; }
[data-swatch=obsidian] { --paper:#23232c; --side:#101017; --spark:#7c82b2; } [data-swatch=charcoal] { --paper:#38332e; --side:#161410; --spark:#ac8c71; }
.prism-follow { display: inline-flex; align-items: center; gap: 8px; min-height: 38px; color: var(--console-muted); font-size: 12px; cursor: pointer; }
.prism-follow input[type='checkbox'] { width: 16px; height: 16px; margin: 0; accent-color: var(--console-accent-ink); cursor: pointer; flex: none; }
.prism-segment { display: flex; gap: 3px; border-radius: 8px; background: var(--console-selected); padding: 3px; }
.prism-segment label { flex: 1; display: grid; place-items: center; position: relative; min-height: 38px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.prism-segment label:has(:checked) { background: var(--console-panel-solid); box-shadow: var(--prism-bevel); font-weight: 600; }
.prism-wallpaper-options { margin:0 0 12px; font-size:13px; }
.prism-wallpaper-options summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; list-style: none; cursor: pointer; min-height: 36px; padding-block: 5px; font-weight: 600; }
.prism-wallpaper-options summary::-webkit-details-marker { display: none; }
.prism-wallpaper-options summary svg { transition: transform 160ms ease-out; color: var(--console-muted); flex: none; }
.prism-wallpaper-options[open] > summary svg { transform: rotate(180deg); }
.prism-wallpaper-options small { overflow-wrap:anywhere; font-weight:400; }.prism-wallpaper-options p { font-size:12px; color:var(--console-muted); }
.prism-wallpaper-options label:not(.prism-file) { display:grid; grid-template-columns:1fr auto; gap:2px 6px; margin-block:5px; }.prism-wallpaper-options input[type=range] { grid-column:span 2; width:100%; }
.prism-file, .prism-wallpaper-options button { display:inline-flex; position:relative; align-items:center; padding:6px 10px; min-height:36px; color:var(--console-text); border:1px solid var(--console-line); border-radius:6px; background:var(--console-selected); cursor:pointer; }
.prism-file:focus-within { outline:2px solid var(--console-accent-ink); }.prism-file input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; }
.prism-controls footer { border-top: 1px solid var(--console-line); padding-top: 12px; color: var(--console-muted); font-size: 12px; }
.prism-controls footer a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 860px) { .prism-switch { min-width: 38px; justify-content:center; } .prism-switch > span:last-child { display:none; } }
@media (pointer:coarse) { .prism-switch, .prism-segment label, .prism-follow { min-height:44px; } }
</style>
