<template>
  <div class="day-bars" :style="{ '--bars': points.length, '--height': `${height}px` }">
    <div class="day-track" role="group" :aria-label="label" @mouseleave="hovered = null">
      <button
        v-for="(point, index) in points"
        :key="point.key"
        type="button"
        class="day-bar"
        :data-active="index === shown || undefined"
        :aria-pressed="index === selected"
        :aria-label="`${point.label} ${format(point.value)}`"
        @click="emit('update:modelValue', index)"
        @mouseenter="hovered = index"
        @focus="hovered = index"
        @blur="hovered = null"
      >
        <span class="day-fill" :style="{ height: `${share(point.value) * 100}%` }"><slot name="fill" :point="point" /></span>
        <span class="day-marker" :style="{ bottom: `${share(point.value) * 100}%` }" aria-hidden="true"><i /><b /></span>
      </button>
    </div>
    <div class="day-ticks" aria-hidden="true">
      <span v-for="(point, index) in points" :key="point.key" :data-active="index === shown || undefined">{{ showTick(index) ? point.tick : '' }}</span>
    </div>
  </div>
</template>

<script setup lang="ts" generic="P extends { key: string; label: string; tick: string; value: number }">
import { computed, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ points: P[]; modelValue: number; label: string; format: (value: number) => string; height?: number }>(), { height: 268 })
const emit = defineEmits<{ 'update:modelValue': [index: number]; hover: [index: number] }>()
defineSlots<{ fill?: (props: { point: P }) => unknown }>()
const hovered = ref<number | null>(null)
const selected = computed(() => Math.min(Math.max(props.modelValue, 0), props.points.length - 1))
watch(() => props.points.length, () => { hovered.value = null })
const shown = computed(() => hovered.value ?? selected.value)
defineExpose({ shown })
const top = computed(() => Math.max(...props.points.map(point => Number.isFinite(point.value) ? point.value : 0), 0))
// 标记占去顶上一截，所以最高的柱子留到 88%。
const share = (value: number) => top.value > 0 && value > 0 ? Math.max(.04, value / top.value * .88) : 0
const step = computed(() => Math.ceil(props.points.length / 10))
const showTick = (index: number) => index === shown.value || (index % step.value === 0 && Math.abs(index - shown.value) >= Math.min(step.value, 2)) || step.value === 1
</script>

<style scoped>
.day-track { display: flex; height: var(--height); gap: clamp(3px, calc(60px / var(--bars)), 12px); margin-top: 22px; }
.day-bar { position: relative; flex: 1 1 0; min-width: 0; border-radius: clamp(6px, calc(230px / var(--bars)), 30px); background: var(--ritel-surface-2); transition: flex-grow var(--ritel-move-def); }
.day-bar[data-active] { flex-grow: 1.9; }
.day-fill { position: absolute; inset: auto 0 0; display: flex; flex-direction: column; overflow: hidden; border-radius: inherit; border-bottom-left-radius: clamp(4px, calc(90px / var(--bars)), 12px); border-bottom-right-radius: clamp(4px, calc(90px / var(--bars)), 12px); background: var(--ritel-primary-mid); transition: height var(--ritel-move-slow), background-color var(--ritel-duration-fx); }
.day-bar[data-active] .day-fill { background: var(--ritel-primary); }
.day-marker { position: absolute; right: -14px; width: clamp(28px, calc(480px / var(--bars)), 64px); aspect-ratio: 1; margin-bottom: calc(clamp(28px, 480px / var(--bars), 64px) * -.5); transform: scale(0) rotate(-60deg); transition: transform var(--ritel-move-slow); pointer-events: none; z-index: 1; }
.day-bar[data-active] .day-marker { transform: scale(1) rotate(20deg); }
.day-marker :is(i, b) { position: absolute; inset: 0; background: var(--ritel-surface-1); clip-path: var(--ritel-shape-cookie4); }
.day-marker b { inset: 13%; background: var(--ritel-dot); }
.day-ticks { display: flex; gap: clamp(3px, calc(60px / var(--bars)), 12px); height: 24px; margin-top: 10px; color: var(--ritel-muted); font-size: .875rem; }
.day-ticks span { display: flex; flex: 1 1 0; min-width: 0; justify-content: center; white-space: nowrap; transition: flex-grow var(--ritel-move-def); }
.day-ticks span[data-active] { flex-grow: 1.9; color: var(--ritel-fg); font-weight: 650; }
</style>
