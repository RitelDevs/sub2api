<template>
  <div class="wavy-progress" role="progressbar" :aria-label="label" :aria-valuenow="Math.round(percent)" aria-valuemin="0" aria-valuemax="100">
    <span v-if="percent > 0" class="wave" :style="{ width: `${percent}%` }">
      <svg aria-hidden="true" width="2400" height="18" viewBox="0 0 2400 18"><path :d="wave" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" /></svg>
    </span>
    <span v-if="percent < 100" class="rest" />
  </div>
</template>

<script lang="ts">
const wave = `M-112 9${' q14 -9 28 0 t28 0'.repeat(48)}`
</script>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ value: number; label: string }>()
const percent = computed(() => Number.isFinite(props.value) ? Math.min(100, Math.max(0, props.value)) : 0)
</script>

<style scoped>
.wavy-progress { display: flex; height: 18px; align-items: center; gap: 6px; color: var(--ritel-primary); }
.wave { overflow: hidden; min-width: 18px; height: 18px; border-radius: 9px; transition: width var(--ritel-move-slow); }
.wave svg { display: block; max-width: none; animation: ritel-wave 3.2s linear infinite; }
.rest { position: relative; flex: 1; min-width: 8px; height: 7px; border-radius: 4px; background: var(--ritel-primary-mid); }
.rest::after { content: ''; position: absolute; right: 0; top: 0; width: 7px; height: 7px; border-radius: 50%; background: var(--ritel-dot); }
</style>
