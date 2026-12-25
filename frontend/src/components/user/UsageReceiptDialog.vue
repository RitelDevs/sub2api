<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useAppStore } from '@/stores/app'
import type { UsageLog } from '@/types'
import { browserTimezone } from '@/utils/consoleDisplay'
import { customerCostSnapshot, customerCostsUnknown, modelSaleLines, type CostComponent } from '@/utils/customerCostDetails'
import { formatDateTime } from '@/utils/format'
import { imageFailureLabel, textInputTokens, textOutputTokens } from '@/utils/imageUsage'
import { getUsageServiceTierLabel } from '@/utils/usageServiceTier'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import { overviewDuration, receiptKey, usageCharge } from './dashboard/overviewRequests'

defineProps<{ detailsLink: (record: UsageLog) => RouteLocationRaw }>()
const appStore = useAppStore()
const { t, locale } = useI18n()
const copy = computed(() => consoleUiMessages(locale?.value ?? 'en'))
const record = shallowRef<UsageLog>()

function show(row: UsageLog) { record.value = row }
defineExpose({ show })

const receipt = computed(() => {
  const row = record.value
  if (!row) return
  const response = userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, row)
  const fields = [
    { label: copy.value.dashboard.model, value: row.model || '—' },
    { label: copy.value.dashboard.availableKey, value: receiptKey(row) },
    { label: copy.value.requestStatus.duration, value: overviewDuration(row.duration_ms) },
  ]
  if (response) fields.splice(1, 0, { label: t('usage.upstreamResponseModel'), value: response })
  else if (row.response_model && row.response_model !== row.model) {
    fields.splice(1, 0, { label: t('usage.responseModel'), value: row.response_model })
  }
  if (row.image_count > 0 && row.billing_mode !== 'video') {
    fields.push({ label: t('usage.imageCount'), value: String(row.image_count) })
  }
  if (row.image_failure_reason) {
    fields.push({ label: copy.value.requestStatus.status, value: imageFailureLabel(row, t) })
  }

  // A discounted service tier can store provider prices in the raw component
  // columns. Only quote those columns when the customer evidence allows it.
  const snapshot = customerCostSnapshot(row)
  const unavailable = !snapshot && (!!row.customer_cost_details || customerCostsUnknown(row))
  const source = snapshot ?? row
  const charges: { label: string; value: string; note?: string }[] = []
  function addUsage(component: CostComponent, label: string, tokens: number | undefined) {
    if (!tokens && !source[component]) return
    charges.push({
      label: t(label),
      note: tokens != null && Number.isFinite(tokens) ? tokens.toLocaleString(locale?.value) : undefined,
      value: unavailable ? '—' : usageCharge(source[component]),
    })
  }
  addUsage('input_cost', 'admin.usage.inputTokens', row.input_tokens == null ? undefined : textInputTokens(row))
  addUsage('image_input_cost', 'usage.imageInputTokens', row.image_input_tokens)
  addUsage('cache_creation_cost', 'admin.usage.cacheCreationTokens', row.cache_creation_tokens)
  addUsage('cache_read_cost', 'admin.usage.cacheReadTokens', row.cache_read_tokens)
  addUsage('output_cost', 'admin.usage.outputTokens', row.output_tokens == null ? undefined : textOutputTokens(row))
  addUsage('image_output_cost', 'usage.imageOutputTokens', row.image_output_tokens)
  const adjustment = snapshot?.image_minimum_charge_adjustment
  const penalty = snapshot?.probe_penalty?.adjustment
  if (snapshot?.model_sale) {
    const tier = getUsageServiceTierLabel(row.service_tier, t, snapshot.free_fast || snapshot.free_ultrafast, snapshot)
    charges.push({ label: t('usage.serviceTier'), value: tier }, ...modelSaleLines(snapshot, t, usageCharge))
  } else {
    const rate = snapshot?.multiplier ?? row.rate_multiplier
    if (unavailable || Number.isFinite(source.total_cost)) {
      charges.push({ label: copy.value.dashboard.standard, value: unavailable ? '—' : usageCharge(source.total_cost) })
    }
    if (!unavailable && Number.isFinite(rate) && rate !== 1) charges.push({ label: t('usage.rate'), value: `× ${rate}` })
  }
  if (adjustment) charges.push({ label: copy.value.requestDetails.imageMinimumAdjustment, value: usageCharge(adjustment) })
  if (penalty) charges.push({ label: t('consoleFields.probePenaltyAdjustment'), value: usageCharge(penalty) })

  const time = formatDateTime(row.created_at)
  return {
    fields,
    charges,
    time: time ? `${time} · ${browserTimezone()}` : '—',
    reference: row.request_id ? `${copy.value.requestDetails.request} · ${row.request_id}` : `#${row.id}`,
    total: { label: copy.value.dashboard.actual, value: usageCharge(row.actual_cost) },
  }
})
</script>

<template>
  <BaseDialog :show="Boolean(record)" :title="copy.requestDetails.receipt" width="narrow" close-on-click-outside @close="record = undefined">
    <article v-if="record && receipt" class="receipt">
      <header>
        <BrandLogo mark="api" :height="30" />
        <time :datetime="record.created_at">{{ receipt.time }}</time>
      </header>
      <dl>
        <div v-for="field in receipt.fields" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></div>
      </dl>
      <dl v-if="receipt.charges.length" class="receipt-charges" :aria-label="t('usage.costDetails')">
        <div v-for="item in receipt.charges" :key="item.label"><dt>{{ item.label }}<small v-if="item.note">{{ item.note }}</small></dt><dd>{{ item.value }}</dd></div>
      </dl>
      <footer>
        <span>{{ receipt.total.label }}<strong class="ritel-number-display">{{ receipt.total.value }}</strong></span>
        <BrandShape shape="burst" tone="dot" :size="64" class="receipt-stamp"><Icon name="check" size="lg" :stroke-width="2.6" aria-hidden="true" /></BrandShape>
      </footer>
      <p class="receipt-reference">{{ receipt.reference }}</p>
    </article>
    <template #footer><RouterLink v-if="record" class="btn btn-primary" :to="detailsLink(record)" @click="record = undefined">{{ copy.requestDetails.details }}</RouterLink></template>
  </BaseDialog>
</template>

<style scoped>
.receipt { display: grid; gap: 4px; }
.receipt header, .receipt dl, .receipt footer { padding: 18px 22px; border-radius: 12px; background: var(--ritel-surface-2); }
.receipt header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border-radius: 26px 26px 12px 12px; }
.receipt time, .receipt small, .receipt-reference { color: var(--ritel-muted); font-size: .8125rem; }
.receipt dl { display: grid; gap: 10px; margin: 0; }
.receipt dl > div { display: flex; justify-content: space-between; gap: 18px; }
.receipt dt { color: var(--ritel-muted); }
.receipt dt small { margin-left: 8px; }
.receipt dd { min-width: 0; margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; text-align: right; }
.receipt footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-radius: 12px 12px 26px 26px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.receipt footer span { display: grid; font-weight: 600; }
.receipt footer strong { font-size: clamp(1.75rem, 7vw, 2.5rem); overflow-wrap: anywhere; }
.receipt-stamp { flex: none; animation: receipt-stamp .6s .18s var(--ritel-spring-fast, ease-out) backwards; }
.receipt-reference { margin: 10px 0 0; overflow-wrap: anywhere; text-align: center; }
@keyframes receipt-stamp { from { opacity: 0; transform: scale(2) rotate(-60deg); } }
</style>
