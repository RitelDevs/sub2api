<template>
  <section ref="recent" class="recent" aria-labelledby="recent-title" :aria-busy="loading">
    <header>
      <AppHeading as="h2" variant="section" id="recent-title" tabindex="-1">{{ firstFailure ? copy.firstFailure : copy.recent }}</AppHeading>
      <LoadingSpinner v-if="loading && rows.length" size="sm" class="recent-progress" />
      <div v-if="canFilter || hasRecords" class="recent-actions">
        <button v-if="canFilter" type="button" class="chip" :aria-pressed="failuresOnly" @click="failuresOnly = !failuresOnly">
          <Icon :name="failuresOnly ? 'check' : 'filter'" size="sm" aria-hidden="true" />{{ text.failuresOnly }}
        </button>
        <router-link v-if="hasRecords" to="/usage?view=records" class="btn btn-ghost btn-sm" :aria-label="copy.allRequests">{{ text.all }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
      </div>
    </header>
    <div v-if="error" class="mb-3 flex flex-wrap items-center gap-3 px-5" role="alert">
      <span>{{ rows.length ? copy.partialRequests : copy.loadFailed }}</span><button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry')">{{ copy.retry }}</button>
    </div>
    <div v-if="loading && !rows.length" class="segmented" role="status" :aria-label="copy.loading"><div v-for="n in 5" :key="n" class="segmented-row"><span class="skeleton h-10 w-full" /></div></div>
    <EmptyState v-else-if="!rows.length && !error" :title="copy.noRequests" />
    <ul v-else-if="rows.length" class="segmented">
      <li v-for="{ row, keyName, model, responseModel, errorLink } in rows" :key="row.key" :data-request="row.key" :class="{ 'is-interactive': row.kind === 'usage' || errorLink }">
        <component :is="row.kind === 'usage' ? 'button' : errorLink ? 'router-link' : 'div'" :to="errorLink"
          class="segmented-row recent-row" :type="row.kind === 'usage' ? 'button' : undefined"
          :aria-haspopup="row.kind === 'usage' ? 'dialog' : undefined" :title="row.kind === 'usage' ? requestDetails.receipt : errorLink ? copy.viewErrors : undefined"
          :onClick="row.kind === 'usage' ? () => receipt?.show(row.record) : undefined">
          <BrandShape v-bind="markFor(model || String(row.record.id))" :size="40" aria-hidden="true"><ModelIcon :model="model || ''" size="18px" /></BrandShape>
          <span class="recent-name">
            <strong>{{ model || `#${row.record.id}` }}</strong>
            <small class="recent-meta">
              <span v-if="keyName || (row.kind === 'error' && row.record.key_deleted)" class="recent-key">
                <Icon name="key" size="xs" aria-hidden="true" /><span class="sr-only">{{ copy.availableKey }}</span>
                <span>{{ keyName }}<template v-if="row.kind === 'error' && row.record.key_deleted"> ({{ t('usage.errors.keyDeleted') }})</template></span>
              </span>
              <time :datetime="row.record.created_at" :title="formatTimestamp(row.record.created_at)">{{ when(row.record.created_at) }}</time>
            </small>
            <StatusBadge v-if="row.kind === 'usage' && row.record.image_failure_reason" class="recent-image-failure" status="error" :label="imageFailureLabel(row.record, t)" />
            <small v-if="responseModel">{{ t('usage.upstreamResponseModel') }} {{ responseModel }}</small>
          </span>
          <span v-if="row.kind === 'usage'" class="recent-result">
            <strong class="recent-cost" data-metric="cost">{{ usageCharge(row.record.actual_cost) }}</strong>
            <small>{{ copy.actual }} · <span data-metric="duration">{{ overviewDuration(row.record.duration_ms) }}</span></small>
          </span>
          <span v-else class="recent-result">
            <StatusBadge status="error" :label="failureLabel(row.record)" />
            <small>{{ row.record.status_code === 200 ? 'HTTP 200' : failurePresentation(row.record, t).title }}</small>
          </span>
          <Icon v-if="row.kind === 'usage' || errorLink" name="chevronRight" size="sm" class="recent-arrow" aria-hidden="true" />
        </component>
      </li>
    </ul>
    <UsageReceiptDialog ref="receipt" :details-link="receiptDetails" />
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { failurePresentation } from '@/features/user-usage/failurePresentation'
import UsageReceiptDialog from '@/components/user/UsageReceiptDialog.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { imageFailureLabel } from '@/utils/imageUsage'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import type { UsageLog, UserErrorRequest } from '@/types'
import { useOverviewCopy } from './overviewCopy'
import { overviewWords } from './overview'
import { overviewDuration, recentOverviewRequests, requestKeyName, requestLink, requestModel, usageCharge } from './overviewRequests'
const props = defineProps<{ today?: string; data: UsageLog[]; errors?: UserErrorRequest[]; firstFailure?: boolean; loading: boolean; error?: boolean}>()
defineEmits<{ retry: [] }>()
const copy = useOverviewCopy()
const { t, locale } = useI18n()
const text = computed(() => overviewWords(locale.value))
const appStore = useAppStore()
const hasRecords = useConsoleDestination('/usage?view=records', true)
const recent = ref<HTMLElement>()
const failuresOnly = ref(false)
const latest = computed(() => recentOverviewRequests(props.data, props.errors))
// Filter each source before the five-row cap. A charge alone says nothing about delivery.
const failures = computed(() => recentOverviewRequests(props.data.filter(row => row.image_failure_reason), props.errors))
const canFilter = computed(() => !props.firstFailure && failures.value.length > 0 &&
  latest.value.some(row => row.kind === 'usage' && !row.record.image_failure_reason))
watch(canFilter, available => { if (!available) failuresOnly.value = false })
const visibleResponseModel = (log: UsageLog) => requestModel(log, userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, log))
const rows = computed(() => (failuresOnly.value ? failures.value : latest.value).map(row => ({
  row, keyName: requestKeyName(row), model: requestModel(row.record),
  responseModel: row.kind === 'usage' ? visibleResponseModel(row.record) : undefined,
  errorLink: row.kind === 'error' && hasRecords.value ? requestLink(row) : undefined,
})))
watch([rows, canFilter, hasRecords], async () => {
  const focused = recent.value?.querySelector('[data-request] :focus, header :focus')
  if (!focused) return
  await nextTick()
  if (!focused.isConnected && document.activeElement === document.body) {
    const target = recent.value?.querySelector('header a') ?? recent.value?.querySelector('header button, #recent-title')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }
})
const requestCopy = computed(() => consoleUiMessages(locale?.value ?? 'en').requestStatus)
function failureLabel(record: UserErrorRequest) {
  if (record.status_code === 200) return requestCopy.value.streamFailed
  if (!record.status_code) return requestCopy.value.failed
  return props.firstFailure ? `HTTP ${record.status_code}` : `${requestCopy.value.failed} · ${record.status_code}`
}
const requestDetails = computed(() => consoleUiMessages(locale?.value ?? 'en').requestDetails)
function when(value: string) {
  const timestamp = formatTimestamp(value)
  if (!props.today) return timestamp
  if (timestamp.slice(0, 10) === props.today) return timestamp.slice(11)
  return timestamp.slice(0, 4) === props.today.slice(0, 4) ? timestamp.slice(5) : timestamp
}
const receipt = ref<InstanceType<typeof UsageReceiptDialog>>()
const receiptDetails = (record: UsageLog) => requestLink({ kind: 'usage', record, key: `usage:${record.id}` })
</script>
<style scoped>
.recent { container-type: inline-size; min-width: 0; }
.recent header { display: flex; min-height: 60px; align-items: center; flex-wrap: wrap; gap: 12px 4px; padding: 6px 8px 6px 20px; }
.recent-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.recent-actions .btn { min-height: 44px; }
.recent-progress { animation: recent-progress .2s .25s backwards; }
@keyframes recent-progress { from { opacity: 0; } }
.recent-row { gap: 12px; padding-right: 14px; }
.recent-name { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; flex: 1; }
.recent-name strong { font-weight: 600; overflow-wrap: anywhere; }
.recent-row small { color: var(--ritel-muted); font-size: .875rem; overflow-wrap: anywhere; }
.recent-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; }
.recent-key { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.recent-key svg { flex: none; }
.recent-name time { font-variant-numeric: tabular-nums; white-space: nowrap; }
.recent-result { display: grid; justify-items: end; min-width: 0; max-width: 41%; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
.recent-cost { font-weight: 650; }
.recent-row .badge { max-width: 100%; white-space: normal; overflow-wrap: anywhere; padding-inline: 9px; }
.recent-image-failure { justify-self: start; margin-top: 4px; }
.recent-arrow { flex: none; color: var(--ritel-muted); }
@media (max-width: 560px) {
  .recent header { padding-inline: 14px 0; gap: 0 6px; }
  .recent-actions .chip { padding-inline: 10px; }
  .recent-row { gap: 8px; padding-inline: 12px; }
  .recent-meta { column-gap: 8px; }
  .recent-row small { font-size: .8125rem; }
}
@container (max-width: 340px) {
  .recent-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; row-gap: 4px; padding-inline: 10px; font-size: .9375rem; }
  .recent-row .brand-shape { align-self: start; }
  .recent-result { display: flex; grid-column: 2; flex-wrap: wrap; align-items: center; gap: 3px 8px; max-width: 100%; text-align: left; }
  .recent-arrow { grid-column: 3; grid-row: 1 / 3; }
}
</style>
