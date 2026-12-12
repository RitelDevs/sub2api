<template>
  <div ref="horizon" class="prism-horizon" aria-hidden="true" @pointermove="disturb" @pointerdown="disturb">
    <div class="prism-light-band" /><canvas ref="matrix" />
    <div class="prism-crystal">
      <div class="crystal-shade" /><i class="crystal-far" /><i class="crystal-front" /><i class="crystal-side" /><i class="crystal-edge" /><i class="crystal-ray" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePrismPreferences } from './preferences'

const { scene, palette } = usePrismPreferences()
const horizon = ref<HTMLElement>()
const matrix = ref<HTMLCanvasElement>()
let size: ResizeObserver | undefined
let observer: IntersectionObserver | undefined
let reduced: MediaQueryList | undefined
let width = 0, height = 0, ratio = 1
let visible = true, frame = 0, lastPaint = 0, impulse = -Infinity
let cursorX = 0, cursorY = 0, ink = '', beam = ''
const glyphs = '·.−:+*×≡'

function draw(now: number) {
  const context = matrix.value?.getContext('2d')
  if (!context || !width || !height) return
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  const age = Math.max(0, (now - impulse) / 1000)
  const ripple = Math.max(0, 1 - age / .86)
  context.font = '8px monospace'
  for (let y = 6; y < height; y += 10) {
    for (let x = 3; x < width; x += 9) {
      const u = x / width, v = y / height
      const ridge = .58 + .14 * Math.sin(u * 6.2 - .75) + .09 * Math.cos(u * 11.4 + .2)
      const falloff = Math.exp(-Math.pow((v - ridge) * 5.7, 2))
      const distance = Math.hypot(x - cursorX, y - cursorY)
      const pulse = ripple ? Math.exp(-Math.pow((distance - age * 240) / 28, 2)) * ripple : 0
      const grain = .5 + .5 * Math.sin(x * .15 + Math.sin(y * .092 + u * 4.1))
      const strength = Math.min(1, (falloff * (.22 + grain * .71) + pulse * .86) * Math.min(1, u * 5))
      if (strength < .09) continue
      context.fillStyle = pulse > .16 || u > .72 ? beam : ink
      context.globalAlpha = Math.min(.9, strength * .75)
      context.fillText(glyphs[Math.min(glyphs.length - 1, Math.floor(strength * glyphs.length))], x, y)
    }
  }
  context.globalAlpha = 1
}
function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; impulse = -Infinity }
function tick(now: number) {
  frame = 0
  if (!visible || document.hidden || reduced?.matches || scene.value !== 'full') return
  if (now - lastPaint >= 32 || now - impulse >= 860) { draw(now); lastPaint = now }
  if (now - impulse < 860) frame = requestAnimationFrame(tick)
}
function refresh() {
  stop()
  if (!horizon.value || !matrix.value || !visible || document.hidden) return
  width = horizon.value.clientWidth
  height = horizon.value.clientHeight
  ratio = Math.min(2, window.devicePixelRatio || 1)
  matrix.value.width = Math.round(width * ratio)
  matrix.value.height = Math.round(height * ratio)
  const style = getComputedStyle(horizon.value)
  ink = style.getPropertyValue('--prism-beam').trim()
  beam = style.getPropertyValue('--prism-reflection').trim()
  draw(performance.now())
}
function disturb(event: PointerEvent) {
  if (!visible || document.hidden || reduced?.matches || scene.value !== 'full') return
  // All visual children are pointer-transparent, so offsets are local to the field.
  cursorX = event.offsetX; cursorY = event.offsetY; impulse = performance.now()
  if (!frame) frame = requestAnimationFrame(tick)
}
watch([palette, scene], refresh, { flush: 'post' })
onMounted(() => {
  reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  reduced?.addEventListener('change', refresh)
  document.addEventListener('visibilitychange', refresh)
  if (typeof ResizeObserver !== 'undefined' && horizon.value) {
    size = new ResizeObserver(refresh); size.observe(horizon.value)
  }
  if (typeof IntersectionObserver !== 'undefined' && horizon.value) {
    observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; refresh() }); observer.observe(horizon.value)
  }
  refresh()
})
onBeforeUnmount(() => { stop(); size?.disconnect(); observer?.disconnect(); reduced?.removeEventListener('change', refresh); document.removeEventListener('visibilitychange', refresh) })
</script>

<style scoped>
.prism-horizon { overflow:hidden; position:absolute; inset:0 0 0 22%; isolation:isolate; pointer-events:auto; }
.prism-horizon > * { position:absolute; pointer-events:none; }
.prism-horizon canvas { width:100%; height:100%; inset:0; mask-image:linear-gradient(90deg,transparent,#000 18%,#000 91%,transparent); }
.prism-light-band { inset:0; background:radial-gradient(ellipse 33% 26% at 62% 62%,color-mix(in srgb,var(--prism-beam) 19%,transparent),transparent),radial-gradient(ellipse 32% 21% at 81% 69%,color-mix(in srgb,var(--prism-reflection) 21%,transparent),transparent); }
.prism-crystal { width:clamp(160px,21vw,270px); aspect-ratio:1.65; inset:4% auto auto 48%; transform:rotate(-5deg); }
.prism-crystal > * { display:block; position:absolute; inset:0; }
.crystal-shade { inset:auto 8% 3% 11%; height:10%; background:var(--prism-beam); opacity:.4; border-radius:50%; filter:blur(9px); }
.crystal-far { clip-path:polygon(4% 82%,54% 7%,95% 67%,52% 95%); background:linear-gradient(124deg,#f8f7edba 7%,var(--prism-beam) 38%,#dedddd 43%,var(--prism-reflection) 62%,#fff9 77%,#9d9da9 95%); }
.crystal-front { clip-path:polygon(4% 82%,45.5% 17%,52% 95%); background:linear-gradient(137deg,#fff 9%,#c9c4b3bb 29%,#eeeee9ef 42%,#99a1a6bd 49%,#faf7e7 55%,var(--prism-beam) 66%,#fff9 83%); }
.crystal-side { clip-path:polygon(45.5% 17%,54% 7%,95% 67%,52% 95%); background:conic-gradient(from 202deg at 61% 64%,#f5eedbbb,#a9b2c5 24deg,#fbf8eca8 48deg,#777681 67deg,#d9d9ddbb 84deg,#bcbfc38c 115deg,#f3eee0 147deg,var(--prism-reflection) 184deg,#c0cbd3 231deg,#f6ecdc 275deg,#a59bae 303deg,#f5eedbbb); }
.crystal-edge { clip-path:polygon(4% 82%,45.5% 16.8%,54% 7%,95% 67%,54% 8.3%,46.1% 18%,52% 95%,45.3% 18.5%,5% 82.3%,52% 94.5%,94.5% 67%,52% 95.5%); background:linear-gradient(105deg,#fffae8,#8b8993 27%,#fff 52%,#b9c3de 77%,#fff); }
.crystal-ray { top:68%; left:7%; right:-49%; height:12%; transform:rotate(-5deg); background:var(--prism-spectrum); opacity:.28; clip-path:polygon(0 76%,44% 0,100% 2%,100% 100%,44% 12%); }
@media (max-width:900px) { .prism-crystal { left:42%; top:9%; } }
@media (max-width:670px) { .prism-horizon { inset:0 -4px 0 22%; } .prism-crystal { width:116px; left:42%; top:8%; } }
@media (prefers-reduced-transparency:reduce),(forced-colors:active) { .prism-horizon { display:none; } }
</style>
