<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import PrismOrbits from '../upstream/PrismOrbits.vue'
import type { PrismPalette } from '../preferences'
import '../upstream/home-material.css'

const PrismSkyline = defineAsyncComponent(() => import('./PrismSkyline.vue'))
const props = withDefaults(
  defineProps<{
    motion?: boolean
    companions?: boolean
    palette?: PrismPalette
  }>(),
  { motion: true, companions: true, palette: 'obsidian' },
)
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const pane = ref<HTMLElement>()
const reflection = ref<HTMLElement>()
const orbit = ref<HTMLElement>()
const glint = ref<HTMLElement>()
const ripple = ref<HTMLElement>()
let frame = 0
let wave: Animation | undefined
let pointerX = 0
let pointerY = 0

function follow(event: PointerEvent) {
  if (!props.motion || reduced.value || event.pointerType === 'touch') return
  pointerX = event.clientX
  pointerY = event.clientY
  if (!frame) frame = requestAnimationFrame(paint)
}

function paint() {
  frame = 0
  const box = pane.value?.getBoundingClientRect()
  if (!box?.width || !box.height || !reflection.value || !orbit.value || !glint.value) return
  const localX = pointerX - box.left
  const localY = pointerY - box.top
  reflection.value.style.transform = `translate3d(${localX}px,${localY}px,0)`
  glint.value.style.transform = `translate3d(${localX}px,0,0)`
  orbit.value.style.transform = `translate3d(${(localX / box.width - 0.5) * 22}px,${(localY / box.height - 0.5) * 13}px,0)`
}

function settle() {
  cancelAnimationFrame(frame)
  frame = 0
  if (orbit.value) orbit.value.style.transform = ''
}

function disturb(event: PointerEvent) {
  if (!props.motion || reduced.value || !event.isPrimary || event.button !== 0 || !ripple.value?.animate)
    return
  const box = pane.value!.getBoundingClientRect()
  const center = `translate3d(${event.clientX - box.left}px,${event.clientY - box.top}px,0)`
  wave?.cancel()
  wave = ripple.value.animate(
    [
      { transform: `${center} scale(.12)`, opacity: 0 },
      { transform: `${center} scale(.34)`, opacity: 0.7, offset: 0.13 },
      { transform: `${center} scale(1)`, opacity: 0 },
    ],
    { duration: 540, easing: 'cubic-bezier(.22,1,.36,1)' },
  )
}

function stop() {
  settle()
  wave?.cancel()
}
watch([reduced, () => props.motion], stop)
onBeforeUnmount(stop)
</script>

<template>
  <div
    ref="pane"
    class="spectrum-pane"
    :data-motion="motion && !reduced"
    :data-tone="palette"
    @pointermove.passive="follow"
    @pointerdown.passive="disturb"
    @pointerleave="settle"
  >
    <PrismSkyline
      v-if="companions && motion && !reduced"
      class="spectrum-perch"
      mode="companions"
      scene="full"
      :palette="palette"
    />
    <div
      class="spectrum-glass prism-author-home ag-v2-stage"
      aria-hidden="true"
      :data-theme="palette === 'crystal' || palette === 'alabaster' ? 'light' : 'dark'"
      :data-palette="palette === 'charcoal' || palette === 'alabaster' ? 'warm' : 'obsidian'"
    >
      <div class="ag-v2-bento-chassis spectrum-chassis">
        <div ref="orbit" class="spectrum-orbit"><PrismOrbits /></div>
        <div ref="reflection" class="spectrum-reflection" />
        <div ref="ripple" class="spectrum-ripple" />
        <span ref="glint" class="spectrum-glint" />
        <div v-if="motion && !reduced" class="spectrum-caustic" data-ag-cs-caustic="1" />
      </div>
    </div>
    <div class="spectrum-body"><slot /></div>
  </div>
</template>

<style scoped>
.spectrum-pane {
  --spectrum-settle: cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  isolation: isolate;
  border-radius: 16px;
  min-width: 0;
  color: var(--console-text);
}
.spectrum-glass.ag-v2-stage {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: transparent;
  pointer-events: none;
}
.spectrum-pane .spectrum-chassis {
  width: 100%;
  height: 100%;
  overflow: hidden;
  isolation: isolate;
  border-radius: inherit;
  background-color: color-mix(in srgb, var(--surface-1) 79%, transparent);
  background-image: var(--ag-sheen), radial-gradient(ellipse at 27% 0%, #768df011, transparent 69%);
  backdrop-filter: blur(18px) saturate(132%);
  -webkit-backdrop-filter: blur(18px) saturate(132%);
  box-shadow:
    var(--elevation-1),
    inset 0 0 0 1px var(--border),
    inset 0 1px 0 var(--specular-color);
}
.spectrum-orbit {
  position: absolute;
  inset: -3%;
  transition: transform 0.5s var(--spectrum-settle);
  mask-image: linear-gradient(to bottom, #0005, #0003 24%, #000b 44%, #000);
}
.spectrum-orbit :deep(.ag-v2-orbit-node) {
  opacity: 0.78;
}
.spectrum-orbit :deep(.ag-v2-orbit-arc.is-dashed) {
  stroke-width: 1.3;
}
.spectrum-reflection,
.spectrum-ripple,
.spectrum-glint,
.spectrum-caustic {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.spectrum-reflection {
  width: 580px;
  height: 400px;
  left: -290px;
  top: -200px;
  background: radial-gradient(
    ellipse,
    rgb(135 184 255 / 0.12),
    rgb(171 149 255 / 0.043) 39%,
    transparent 70%
  );
  transition:
    transform 0.24s var(--spectrum-settle),
    opacity 0.26s ease;
}
.spectrum-glint {
  top: 0;
  left: -150px;
  width: 300px;
  height: 1px;
  background: linear-gradient(90deg, transparent, #76a5f8, #c2f8ff, #c9aaff, #f3bca9, transparent);
  transition:
    transform 0.32s var(--spectrum-settle),
    opacity 0.18s ease;
}
.spectrum-ripple {
  width: 350px;
  height: 350px;
  left: -175px;
  top: -175px;
  border-radius: 50%;
  background: radial-gradient(
    circle closest-side,
    #cbb3fc00 50%,
    #7db2ff36 94%,
    #a9d6ffae 95%,
    #a9d6ff00 96%
  );
}
.spectrum-chassis .spectrum-caustic {
  position: absolute;
  inset: 0;
  opacity: 0.88;
  border-radius: inherit;
}
.spectrum-body {
  border-radius: inherit;
  min-width: 0;
  overflow: clip;
}
.spectrum-pane > .spectrum-perch.prism-skyline {
  position: absolute;
  bottom: 100%;
  inset-inline: 0;
  margin-inline: auto;
  width: min(100%, max(340px, 42%));
  height: 84px;
  z-index: 2;
}
@media (hover: hover) and (pointer: fine) {
  .spectrum-pane[data-motion='true']:hover :is(.spectrum-reflection, .spectrum-glint) {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .spectrum-pane[data-motion='true'] .spectrum-chassis::before {
    animation: rim-arrive 0.48s var(--spectrum-settle) both;
  }
}
@keyframes rim-arrive {
  from {
    opacity: 0;
    transform: translateX(-30%) scaleX(0.4);
  }
}
.spectrum-pane[data-motion='false'] .spectrum-orbit {
  transition: none;
}
@media (max-width: 700px) {
  .spectrum-pane {
    border-radius: 13px;
  }
}
@media (prefers-reduced-transparency: reduce) {
  .spectrum-pane .spectrum-chassis {
    background-color: var(--surface-1);
    backdrop-filter: none;
  }
}
</style>
