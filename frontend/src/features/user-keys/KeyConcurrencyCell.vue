<template>
  <div class="keys-concurrency" data-testid="key-concurrency">
    <span :data-load="load(current, limit)" :title="t('keys.concurrencyCount')">
      <span class="sr-only">{{ t('keys.concurrencyCount') }}{{ ' ' }}</span>{{ current ?? '—' }}<template v-if="limit > 0"> / {{ limit }}</template>
    </span>
    <span v-if="capacity > 0 || (waiting ?? 0) > 0" class="keys-waiting" :title="t('keys.waitingCount')" :data-load="queueLoad">
      <Icon name="clock" size="xs" />
      <span class="sr-only">{{ t('keys.waitingCount') }}{{ ' ' }}</span>{{ waiting ?? '—' }}<template v-if="capacity > 0"> / {{ capacity }}</template>
      <span v-if="queueLoad === 'full'"> · {{ t('keys.queueFull') }}</span>
    </span>
    <span v-if="limit > 0 && maxWaiting === 0" class="sr-only">{{ t('keys.queueOff') }}</span>
    <small v-if="status === 'stale' && counts">{{ t('keys.concurrencyStale') }}</small>
    <small v-else-if="current == null || waiting == null">{{ t(status === 'loading' ? 'keys.concurrencyLoading' : 'keys.concurrencyUnavailable') }}</small>
    <small v-if="limit > 0 && maxWaiting == null">{{ t(status === 'loading' ? 'keys.queuePolicyLoading' : 'keys.queuePolicyUnavailable') }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { ApiKeyConcurrencySnapshot } from '@/types'
import type { PolicyStatus } from './useKeyConcurrency'

const props = withDefaults(defineProps<{
  counts?: ApiKeyConcurrencySnapshot['items'][number]
  limit?: number
  maxWaiting?: number
  status: PolicyStatus
}>(), { limit: 0 })
const { t } = useI18n()
const current = computed(() => props.counts?.current_concurrency)
const waiting = computed(() => props.counts?.current_waiting)
const capacity = computed(() => props.limit > 0 ? props.maxWaiting ?? 0 : 0)
const queueLoad = computed(() => load(waiting.value, current.value == null ? 0 : capacity.value))
function load(count: number | undefined, limit: number) {
  if (count == null || count <= 0) return 'idle'
  return props.status === 'ready' && limit > 0 && count >= limit ? 'full' : 'busy'
}
</script>

<style scoped>
.keys-concurrency { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; font-variant-numeric: tabular-nums; }
.keys-concurrency small { color: var(--ritel-muted); font-size: .8125rem; }
.keys-waiting { display: inline-flex; align-items: center; gap: 4px; }
[data-load='idle'] { color: var(--ritel-muted); }
[data-load='busy'] { color: var(--ritel-leaf-deep); font-weight: 600; }
[data-load='full'] { color: var(--ritel-danger); font-weight: 600; }
</style>
