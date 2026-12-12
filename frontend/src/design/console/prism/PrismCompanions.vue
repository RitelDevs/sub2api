<template>
  <div ref="stage" class="prism-companions" role="group" :aria-label="copy.group" :data-dozing="dozing">
    <p :id="helpId" class="sr-only">{{ copy.help }}</p>
    <button v-for="kind in kinds" :key="kind" type="button" class="companion"
      :data-kind="kind" :data-stacked="top === kind" :aria-label="copy[kind]" :aria-describedby="helpId"
      :disabled="paused" :style="{ transform: position(left[kind], top === kind ? perch : 0) }"
      @pointerdown="startDrag($event, kind)" @pointermove="trackDrag" @pointerup="endDrag"
      @pointercancel="cancelDrag" @lostpointercapture="cancelDrag" @keydown="onKey($event, kind)"
      @click="activate($event, kind)">
      <canvas width="20" height="14" aria-hidden="true" />
    </button>
    <span class="sr-only" role="status">{{ status }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{ locale?: string; paused?: boolean }>(), { paused: false })
const { locale: uiLocale } = useI18n()
const words = {
  en: { group: 'Pixel companions', crab: 'Ochre crab', cat: 'Violet cat', help: 'Tap or press Enter to hop. Drag to move. Use Left and Right to walk, Up to stack, Down to step off.', stacked: 'On top', ground: 'On the ground', hop: 'Hop' },
  zh: { group: '像素伙伴', crab: '赭色小蟹', cat: '紫猫', help: '轻点或按回车跳跃。拖动或按左右键移动，按上键叠放，按下键回到地面。', stacked: '已叠在上方', ground: '已回到地面', hop: '跳了一下' },
  hk: { group: '像素夥伴', crab: '赭色小蟹', cat: '紫貓', help: '輕點或按 Enter 跳躍。拖動或按左右鍵移動，按上鍵疊放，按下鍵回到地面。', stacked: '已疊在上方', ground: '已回到地面', hop: '跳了一下' },
}
const copy = computed(() => {
  const code = props.locale || uiLocale.value
  if (/^zh-(hant|tw|hk|mo)/i.test(code)) return words.hk
  return /^zh/i.test(code) ? words.zh : words.en
})

const kinds = ['crab', 'cat'] as const
type Kind = (typeof kinds)[number]
const other = (kind: Kind): Kind => kind === 'crab' ? 'cat' : 'crab'
const skin = {
  crab: { x: '#603a2e', s: '#a75743', m: '#d8855a', h: '#f5b77c', a: '#f5dfba' },
  cat: { x: '#3d304d', s: '#79608e', m: '#a78abd', h: '#d0b4da', a: '#e4bbba' },
}
// Both silhouettes are drawn on a 20 × 14 grid, including the open claw and curled tail.
const pixels = {
  crab: [
    '....................', '....................', '.hh..h........h..hh.', '.hm.mh..x..x..hm.mh.',
    '..mms...m..m...smm..', '..sms..hmmmmh..sms..', '...mshhmmmmmmhhsm...', '....smmmmhhmmmms....',
    '.xx..smmmaammmss.xx.', '...xssmmmmmmmmssx...', '..ss..ssssssss..ss..', '.ms..ss......ss..sm.',
    '....sx........xs....', '....................',
  ],
  cat: [
    '....x......x........', '....mx....xm........', '....mhmxxmhm........', '....mhmmmmhm........',
    '...smmmmmmmmx.......', '...smmmmmmmms...xx..', '...smmmmammms..xhmx.', '....smaaaamms..xhm..',
    '.....smmmmmms..xm...', '.....shhmmmms.xms...', '.....shhmmmmmmms....', '.....smmmmmmmms.....',
    '.....xmmx..xmmx.....', '....................',
  ],
}

const stage = ref<HTMLElement>()
const helpId = useId()
const status = ref('')
const left = reactive<Record<Kind, number>>({ crab: 6, cat: 63 })
const top = ref<Kind | null>(null)
const dozing = ref(false)
const perch = 22
const maxX = 72
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const position = (x: number, y: number) => `translate(${Math.round(x)}px, ${-Math.round(y)}px)`
const buttonFor = (kind: Kind) => stage.value?.querySelector<HTMLButtonElement>(`[data-kind="${kind}"]`) ?? undefined
let idle: ReturnType<typeof setTimeout> | undefined
let media: MediaQueryList | undefined
let observer: IntersectionObserver | undefined
let onscreen = true
let draggedClick = false
const hops = new Map<Kind, Animation>()

function paint() {
  for (const kind of kinds) {
    const ctx = buttonFor(kind)?.querySelector('canvas')?.getContext('2d')
    if (!ctx) continue
    ctx.clearRect(0, 0, 20, 14)
    pixels[kind].forEach((row, y) => {
      Array.from(row).forEach((cell, x) => {
        if (cell === '.') return
        ctx.fillStyle = skin[kind][cell as keyof typeof skin.crab]
        ctx.fillRect(x, y, 1, 1)
      })
    })
    ctx.fillStyle = skin[kind].x
    const eyes = kind === 'crab' ? [8, 11] : [6, 10]
    for (const x of eyes) ctx.fillRect(x, kind === 'crab' ? 3 : 5, dozing.value ? 2 : 1, 1)
  }
}

function wake() {
  clearTimeout(idle)
  if (props.paused || !onscreen || document.hidden) {
    dozing.value = true
    for (const animation of hops.values()) animation.cancel()
    hops.clear()
    cancelDrag()
    return
  }
  dozing.value = false
  idle = setTimeout(() => { if (!drag) dozing.value = true }, 10000)
}

function activate(event: MouseEvent, kind: Kind) {
  if (props.paused || (event.detail > 0 && draggedClick)) return
  wake()
  status.value = `${copy.value[kind]} · ${copy.value.hop}`
  if (media?.matches) return
  const sprite = buttonFor(kind)?.querySelector('canvas')
  hops.get(kind)?.cancel()
  const hop = sprite?.animate?.([
    { transform: 'translateY(0)' }, { transform: 'translateY(-8px)', offset: 0.42 },
    { transform: 'translateY(0)' },
  ], { duration: 285, easing: 'ease-in-out' })
  if (hop) {
    hops.set(kind, hop)
    hop.onfinish = () => { if (hops.get(kind) === hop) hops.delete(kind) }
  }
}

function stack(kind: Kind) {
  left[kind] = left[other(kind)]
  top.value = kind
  status.value = `${copy.value[kind]} · ${copy.value.stacked}`
}

function putDown(kind: Kind, x: number) {
  const peer = other(kind)
  if (Math.abs(x - left[peer]) < 32) x = left[peer] > maxX / 2 ? left[peer] - 36 : left[peer] + 36
  left[kind] = clamp(x, 0, maxX)
  top.value = null
  status.value = `${copy.value[kind]} · ${copy.value.ground}`
}

function onKey(event: KeyboardEvent, kind: Kind) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape'].includes(event.key)) return
  event.preventDefault()
  if (event.key === 'Escape') { cancelDrag(); return }
  wake()
  if (event.key === 'ArrowUp') { stack(kind); return }
  if (event.key === 'ArrowDown') { if (top.value === kind) putDown(kind, left[kind]); return }
  if (top.value === kind) { putDown(kind, left[kind]); return }
  const next = clamp(left[kind] + (event.key === 'ArrowLeft' ? -6 : 6), 0, maxX)
  const peer = other(kind)
  if (top.value === peer) left[peer] = next
  else if (Math.abs(next - left[peer]) < 30) return
  left[kind] = next
}

interface Drag {
  id: number; kind: Kind; button: HTMLButtonElement; startX: number; startY: number
  x: number; y: number; originY: number; moved: boolean; passenger?: HTMLButtonElement
}
let drag: Drag | undefined

function startDrag(event: PointerEvent, kind: Kind) {
  if (drag || !event.isPrimary || event.button !== 0 || props.paused) return
  wake()
  draggedClick = false
  const button = event.currentTarget as HTMLButtonElement
  const y = top.value === kind ? perch : 0
  const passenger = top.value === other(kind) ? buttonFor(other(kind)) : undefined
  drag = { id: event.pointerId, kind, button, startX: event.clientX, startY: event.clientY, x: left[kind], y, originY: y, moved: false, passenger }
  button.setPointerCapture(event.pointerId)
}

function trackDrag(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId) return
  const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
  if (!drag.moved && Math.hypot(dx, dy) < 4) return
  drag.moved = true
  drag.x = clamp(left[drag.kind] + dx, 0, maxX)
  drag.y = drag.passenger ? 0 : clamp(drag.originY - dy, 0, perch)
  drag.button.style.transform = position(drag.x, drag.y)
  if (drag.passenger) drag.passenger.style.transform = position(drag.x, perch)
}

function syncPositions() {
  for (const kind of kinds) {
    const button = buttonFor(kind)
    if (button) button.style.transform = position(left[kind], top.value === kind ? perch : 0)
  }
}

function releaseCapture() {
  const current = drag
  drag = undefined
  if (current?.button.hasPointerCapture(current.id)) current.button.releasePointerCapture(current.id)
}

function cancelDrag(event?: PointerEvent) {
  if (!drag || (event && event.pointerId !== drag.id)) return
  draggedClick = drag.moved
  releaseCapture()
  syncPositions()
}

function endDrag(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  trackDrag(event)
  const { kind, x, y, moved, passenger } = drag
  releaseCapture()
  draggedClick = moved
  if (moved) {
    if (passenger) left[kind] = left[other(kind)] = x
    else if (y >= 8 && Math.abs(x - left[other(kind)]) <= 20) stack(kind)
    else putDown(kind, x)
  }
  syncPositions()
  wake()
}

watch(dozing, paint, { flush: 'post' })
watch(() => props.paused, wake)
onMounted(() => {
  media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  media?.addEventListener('change', syncMotion)
  document.addEventListener('visibilitychange', wake)
  if (stage.value && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(([entry]) => { onscreen = entry.isIntersecting; wake() })
    observer.observe(stage.value)
  }
  paint()
  wake()
})
function syncMotion() {
  if (media?.matches) {
    for (const animation of hops.values()) animation.cancel()
    hops.clear()
  }
}
onBeforeUnmount(() => {
  clearTimeout(idle)
  cancelDrag()
  observer?.disconnect()
  media?.removeEventListener('change', syncMotion)
  document.removeEventListener('visibilitychange', wake)
  for (const animation of hops.values()) animation.cancel()
})
</script>

<style scoped>
.prism-companions { position: relative; width: 116px; height: 66px; flex: 0 0 116px; max-width: 100%; overflow: hidden; isolation: isolate; pointer-events: none; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; padding: 0; margin: -1px; border: 0; }
.companion { position: absolute; bottom: 0; left: 0; display: grid; place-items: end center; width: 44px; height: 44px; padding: 0 0 2px; border: 0; border-radius: 4px; background: transparent; box-shadow: none; cursor: grab; touch-action: none; user-select: none; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
.companion:active { cursor: grabbing; }
.companion:active canvas { filter: brightness(1.12); }
.companion[data-stacked=true] { z-index: 1; }
.companion:focus-visible { outline: 2px solid var(--console-text, currentColor); outline-offset: -2px; }
.companion:disabled { cursor: default; pointer-events: none; }
.companion canvas { display: block; width: 40px; height: 28px; image-rendering: pixelated; pointer-events: none; transform-origin: 50% 100%; }
.prism-companions[data-dozing=true] canvas { transform: scaleY(.84); }
@media (forced-colors: active) { .companion { outline: 1px solid ButtonText; outline-offset: -3px; } }
</style>
