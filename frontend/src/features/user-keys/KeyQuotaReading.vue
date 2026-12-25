<template>
  <div class="quota-reading">
    <div class="reading-line">
      <span v-if="label" class="reading-label">{{ label }}<slot name="notice" /></span>
      <span class="key-quota-values" :data-tone="tone">
        <span class="key-usage-amount">${{ (used ?? 0).toFixed(digits) }}</span>
        <span>/</span>
        <span class="key-usage-amount">{{ limit > 0 ? '$' + limit.toFixed(2) : copy.unlimited }}</span>
      </span>
    </div>
    <QuotaBar v-if="label && limit > 0" :value="(used ?? 0) / limit * 100" :tone="tone" :label="label" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import { useKeyWorkspaceCopy } from '@/components/keys/keyWorkspaceCopy'
import { usageTone } from './keyDraft'

const props = withDefaults(defineProps<{ used: number; limit: number; label?: string; digits?: number }>(), { digits: 4 })
const copy = useKeyWorkspaceCopy()
const tone = computed(() => usageTone(props.used ?? 0, props.limit))
</script>

<style scoped>
.quota-reading { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 6px; }
.reading-line, .reading-label, .key-quota-values { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; }
.reading-line { justify-content: space-between; gap: 2px 8px; }
.reading-label { color: var(--ritel-muted); }
.key-quota-values { min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.key-usage-amount { overflow-wrap: anywhere; }
.key-quota-values[data-tone='orange'] { color: var(--ritel-orange-deep); }
.key-quota-values[data-tone='danger'] { color: var(--ritel-danger); }
</style>
