<template>
  <div class="request-check" :aria-busy="loading">
    <Icon name="monitorPulse" class="shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]" aria-live="polite">
      <p v-if="error" role="alert" class="input-error-text">{{ kc.requestError }}</p>
      <p v-else-if="loading" role="status">{{ t('common.loading') }}</p>
      <div v-else-if="data?.latest" data-testid="setup-latest-request">
        <p class="text-sm text-ink-muted">{{ kc.latestRequest }} · {{ data.latest.time }}</p>
        <strong>{{ data.latest.model }}</strong>
      </div>
      <p v-else>{{ data ? kc.noRequest : kc.tryRequest }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-1">
      <RouterLink v-if="data" :to="records" class="btn btn-ghost btn-sm" data-testid="setup-records">{{ kc.requests }}</RouterLink>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="loading" data-testid="setup-check-request" @click="load(true)">
        {{ error ? kc.modelsRetry : kc.checkRequest }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { usageAPI } from '@/api/usage'
import Icon from '@/components/icons/Icon.vue'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { getRolling24HourRange } from '@/utils/dateRange'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useKeyConnectionCopy } from './keyConnectionCopy'

const props = defineProps<{ keyId: number }>()
const kc = useKeyConnectionCopy()
const { t } = useI18n()
// Native apps do not acknowledge an import. Show observed traffic without making a billable call.
const { data, loading, error, load, reset } = useDashboardRequest(async signal => {
  const { start, end } = getRolling24HourRange()
  const { items } = await usageAPI.query({
    api_key_id: props.keyId, page: 1, page_size: 1, sort_by: 'created_at', sort_order: 'desc',
    start_date: start, end_date: end,
  }, { signal })
  const row = items[0]
  if (!row) return { latest: null }
  const time = formatTimestamp(row.created_at)
  if (row.api_key_id !== props.keyId || !time) throw new Error('Unexpected usage record')
  return { latest: { id: row.id, model: row.model, time } }
})
watch(() => props.keyId, reset)
const records = computed(() => ({
  path: '/usage', query: { view: 'records', api_key_id: props.keyId, usage_id: data.value?.latest?.id },
}))
</script>

<style scoped>
.request-check { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding: 12px 16px; border-radius: var(--ritel-radius-menu); background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.request-check .btn { min-height: 44px; }
</style>
