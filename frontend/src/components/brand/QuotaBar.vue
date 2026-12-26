<template>
  <span class="quota-bar" :data-tone="tone" role="progressbar" :aria-label="label" :aria-valuenow="Math.round(percent)" aria-valuemin="0" aria-valuemax="100">
    <i v-if="percent > 0" :style="{ width: `${percent}%` }" /><b v-if="percent < 100" />
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(defineProps<{ value: number; label: string; tone?: 'primary' | 'orange' | 'blue' | 'danger' }>(), { tone: 'primary' })
const percent = computed(() => Number.isFinite(props.value) ? Math.min(100, Math.max(0, props.value)) : 0)
</script>

<style scoped>
.quota-bar { --fill: var(--ritel-primary); display: flex; width: 100%; height: 12px; align-items: center; gap: 4px; }
.quota-bar[data-tone='orange'] { --fill: var(--ritel-orange-deep); }
.quota-bar[data-tone='blue'] { --fill: var(--ritel-blue); }
.quota-bar[data-tone='danger'] { --fill: var(--ritel-danger); }
i { display: block; min-width: 12px; height: 100%; border-radius: 6px; background: var(--fill); transition: width var(--ritel-move-slow); }
b { position: relative; flex: 1; min-width: 12px; height: 100%; border-radius: 6px; background: var(--ritel-surface-4); }
b::after { content: ''; position: absolute; top: 3px; right: 3px; width: 6px; height: 6px; border-radius: 50%; background: var(--ritel-dot); }
</style>
