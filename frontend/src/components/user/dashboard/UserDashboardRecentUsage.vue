<template>
  <section ref="recent" class="recent" aria-labelledby="recent-title" :aria-busy="loading">
    <header>
      <AppHeading as="h2" variant="section" id="recent-title">{{ firstFailure ? copy.firstFailure : copy.recent }}</AppHeading>
      <LoadingSpinner v-if="loading && rows.length" size="sm" class="recent-progress" />
      <router-link v-if="latestFailure && !firstFailure" :to="requestLink(latestFailure)" class="btn btn-ghost btn-sm recent-help">{{ copy.seeFailures }}</router-link>
      <router-link to="/usage?view=records" class="btn btn-ghost btn-sm">{{ all }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
    </header>
    <div v-if="error" class="mb-3 flex flex-wrap items-center gap-3 px-5" role="alert">
      <span>{{ rows.length ? copy.partialRequests : copy.loadFailed }}</span><button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry')">{{ copy.retry }}</button>
    </div>
    <div v-if="loading && !rows.length" class="segmented" role="status" :aria-label="copy.loading"><div v-for="n in 5" :key="n" class="segmented-row"><span class="skeleton h-10 w-full" /></div></div>
    <EmptyState v-else-if="!rows.length && !error" :title="copy.noRequests" />
    <ul v-else-if="rows.length" class="segmented">
      <li v-for="row in rows" :key="row.key" :data-request="row.key">
        <component :is="row.kind === 'usage' ? 'button' : 'router-link'" :type="row.kind === 'usage' ? 'button' : undefined" :to="row.kind === 'error' ? requestLink(row) : undefined"
          class="segmented-row recent-row" :class="{ 'is-failed': row.kind === 'error' }"
          :aria-haspopup="row.kind === 'usage' ? 'dialog' : undefined" :title="row.kind === 'usage' ? requestDetails.receipt : copy.viewErrors"
          @click="row.kind === 'usage' && receipt?.show(row.record)">
          <BrandShape v-bind="markFor(row.record.model || String(row.record.id))" :size="40"><ModelIcon :model="row.record.model || ''" size="18px" /></BrandShape>
          <span class="recent-name">
            <strong>{{ row.record.model || `#${row.record.id}` }}</strong>
            <small>
              <template v-if="row.kind === 'usage' && row.record.api_key?.name">{{ row.record.api_key.name }}<i aria-hidden="true" /></template>
              <time :datetime="row.record.created_at" :title="formatTimestamp(row.record.created_at)">{{ when(row.record.created_at) }}</time>
            </small>
            <small v-if="row.kind === 'usage' && row.record.image_failure_reason" class="recent-image-failure">{{ imageFailureLabel(row.record, t) }}</small>
            <small v-if="row.kind === 'usage' && visibleResponseModel(row.record)">{{ t('usage.upstreamResponseModel') }} {{ visibleResponseModel(row.record) }}</small>
          </span>
          <template v-if="row.kind === 'usage'">
            <span class="recent-duration" data-metric="duration">{{ overviewDuration(row.record.duration_ms) }}</span>
            <strong class="recent-cost" data-metric="cost">{{ usageCharge(row.record.actual_cost) }}</strong>
          </template>
          <strong v-else class="recent-cost" :title="row.record.status_code === 200 ? t('usage.errors.http200StreamFailure') : undefined">{{ failureLabel(row.record) }}<Icon name="chevronRight" size="sm" aria-hidden="true" /></strong>
        </component>
      </li>
    </ul>
    <UsageReceiptDialog ref="receipt" :details-link="receiptDetails" />
  </section>
</template>
<script setup lang="ts">
import { consoleUiMessages } from '@/i18n/consoleCopy'

import { computed, nextTick, ref, watch } from 'vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import UsageReceiptDialog from '@/components/user/UsageReceiptDialog.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { imageFailureLabel } from '@/utils/imageUsage'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import type { UsageLog, UserErrorRequest } from '@/types'
import { useOverviewCopy } from './overviewCopy'
import { overviewWords } from './overview'
import { overviewDuration, recentOverviewRequests, requestLink, usageCharge } from './overviewRequests'
const props = defineProps<{ today?: string; data: UsageLog[]; errors?: UserErrorRequest[]; firstFailure?: boolean; loading: boolean; error?: boolean}>()
defineEmits<{ retry: [] }>()
const copy = useOverviewCopy()
const { t, locale } = useI18n()
const all = computed(() => overviewWords(locale.value).all)
const appStore = useAppStore()
const recent = ref<HTMLElement>()
const rows = computed(() => recentOverviewRequests(props.data, props.errors))
const latestFailure = computed(() => rows.value.find(row => row.kind === 'error'))
watch(rows, async () => {
  const focused = recent.value?.querySelector('[data-request] :focus')
  if (!focused) return
  await nextTick()
  if (!focused.isConnected && document.activeElement === document.body) {
    recent.value?.querySelector<HTMLAnchorElement>('header a')?.focus({ preventScroll: true })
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
const visibleResponseModel = (log: UsageLog) => userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, log)
</script>
<style scoped>
.recent { min-width: 0; }
.recent header { display: flex; min-height: 60px; align-items: center; flex-wrap: wrap; gap: 12px 4px; padding: 6px 8px 6px 20px; }
.recent header > a:first-of-type { margin-left: auto; }
.recent .recent-help { color: var(--ritel-danger); }
.is-failed .recent-cost { display: flex; align-items: center; gap: 4px; }
.recent-progress { animation: recent-progress .2s .25s backwards; }
@keyframes recent-progress { from { opacity: 0; } }
.recent-row { width: 100%; text-align: left; }
.recent-row:hover :deep(.brand-shape) { transform: rotate(30deg); }
.recent-name { display: grid; min-width: 0; flex: 1; }
.recent-name strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; }
.recent-name small { color: var(--ritel-muted); font-size: .875rem; overflow-wrap: anywhere; }
.recent-name time { font-variant-numeric: tabular-nums; }
.recent-name i { display: inline-block; width: 4px; height: 4px; margin: 0 8px; border-radius: 50%; background: currentColor; vertical-align: middle; }
.recent-duration { color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.recent-cost { font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.is-failed .recent-cost, .recent-image-failure { color: var(--ritel-danger) !important; }
@media (max-width: 560px) {
  .recent-duration { display: none; }
  .recent-row { gap: 10px; padding-inline: 14px; }
}
@media (max-width: 360px) {
  .recent-row { gap: 8px; padding-inline: 10px; font-size: .9375rem; }
  .recent-name small { font-size: .8125rem; }
}
</style>
