<!-- Obsidian Prism © 2026 RMvdesi. GPL-3.0-only. Ritel.SI component adapter, 2026-12-02. -->
<template>
  <div
    ref="surface"
    class="prism-skyline prism-author-home ag-v2-stage"
    :data-mode="mode"
    :data-theme="theme"
    :data-palette="family"
    :data-light-preset="preset"
    :data-scene="scene"
    :aria-hidden="mode === 'horizon' ? 'true' : undefined"
  >
    <div
      v-if="mode !== 'companions' && scene !== 'eco'"
      :key="`${mode}-${scene}-horizon`"
      class="ag-v2-ripple-backdrop"
      aria-hidden="true"
    >
      <canvas ref="glowCanvas" class="ag-cs-brand-glow ag-v2-brand-glow" />
      <canvas ref="glyphCanvas" class="ag-cs-ripple-canvas" />
    </div>
    <div
      v-if="mode !== 'horizon' && scene === 'full'"
      ref="companions"
      :key="`${mode}-companions`"
      class="ag-v2-mascot-stage"
      :data-ag-cs-theme="theme"
      :data-ag-cs-palette="family"
      :data-ag-cs-motion="reduced ? 'off' : 'standard'"
      :aria-label="petLabel"
      role="group"
      @keydown="keyboard"
      @click="activateCompanion"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PrismPalette, PrismScene } from '../preferences'
import type { MascotRig } from '../upstream/dual-mascot-rig.js'
import type { mountHorizon } from '../upstream/skyline'
import '../upstream/home-material.css'

const props = withDefaults(
  defineProps<{
    palette?: PrismPalette
    scene?: PrismScene
    mode?: 'horizon' | 'companions' | 'both'
    locale?: string
    streaming?: boolean
  }>(),
  {
    palette: 'alabaster',
    scene: 'full',
    mode: 'horizon',
    streaming: false
  }
)
const surface = ref<HTMLElement>(),
  glowCanvas = ref<HTMLCanvasElement>(),
  glyphCanvas = ref<HTMLCanvasElement>(),
  companions = ref<HTMLElement>()
const reduced = ref(false)
const theme = computed(() =>
  props.palette === 'obsidian' || props.palette === 'charcoal'
    ? 'dark'
    : 'light'
)
const family = computed(() =>
  props.palette === 'charcoal' || props.palette === 'alabaster'
    ? 'warm'
    : 'obsidian'
)
const preset = computed(() =>
  props.palette === 'alabaster' ? 'alabaster' : 'crystal'
)
const { locale: appLocale } = useI18n()
const language = computed(() => {
  const tag = props.locale || appLocale.value
  if (tag.startsWith('en')) return 'en'
  return /Hant|HK|TW/.test(tag) ? 'hant' : 'zh'
})
const petLabel = computed(() => ({ en: 'Pixel companions', hant: '像素夥伴', zh: '像素伙伴' })[language.value])
const companionsById: Record<string, Record<'zh' | 'hant' | 'en', string>> = {
  cat: { zh: 'Gemini 猫', hant: 'Gemini 貓', en: 'Gemini cat' },
  clawd: { zh: 'Claude 蟹', hant: 'Claude 蟹', en: 'Claude crab' },
  dragon: { zh: 'GPT 白龙', hant: 'GPT 白龍', en: 'GPT white dragon' },
  whale: { zh: 'DeepSeek 蓝鲸', hant: 'DeepSeek 藍鯨', en: 'DeepSeek blue whale' },
  grok: { zh: 'Grok 机器人', hant: 'Grok 機械人', en: 'Grok robot' },
}
const lineup = (width: number) => width >= 425 ? 'quad-minis' : 'quad'
let mounted = false,
  visible = true,
  version = 0
let horizon: ReturnType<typeof mountHorizon> | undefined,
  rig: MascotRig | null = null
let media: MediaQueryList | undefined,
  observer: IntersectionObserver | undefined,
  stageSize: ResizeObserver | undefined
function refresh() {
  const running = visible && !document.hidden
  horizon?.refresh(reduced.value || props.scene !== 'full', running)
  rig?.setState({ reducedMotion: reduced.value, streaming: props.streaming })
  rig?.park(!running)
  // The original character buttons are pointer-only in the host. Keep the original actors keyboard-operable here.
  const action = { en: 'Pet', hant: '輕觸', zh: '轻触' }[language.value]
  for (const actor of companions.value?.querySelectorAll<HTMLElement>(
    '[data-mascot-id]'
  ) ?? []) {
    const name = companionsById[actor.dataset.mascotId || '']?.[language.value]
    if (!name) continue
    actor.tabIndex = 0
    actor.title = name
    actor.setAttribute('aria-label', `${action} ${name}`)
  }
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  if (!event.repeat) activateCompanion(event)
}
function activateCompanion(event: KeyboardEvent | MouseEvent) {
  // The rig has already handled physical taps on pointerup.
  if (event.detail) return
  const actor = (event.target as HTMLElement).closest<HTMLElement>(
    '[data-mascot-id]'
  )
  if (actor?.dataset.mascotId) rig?.poke(actor.dataset.mascotId)
}
async function mount() {
  const request = ++version
  stageSize?.disconnect()
  rig?.dispose()
  rig = null
  horizon?.dispose()
  horizon = undefined
  if (!mounted || !surface.value || !visible || props.scene === 'eco') return
  const host = surface.value
  const pointerArea =
    host.closest<HTMLElement>('[data-prism-pointer-surface]') ||
    host.closest<HTMLElement>('.console-frame') ||
    host.parentElement ||
    host
  if (glowCanvas.value && glyphCanvas.value) {
    const { mountHorizon } = await import('../upstream/skyline')
    if (request !== version || !glowCanvas.value || !glyphCanvas.value) return
    horizon = mountHorizon(
      host,
      glyphCanvas.value,
      glowCanvas.value,
      pointerArea
    )
  }
  if (companions.value) {
    const [{ default: engine }, guest] = await Promise.all([
      import('../upstream/dual-mascot-rig.js'),
      import('../upstream/grokSprite').then(({ createGrokSprite }) => createGrokSprite()).catch(() => undefined),
    ])
    if (request !== version || !companions.value) return
    const data = new Map<string, string>()
    let mascot = lineup(companions.value.clientWidth)
    rig = engine.mountDualMascotStage(companions.value, {
      camp: 'gemini',
      mascot,
      guest,
      reducedMotion: reduced.value,
      streaming: props.streaming,
      storage: {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
          data.set(key, value)
        },
        removeItem: (key) => {
          data.delete(key)
        }
      }
    })
    if (typeof ResizeObserver === 'function') {
      stageSize = new ResizeObserver(([entry]) => {
        const next = lineup(entry.contentRect.width)
        if (request !== version || next === mascot) return
        mascot = next
        rig?.setState({ mascot })
        refresh()
      })
      stageSize.observe(companions.value)
    }
  }
  refresh()
}
function motion() {
  reduced.value = !!media?.matches
  refresh()
}
watch(() => [props.scene, props.mode], mount, { flush: 'post' })
watch(() => [props.palette, props.streaming, language.value], refresh, {
  flush: 'post'
})
onMounted(() => {
  mounted = true
  media = window.matchMedia('(prefers-reduced-motion: reduce)')
  motion()
  media.addEventListener('change', motion)
  document.addEventListener('visibilitychange', refresh)
  if (surface.value && typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => {
      const flip = visible !== entries[0].isIntersecting
      visible = entries[0].isIntersecting
      if (flip && visible && !rig && !horizon) void mount()
      else if (flip) refresh()
    })
    observer.observe(surface.value)
  }
  void mount()
})
onBeforeUnmount(() => {
  mounted = false
  version++
  observer?.disconnect()
  stageSize?.disconnect()
  media?.removeEventListener('change', motion)
  document.removeEventListener('visibilitychange', refresh)
  horizon?.dispose()
  rig?.dispose()
})
</script>
<style scoped>
.prism-skyline.ag-v2-stage {
  position: relative;
  min-width: 0;
  width: 100%;
  height: 100%;
  isolation: isolate;
  background: transparent;
  pointer-events: none;
}
.prism-skyline[data-mode='companions'] {
  container-type: inline-size;
  height: 84px;
}
.prism-skyline :deep(.ag-v2-habitat-prop) {
  translate: 36px 0;
}
@container (max-width: 424px) {
  .prism-skyline :deep(.ag-v2-habitat-prop) {
    display: none;
  }
}
.prism-skyline > .ag-v2-ripple-backdrop {
  inset: 0;
}
.prism-skyline .ag-v2-mascot-stage {
  inset: auto 0 0;
  width: 100%;
  height: 84px;
  pointer-events: none;
}
.prism-skyline :deep([data-mascot-id]) {
  pointer-events: none;
}
/* The 96 × 84 backing canvases overlap. Only the character should catch a drag. */
.prism-skyline :deep([data-mascot-id]::after) {
  content: '';
  position: absolute;
  inset: auto 26px 0;
  height: 44px;
  pointer-events: auto;
  touch-action: none;
}
.prism-skyline :deep([data-mascot-id]:focus-visible::after) {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
  border-radius: 4px;
}
@media (forced-colors: active) {
  .ag-v2-ripple-backdrop {
    opacity: 0;
  }
}
</style>
