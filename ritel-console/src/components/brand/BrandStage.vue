<template>
  <div class="stage" aria-hidden="true" @pointermove="follow" @pointerleave="offset = [0, 0]">
    <span class="stage-sun-back" />
    <i class="stage-bar" /><i class="stage-bar" /><i class="stage-bar" />
    <span class="stage-dot" :style="{ transform: `translate(${offset[0]}px, ${offset[1]}px)` }" @click="next">
      <span :style="{ clipPath: `var(--ritel-shape-${shape})` }" /><span :style="{ clipPath: `var(--ritel-shape-${shape})` }" />
    </span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

// 标志里的「r」和橙点放大成一幅画。圆点会跟着指针，隔几秒换一个形状。
const shapes = ['circle', 'cookie9', 'clover8', 'burst', 'cookie4', 'sunny'] as const
const index = ref(0)
const shape = ref<typeof shapes[number]>('circle')
const offset = ref([0, 0])
function next() { index.value = (index.value + 1) % shapes.length; shape.value = shapes[index.value]! }
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function follow(event: PointerEvent) {
  if (event.pointerType === 'touch' || calm()) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  offset.value = [((event.clientX - box.left) / box.width - .5) * 40, ((event.clientY - box.top) / box.height - .5) * 40]
}
let timer: ReturnType<typeof setInterval> | undefined
let motion: MediaQueryList | undefined
function syncMotion() {
  clearInterval(timer)
  offset.value = [0, 0]
  if (!motion?.matches) timer = setInterval(() => { if (!document.hidden) next() }, 3200)
}
onMounted(() => {
  motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  motion?.addEventListener?.('change', syncMotion)
  syncMotion()
})
onBeforeUnmount(() => {
  clearInterval(timer)
  motion?.removeEventListener?.('change', syncMotion)
})
</script>

<style scoped>
.stage { position: relative; width: 100%; aspect-ratio: 1 / 1.08; }
.stage-sun-back { position: absolute; top: 7%; left: 2%; width: 100%; aspect-ratio: 1; background: var(--stage-mid, var(--ritel-blue-mid)); clip-path: var(--ritel-shape-cookie12); opacity: .42; animation: ritel-turn 90s linear infinite; }
.stage-bar { position: absolute; bottom: 0; left: 1%; width: 21%; height: 34%; border-radius: 60px 60px 0 0; background: var(--stage-mid, var(--ritel-blue-mid)); }
.stage-bar:nth-of-type(2) { left: 25.5%; width: 37%; height: 62%; border-radius: 64px 64px 0 0; background: var(--ritel-primary); }
.stage-bar:nth-of-type(3) { left: 66%; width: 25%; height: 23%; background: var(--ritel-primary-mid); }
.stage-dot { position: absolute; top: 9%; left: 50%; width: 52%; aspect-ratio: 1; cursor: default; transition: transform .8s var(--ritel-spring-slow, ease-out); }
.stage-dot span { position: absolute; inset: 0; background: var(--stage-bg, var(--ritel-blue-container)); transition: clip-path .7s; }
.stage-dot span + span { inset: 11%; background: var(--ritel-dot); }
@media (prefers-reduced-motion: reduce) { .stage-sun-back { animation: none; } .stage-dot, .stage-dot span { transition: none; } }
</style>
