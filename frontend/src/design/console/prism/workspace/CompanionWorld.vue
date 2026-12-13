<!-- Ritel.SI viewport integration, 2026-12-12. Obsidian Prism © 2026 RMvdesi. GPL-3.0-only. -->
<template>
  <div v-if="!reduced" ref="host" class="companion-world prism-author-home ag-v2-stage"
    :data-ag-cs-theme="dark ? 'dark' : 'light'" :data-theme="dark ? 'dark' : 'light'"
    :data-ag-cs-palette="warm ? 'warm' : 'obsidian'" role="group" :aria-label="labels.group"
    @keydown="activate" @click="activate">
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import type { PrismPalette } from '../preferences'
import { skipUnavailableEffect } from '../optionalEffect'
import { roam } from './companionTravel'
import '../upstream/home-material.css'

const props = defineProps<{ page: string; palette: PrismPalette }>()
const dark = computed(() => props.palette === 'obsidian' || props.palette === 'charcoal')
const warm = computed(() => props.palette === 'charcoal' || props.palette === 'alabaster')
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const wide = useMediaQuery('(min-width: 900px)')
const { locale } = useI18n()
const host = ref<HTMLElement>()
let world: ReturnType<typeof roam> | undefined

const labels = computed(() => {
  if (locale.value.startsWith('en')) return {
    group: 'Pixel companions', verb: 'Pet', cat: 'Gemini cat', clawd: 'Claude crab',
    dragon: 'GPT white dragon', whale: 'DeepSeek blue whale', grok: 'Grok robot',
  }
  if (/Hant|HK|TW/.test(locale.value)) return {
    group: '像素夥伴', verb: '輕觸', cat: 'Gemini 貓', clawd: 'Claude 蟹',
    dragon: 'GPT 白龍', whale: 'DeepSeek 藍鯨', grok: 'Grok 機械人',
  }
  return {
    group: '像素伙伴', verb: '轻触', cat: 'Gemini 猫', clawd: 'Claude 蟹',
    dragon: 'GPT 白龙', whale: 'DeepSeek 蓝鲸', grok: 'Grok 机器人',
  }
})

function labelActors() {
  for (const actor of host.value?.querySelectorAll<HTMLElement>('[data-mascot-id]') ?? []) {
    const name = labels.value[actor.dataset.mascotId as keyof typeof labels.value]
    if (!name) continue
    actor.tabIndex = 0
    actor.title = name
    actor.setAttribute('aria-label', `${labels.value.verb} ${name}`)
  }
}

function activate(event: KeyboardEvent | MouseEvent) {
  if (event.detail || !(event.target instanceof HTMLElement)) return
  if ('key' in event && (event.repeat || !['Enter', ' '].includes(event.key))) return
  const id = event.target.dataset.mascotId
  if (!id) return
  event.preventDefault()
  world?.poke(id)
}

watch(host, async (stage, _, cleanup) => {
  if (!stage) return
  let disposed = false
  cleanup(() => {
    disposed = true
    world?.dispose()
    world = undefined
  })
  const [engine, guest] = await Promise.all([
    import('../upstream/dual-mascot-rig.js').catch(skipUnavailableEffect),
    import('../upstream/grokSprite').then(({ createGrokSprite }) => createGrokSprite()).catch(() => undefined),
  ])
  if (!engine || disposed || !stage.isConnected) return
  const rig = engine.default.mountDualMascotStage(stage, {
    camp: 'gemini', mascot: wide.value ? 'quad-minis' : 'quad', guest, roaming: true,
  })
  if (!rig) return
  world = roam(stage, rig)
  labelActors()
}, { flush: 'post' })
watch(labels, labelActors)
watch(wide, enabled => { world?.setMinis(enabled); labelActors() })
watch(() => props.page, () => world?.navigate(), { flush: 'post' })
</script>

<style scoped>
.companion-world.ag-v2-stage {
  position: fixed;
  inset: 0;
  z-index: 32;
  overflow: clip;
  isolation: isolate;
  pointer-events: none;
  background: transparent;
  user-select: none;
  -webkit-user-select: none;
}
.companion-world :deep(.ag-v2-habitat-prop) { display: none; }
.companion-world :deep(.ag-v2-mini-pile) { inset: 0 auto auto 0; }
.companion-world :deep(.ag-v2-mini-crab-canvas) { clip-path: inset(0 0 5px); }
.companion-world :deep(.ag-v2-mini-crab-canvas),
.companion-world :deep(.ag-v2-mascot-actor) {
  top: 0;
  bottom: auto;
  transform-origin: 50% 96%;
  transition: none;
  pointer-events: none;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}
.companion-world :deep(.ag-v2-mascot-actor::after) {
  content: '';
  position: absolute;
  inset: auto 26px 4px;
  height: 42px;
  pointer-events: auto;
  touch-action: none;
}
.companion-world :deep(.ag-v2-mascot-actor:focus-visible::after) {
  outline: 2px solid var(--primary, #7698fa);
  border-radius: 4px;
}
.companion-world :deep([data-flight]::before) { visibility: hidden; }
.companion-world :deep([data-sheltered]) { visibility: hidden; }
.companion-world[data-repositioning] :deep(.ag-v2-mascot-actor::after),
.companion-world[data-repositioning] :deep(.ag-v2-mini-crab-canvas),
.companion-world :deep(:is([data-flight], [data-sheltered])::after),
.companion-world :deep(.ag-v2-mini-crab-canvas:is([data-flight], [data-sheltered])) {
  pointer-events: none !important;
}
@media print { .companion-world { display: none; } }
</style>
