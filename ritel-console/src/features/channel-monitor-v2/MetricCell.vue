<template>
  <div class="open-metric" :title="title || undefined">
    <span class="stat-label text-ink-muted">{{ label }}</span>
    <strong class="stat-value ritel-number-display mt-1 block text-[1.75rem] leading-tight !text-clip !whitespace-normal" :class="stateClass">{{ value }}</strong>
    <p v-if="detailParts.length" class="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-muted">
      <span v-for="(part, index) in detailParts" :key="`${index}:${part}`" class="whitespace-nowrap tabular-nums">{{ part }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { HealthState } from '@/api/channelMonitorV2'

const props = defineProps<{
  label: string
  value: string
  detail: string
  state?: HealthState
  /** Exact numeric tooltip (e.g. uncompacted RPM/TPM). */
  title?: string
}>()

/** Split "AVG 475ms · P90 800ms" into chips so nothing is ellipsized. */
const detailParts = computed(() => {
  const raw = (props.detail || '').trim()
  if (!raw || raw === '-') return []
  return raw
    .split(/\s*[·|]\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
})

const missingValue = computed(() => {
  const value = (props.value || '').trim()
  return value === '' || value === '-' || value === '—'
})

const resolvedState = computed(() => (missingValue.value ? undefined : props.state))

const stateClass = computed(() => {
  if (!resolvedState.value) return missingValue.value ? 'text-ink-muted' : 'text-ink'
  if (resolvedState.value === 'healthy') return 'text-[var(--ritel-leaf-deep)]'
  if (resolvedState.value === 'warning') return 'text-[var(--ritel-gold-deep)]'
  if (resolvedState.value === 'critical') return 'text-[var(--ritel-danger)]'
  return 'text-ink-muted'
})
</script>
