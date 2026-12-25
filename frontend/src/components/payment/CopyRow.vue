<template>
  <div class="copy-row">
    <div class="min-w-0 flex-1">
      <p class="text-sm text-ink-muted">{{ label }}</p>
      <p class="copy-value" :data-testid="valueTestid">{{ value }}</p>
    </div>
    <button type="button" class="btn btn-tonal" :data-testid="buttonTestid" :aria-label="ariaLabel" @click="$emit('copy', value)">{{ copyLabel }}</button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ label: string; value: string; copyLabel: string; ariaLabel?: string; valueTestid?: string; buttonTestid?: string }>()
defineEmits<{ copy: [value: string] }>()
</script>

<style scoped>
.copy-row { display: flex; align-items: center; gap: 16px; padding: 14px 14px 14px 22px; border-radius: 26px; background: var(--ritel-surface-2); }
.copy-value { font-size: 1.125rem; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.copy-row .btn { flex: none; }
@media (max-width: 420px) { .copy-row { align-items: stretch; flex-direction: column; gap: 10px; padding: 16px; } .copy-value { font-size: 1rem; user-select: all; } }
</style>
