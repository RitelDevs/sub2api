<template>
  <div ref="check" class="request-check" :aria-busy="loading">
    <Icon v-if="!data?.latest" name="monitorPulse" class="shrink-0" aria-hidden="true" />
    <div class="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]" aria-live="polite">
      <p v-if="error" role="alert" class="input-error-text">{{ kc.requestError }}</p>
      <p v-else-if="loading" role="status">{{ t('common.loading') }}</p>
      <div v-else-if="data?.latest" class="grid gap-1" data-testid="setup-latest-request">
        <p class="text-sm text-ink-muted">{{ kc.latestRequest }} · <time>{{ data.latest.time }}</time></p>
        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong>{{ data.latest.model || '—' }}</strong>
          <span v-if="data.latest.group">{{ data.latest.group }}</span>
          <span v-if="model && data.latest.model && model !== data.latest.model" class="badge badge-gray">{{ kc.otherModel }}</span>
          <span v-if="primaryGroup && data.latest.groupId && primaryGroup !== data.latest.groupId" class="badge badge-gray">{{ kc.otherGroup }}</span>
        </div>
        <UsageRequestId class="justify-self-start min-w-0 max-w-full" :request-id="data.latest.requestId" :record-id="data.latest.id" />
        <p class="text-sm">{{ data.latest.requestId ? kc.compareId : kc.noId }}</p>
      </div>
      <p v-else>{{ data ? kc.noRequest : kc.tryRequest }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-1">
      <RouterLink v-if="data" :to="records(data.latest?.id)" class="btn btn-ghost btn-sm" data-testid="setup-records">
        {{ data.latest ? kc.requestDetails : kc.requests }}
      </RouterLink>
      <RouterLink v-if="data?.latest?.more" :to="records()" class="btn btn-ghost btn-sm" data-testid="setup-all-records">{{ kc.allRequests }}</RouterLink>
      <button type="button" class="btn btn-secondary btn-sm" :aria-disabled="loading" data-testid="setup-check-request" @click="!loading && load(true)">
        {{ error ? kc.modelsRetry : kc.checkRequest }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { usageAPI } from '@/api/usage'
import Icon from '@/components/icons/Icon.vue'
import UsageRequestId from '@/features/user-usage/UsageRequestId.vue'
import { containsApiKey } from '@/utils/maskApiKey'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { getRolling24HourRange } from '@/utils/dateRange'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useKeyConnectionCopy } from './keyConnectionCopy'

const props = defineProps<{ keyId: number; model?: string; primaryGroup?: number | null }>()
const kc = useKeyConnectionCopy()
const { t } = useI18n()
// Native apps do not acknowledge an import. Show observed traffic without making a billable call.
const { data, loading, error, load, reset } = useDashboardRequest(async signal => {
  const { start, end } = getRolling24HourRange()
  const { items, total } = await usageAPI.query({
    api_key_id: props.keyId, page: 1, page_size: 1, sort_by: 'created_at', sort_order: 'desc',
    start_date: start, end_date: end,
  }, { signal })
  const row = items[0]
  if (!row) return { latest: null }
  const time = formatTimestamp(row.created_at)
  if (row.api_key_id !== props.keyId || !Number.isSafeInteger(row.id) || row.id < 1 || !time) {
    throw new Error('Unexpected usage record')
  }
  const label = (value?: string) => typeof value === 'string' && !containsApiKey(value, row.api_key?.key) ? value.trim() : ''
  const group = row.group?.id === row.group_id ? label(row.group?.name) : ''
  return { latest: {
    id: row.id, model: label(row.model), time, requestId: label(row.request_id), more: total > 1,
    groupId: row.group_id, group: group || (row.group_id ? `#${row.group_id}` : ''),
  } }
})
const check = ref<HTMLElement>()
// A new result expands below the button's old position. Keep focus on the user's control.
watch(data, result => {
  const box = check.value
  if (!result?.latest || !box) return
  const body = box.closest('.modal-body')
  const height = Math.min(body?.clientHeight ?? window.innerHeight, window.visualViewport?.height ?? window.innerHeight)
  box.scrollIntoView?.({ block: box.offsetHeight + 24 > height ? 'start' : 'nearest' })
}, { flush: 'post' })
watch(() => props.keyId, reset)
function records(id?: number) {
  return { path: '/usage', query: { view: 'records', api_key_id: props.keyId, usage_id: id } }
}
</script>

<style scoped>
.request-check { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding: 12px 16px; border-radius: var(--ritel-radius-menu); background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); scroll-margin-block: 12px; }
.request-check .btn { min-height: 44px; }
.request-check :deep(.usage-reference button) { align-self: flex-start; position: sticky; top: 8px; }
@media (max-width: 960px) {
  .connect-setup .request-check { scroll-margin-bottom: calc(104px + env(safe-area-inset-bottom)); }
}
</style>
