<template>
  <div class="quota-gauge">
    <div class="quota-value">
      <span>{{ finite ? copy.quotaLeft : copy.quota }}</span>
      <strong class="ritel-number-display">{{ finite ? formatMoney(left) : unlimited ? copy.unlimited : '—' }}</strong>
    </div>
    <div v-if="caption" class="quota-progress">
      <QuotaBar v-if="limit && used !== null" :value="used / limit * 100" :tone="usageTone(used, limit)" :label="t('keys.quotaUsed')" />
      <small>{{ caption }}</small>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@/utils/consoleDisplay'
import { usageTone } from '@/features/user-keys/keyDraft'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import { keyWorkbenchText } from './keyWorkbenchTypes'

const props = defineProps<{ used?: number | null; limit?: number | null }>()
const { t, locale } = useI18n()
const copy = computed(() => keyWorkbenchText(locale.value))
const known = (value?: number | null) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const used = computed(() => known(props.used))
const limit = computed(() => known(props.limit))
const unlimited = computed(() => limit.value === 0)
const finite = computed(() => !unlimited.value && limit.value !== null && used.value !== null)
const left = computed(() => Math.max(0, (limit.value ?? 0) - (used.value ?? 0)))
const caption = computed(() => [
  used.value === null ? '' : copy.value.quotaUsed(formatMoney(used.value)),
  limit.value ? copy.value.quotaLimit(formatMoney(limit.value)) : '',
].filter(Boolean).join(locale.value.startsWith('zh') ? '，' : ', '))
</script>

<style scoped>
.quota-gauge { display: contents; }
.quota-value, .quota-progress { display: grid; align-content: start; gap: 4px; color: var(--ritel-muted); font-size: .875rem; }
.quota-value strong { color: var(--ritel-fg); font-size: clamp(1.375rem, 2.1vw, 2rem); }
.quota-progress { grid-column: 1 / -1; gap: 8px; }
.quota-progress small { font-size: .875rem; font-variant-numeric: tabular-nums; }
</style>
