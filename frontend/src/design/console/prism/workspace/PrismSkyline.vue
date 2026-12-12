<!-- Obsidian Prism © 2026 RMvdesi. GPL-3.0-only. Ritel.SI horizon adapter, 2026-12-12. -->
<template>
  <div ref="surface" class="prism-skyline prism-author-home ag-v2-stage" data-mode="horizon"
    :data-theme="dark ? 'dark' : 'light'" :data-palette="warm ? 'warm' : 'obsidian'"
    :data-light-preset="palette === 'alabaster' ? 'alabaster' : 'crystal'" :data-scene="scene" aria-hidden="true">
    <div v-if="scene !== 'eco'" class="ag-v2-ripple-backdrop">
      <canvas ref="glowCanvas" class="ag-cs-brand-glow ag-v2-brand-glow" />
      <canvas ref="glyphCanvas" class="ag-cs-ripple-canvas" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useDocumentVisibility, useElementVisibility, useMediaQuery } from '@vueuse/core'
import type { PrismPalette, PrismScene } from '../preferences'
import '../upstream/home-material.css'

const props = defineProps<{ palette: PrismPalette; scene: PrismScene }>()
const surface = ref<HTMLElement>()
const glowCanvas = ref<HTMLCanvasElement>()
const glyphCanvas = ref<HTMLCanvasElement>()
const dark = computed(() => props.palette === 'obsidian' || props.palette === 'charcoal')
const warm = computed(() => props.palette === 'charcoal' || props.palette === 'alabaster')
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const visible = useElementVisibility(surface)
const visibility = useDocumentVisibility()

watch(glyphCanvas, async (canvas, _, cleanup) => {
  const host = surface.value
  const glow = glowCanvas.value
  if (!host || !canvas || !glow) return
  const { mountHorizon } = await import('../upstream/skyline')
  if (glyphCanvas.value !== canvas || !host.isConnected) return
  const pointer = host.closest<HTMLElement>('[data-prism-pointer-surface], .console-frame') ?? host.parentElement ?? host
  const horizon = mountHorizon(host, canvas, glow, pointer)
  const stop = watch([visible, visibility, reduced, () => props.scene, () => props.palette], () => {
    horizon.refresh(reduced.value || props.scene !== 'full', visible.value && visibility.value === 'visible')
  }, { immediate: true, flush: 'post' })
  cleanup(() => { stop(); horizon.dispose() })
}, { flush: 'post' })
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
.prism-skyline > .ag-v2-ripple-backdrop { inset: 0; }
@media (forced-colors: active) { .ag-v2-ripple-backdrop { opacity: 0; } }
</style>
