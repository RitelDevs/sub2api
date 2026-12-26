<template>
  <label class="effort" data-testid="reasoning-effort">
    <span class="input-label"><span>{{ label }}</span><output>{{ valueText }}</output></span>
    <span class="effort-track" :style="{ '--at': index / options.length }">
      <span class="effort-fill" aria-hidden="true" />
      <span class="effort-rest" aria-hidden="true"><i /></span>
      <span class="effort-handle" aria-hidden="true" />
      <input class="range-input" type="range" min="0" :max="options.length" step="1" :value="index" :aria-label="label" :aria-valuetext="valueText" @input="choose" />
    </span>
  </label>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useKeyConnectionCopy } from './keyConnectionCopy'

// 第 0 档是“自动”，其余档位来自模型目录。
const props = defineProps<{ modelValue: string; options: readonly string[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [effort: string] }>()
const kc = useKeyConnectionCopy()
const index = computed(() => props.options.indexOf(props.modelValue) + 1)
const valueText = computed(() => props.options[index.value - 1] ?? kc.value.effortAuto)
function choose(event: Event) { emit('update:modelValue', props.options[Number((event.target as HTMLInputElement).value) - 1] ?? '') }
</script>

<style scoped>
.effort { display: block; }
.input-label { display: flex; justify-content: space-between; gap: 12px; }
output { color: var(--ritel-primary); }
/* 左右各留 22px，手柄停在两端时不会出界。 */
.effort-track { --x: calc(22px + var(--at) * (100% - 44px)); position: relative; display: block; height: 52px; }
.effort-fill, .effort-rest { position: absolute; top: 6px; bottom: 6px; transition: width var(--ritel-move-fast), left var(--ritel-move-fast); }
.effort-fill { left: 0; width: calc(var(--x) - 8px); border-radius: 16px 5px 5px 16px; background: var(--ritel-primary); }
.effort-rest { right: 0; left: calc(var(--x) + 8px); border-radius: 5px 16px 16px 5px; background: var(--ritel-surface-4); }
.effort-rest i { position: absolute; top: calc(50% - 4px); right: 4px; width: 8px; height: 8px; border-radius: 50%; background: var(--ritel-dot); }
.effort-handle { position: absolute; top: 0; bottom: 0; left: calc(var(--x) - 3px); width: 6px; border-radius: 3px; background: var(--ritel-primary); transition: left var(--ritel-move-fast); }
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.effort-track:has(input:focus-visible) { border-radius: 18px; outline: 3px solid var(--ritel-focus); outline-offset: 3px; }
</style>
