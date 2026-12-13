<template>
  <section ref="recent" :class="[prism ? 'spectrum-recent' : 'open-section', { 'recent-loading': loading }]" aria-labelledby="recent-title" :aria-busy="loading">
    <header class="flex flex-wrap items-center justify-between gap-3" :class="{ 'pb-4': !prism }">
      <div class="relative flex items-center pe-6">
        <AppHeading as="h2" variant="section" id="recent-title">{{ copy.recent }}</AppHeading>
        <div v-if="loading && rows.length" class="recent-progress absolute end-0 flex">
          <LoadingSpinner size="sm" color="secondary" />
        </div>
      </div>
      <router-link :to="prism ? '/usage?appearance=prism&view=records' : '/usage?view=records'" class="inline-flex min-h-[44px] items-center gap-2 no-underline">{{ copy.allRequests }}<Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
    </header>
    <div v-if="error" class="flex flex-wrap items-center gap-3" :class="rows.length ? 'py-2 text-sm' : 'py-6'" role="alert">
      <span>{{ rows.length ? copy.partialRequests : copy.loadFailed }}</span><button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ copy.retry }}</button>
    </div>
    <div v-else-if="loading && !rows.length" class="py-6" role="status">{{ copy.loading }}</div>
    <template v-if="!rows.length">
      <p v-if="!loading && !error" class="py-6 text-gray-500 dark:text-gray-400">{{ copy.noRequests }}</p>
    </template>
    <ul v-else-if="prism" class="request-rows">
      <li v-for="row in rows" :key="row.key" :data-request="row.key">
        <button v-if="row.kind === 'usage'" type="button" class="request-grid" :data-usage-receipt="row.record.id"
          :title="requestDetails.receipt" aria-haspopup="dialog" @click="receipt?.show(row.record)">
          <span class="sr-only">{{ requestDetails.receipt }}</span>
          <span class="model-name"><ModelIcon :model="row.record.model || ''" size="17px" />
            <span>{{ row.record.model || `#${row.record.id}` }}
              <small v-if="row.record.image_failure_reason" class="recent-image-failure">{{ imageFailureLabel(row.record, t) }}</small>
              <small v-if="visibleResponseModel(row.record)">{{ t('usage.upstreamResponseModel') }} · {{ visibleResponseModel(row.record) }}</small>
            </span>
          </span>
          <time :datetime="row.record.created_at">{{ formatDateTime(row.record.created_at) || '—' }}</time>
          <span class="duration">{{ overviewDuration(row.record.duration_ms) }}</span>
          <strong data-metric="cost">{{ usageCharge(row.record.actual_cost) }}</strong>
        </button>
        <router-link v-if="row.kind === 'usage'" class="recent-detail-link" :to="requestLink(row)"
          :aria-label="`${requestDetails.details} · ${row.record.model} · #${row.record.id}`" :title="requestDetails.details">
          <Icon name="chevronRight" size="xs" aria-hidden="true" />
        </router-link>
        <router-link v-else class="recent-error" :class="{ 'dashboard-failure': row === latestFailure }" :to="requestLink(row)" :title="copy.viewErrors">
          <span class="request-grid">
            <span class="model-name"><ModelIcon :model="row.record.model || ''" size="17px" />{{ row.record.model || `#${row.record.id}` }}</span>
            <time :datetime="row.record.created_at">{{ formatDateTime(row.record.created_at) || '—' }}</time>
            <strong :title="row.record.status_code === 200 ? t('usage.errors.http200StreamFailure') : undefined">
              <small v-if="row === latestFailure">{{ overviewWords(locale).lastFailed }}</small>{{ failureLabel(row.record) }}
            </strong>
          </span>
          <Icon name="chevronRight" size="xs" aria-hidden="true" />
        </router-link>
      </li>
    </ul>
    <table v-else class="recent-table">
      <thead><tr>
        <th scope="col">{{ copy.model }}</th><th scope="col">{{ copy.time }}</th>
        <th scope="col">{{ requestCopy.status }}</th><th scope="col">{{ requestCopy.duration }}</th>
        <th scope="col">{{ copy.tokensUnit }}</th><th scope="col">{{ copy.actual }}</th>
      </tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" :data-request="row.key">
          <td class="recent-model">
            <span>{{ row.record.model || '—' }}</span>
            <span v-if="row.kind === 'usage' && visibleResponseModel(row.record)" class="mt-1 block text-xs text-gray-500 dark:text-gray-400">{{ t('usage.upstreamResponseModel') }}: {{ visibleResponseModel(row.record) }}</span>
          </td>
          <td class="recent-time"><span class="recent-label">{{ copy.time }}</span><time :datetime="row.record.created_at">{{ formatDateTime(row.record.created_at) }}</time></td>
          <td>
            <span class="recent-label">{{ requestCopy.status }}</span>
            <span v-if="row.kind === 'error'" class="text-red-600 dark:text-red-400" :title="row.record.status_code === 200 ? t('usage.errors.http200StreamFailure') : undefined">{{ failureLabel(row.record) }}</span>
            <span v-else-if="row.record.image_failure_reason" class="text-red-600 dark:text-red-400">{{ imageFailureLabel(row.record, t) }}</span>
            <span v-else-if="emptyImageRecord(row.record)">{{ t('usage.unknown') }}</span>
            <span v-else class="text-emerald-700 dark:text-emerald-400">{{ requestCopy.success }}</span>
          </td>
          <td class="tabular-nums" data-metric="duration"><span class="recent-label">{{ requestCopy.duration }}</span><span>{{ row.kind === 'usage' ? overviewDuration(row.record.duration_ms) : '—' }}</span></td>
          <td class="tabular-nums" data-metric="tokens"><span class="recent-label">{{ copy.tokensUnit }}</span><span>{{ row.kind === 'usage' ? overviewTokenTotal(row.record).toLocaleString() : '—' }}</span></td>
          <td class="tabular-nums" data-metric="cost" :title="row.kind === 'usage' ? `${copy.standard}: ${usageCharge(row.record.total_cost)}` : undefined"><span class="recent-label">{{ copy.actual }}</span><span>{{ row.kind === 'usage' ? usageCharge(row.record.actual_cost) : '—' }}</span></td>
        </tr>
      </tbody>
    </table>
    <UsageReceiptDialog v-if="prism" ref="receipt" :details-link="receiptDetails" />
  </section>
</template>
<script setup lang="ts">
import { consoleUiMessages } from '@/i18n/consoleCopy'

import { computed, nextTick, ref, watch } from 'vue'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import UsageReceiptDialog from '@/components/user/UsageReceiptDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/utils/format'
import { imageFailureLabel } from '@/utils/imageUsage'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import type { UsageLog, UserErrorRequest } from '@/types'
import { useOverviewCopy } from './overviewCopy'
import { overviewWords } from '@/design/console/prism/workspace/overview'
import { overviewDuration, overviewTokenTotal, recentOverviewRequests, requestLink, usageCharge } from './overviewRequests'
const props = defineProps<{ data: UsageLog[]; errors?: UserErrorRequest[]; loading: boolean; error?: boolean; prism?: boolean }>()
defineEmits<{ retry: [] }>()
const copy = useOverviewCopy()
const { t, locale } = useI18n()
const appStore = useAppStore()
const recent = ref<HTMLElement>()
const rows = computed(() => recentOverviewRequests(props.data, props.errors))
watch(rows, async () => {
  const focused = recent.value?.querySelector('[data-request] :focus')
  if (!focused) return
  await nextTick()
  if (!focused.isConnected && document.activeElement === document.body) {
    recent.value?.querySelector<HTMLAnchorElement>('header a')?.focus({ preventScroll: true })
  }
})
const latestFailure = computed(() => !props.loading && !props.error && rows.value[0]?.kind === 'error' ? rows.value[0] : null)
const requestCopy = computed(() => consoleUiMessages(locale?.value ?? 'en').requestStatus)
function failureLabel(record: UserErrorRequest) {
  if (record.status_code === 200) return requestCopy.value.streamFailed
  return record.status_code ? `${requestCopy.value.failed} · ${record.status_code}` : requestCopy.value.failed
}
const requestDetails = computed(() => consoleUiMessages(locale?.value ?? 'en').requestDetails)
const receipt = ref<InstanceType<typeof UsageReceiptDialog>>()
const receiptDetails = (record: UsageLog) => requestLink({ kind: 'usage', record, key: `usage:${record.id}` })
const visibleResponseModel = (log: UsageLog) => userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, log)
const emptyImageRecord = (row: UsageLog) => !row.image_count && (
  row.billing_mode === 'image' || row.inbound_endpoint === '/v1/images/generations' || row.inbound_endpoint === '/v1/images/edits'
)
</script>
<style scoped>
.recent-progress { animation: show-progress .15s .25s backwards; }
@keyframes show-progress { from { opacity: 0; } }
.spectrum-recent { container: recent / inline-size; min-width: 0; margin: 0; padding: 0; }
.spectrum-recent.recent-loading { min-height: calc(49px + 2 * 63px); }
.spectrum-recent header { margin-bottom: 5px; }
.spectrum-recent #recent-title { font: 600 16px/1.4 var(--console-font); letter-spacing: 0; }
.spectrum-recent header a { color: var(--console-muted); font-size: 13px; }
.request-rows { list-style: none; margin: 0; padding: 0; }
.request-rows li, .recent-error { display: grid; grid-template-columns: minmax(0, 1fr) 36px; align-items: stretch; }
.request-rows li { border-bottom: 1px solid var(--console-line); }
.request-rows li:last-child { border-bottom: 0; }
.request-rows li:hover { background: color-mix(in srgb, var(--console-text) 4%, transparent); }
.request-rows a { color: var(--console-muted); text-decoration: none; }
.recent-detail-link, .recent-error > svg { place-self: center; }
.recent-detail-link { display: grid; place-items: center; width: 100%; min-height: 44px; }
.recent-error { grid-column: 1 / -1; }
.dashboard-failure { background: var(--warning-soft); border-radius: 8px; }
.dashboard-failure small { display: block; font-size: 11px; }
.request-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 123px 65px minmax(90px, max-content);
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 7px 0;
  text-align: start;
  color: var(--console-muted);
  border: none;
  background: none;
  font: 400 12px/1.4 var(--ritel-ui, system-ui, sans-serif);
  font-variant-numeric: lining-nums tabular-nums;
  cursor: pointer;
}
.model-name { display: flex; align-items: center; gap: 9px; min-width: 0; overflow-wrap: anywhere; color: var(--console-text); font: 500 13px/1.4 var(--console-font); }
.model-name > :first-child { flex: none; }
.model-name small { display: block; color: var(--console-muted); font-weight: 400; }
.model-name .recent-image-failure { color: var(--console-warning); }
.request-grid strong { text-align: end; font-weight: 500; white-space: nowrap; color: var(--console-text); }
.recent-error strong { grid-column: -2; color: var(--console-warning); }
.spectrum-recent a:hover, .request-grid:hover strong { color: var(--console-accent-ink); }
@container recent (max-width: 530px) {
  .request-grid { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; min-height: 62px; }
  .request-grid time { grid-area: 2 / 1; padding-inline-start: 26px; font-size: 11px; }
  .request-grid strong { grid-area: 1 / 2 / 3; }
  .request-grid .duration { display: none; }
}
@container recent (max-width: 330px) {
  .request-grid time { padding-inline-start: 0; }
  .request-grid strong { font-size: 11px; }
  .spectrum-recent header { gap: 4px; }
}
.recent-table{width:100%;table-layout:fixed;text-align:left;font-size:.875rem}
.recent-table th{color:var(--ritel-muted);font-weight:400;padding:.5rem .75rem .75rem}
.recent-table td{padding:1rem .75rem;vertical-align:top;overflow-wrap:anywhere}
.recent-table th:first-child,.recent-table td:first-child{padding-left:0;width:25%}
.recent-table th:nth-child(2){width:22%}
.recent-table th:last-child,.recent-table td:last-child{padding-right:0}
.recent-table tr{border-bottom:1px solid var(--ritel-border)}
.recent-table tbody tr:last-child{border-bottom:0}
.recent-label{display:none}
@media(max-width:767px){
  .recent-table,.recent-table tbody{display:block}
  .recent-table thead{display:none}
  .recent-table tbody tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.75rem 1.5rem;padding:1rem 0}
  .recent-table td,.recent-table td:first-child,.recent-table td:last-child{display:flex;flex-direction:column;gap:.25rem;min-width:0;width:auto;padding:0}
  .recent-table .recent-model,.recent-table .recent-time{grid-column:1/-1}
  .recent-label{display:block;color:var(--ritel-muted)}
}
</style>
