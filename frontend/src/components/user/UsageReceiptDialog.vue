<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import ReceiptPaper from '@/design/console/prism/workspace/ReceiptPaper.vue'
import { useReceiptMotion } from '@/design/console/prism/workspace/useReceiptMotion'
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
const panel = ref<HTMLDialogElement>()
const record = shallowRef<UsageLog>()
const { openPanel, closePanel } = useReceiptMotion(panel, '[data-usage-receipt]')

async function show(row: UsageLog) {
  record.value = row
  await nextTick()
  if (record.value === row) openPanel()
}
defineExpose({ show })

function outside(event: MouseEvent) {
  const rect = panel.value?.getBoundingClientRect()
  if (rect && (event.clientX < rect.left || event.clientX > rect.right ||
    event.clientY < rect.top || event.clientY > rect.bottom)) closePanel()
}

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
  <dialog
    ref="panel"
    class="usage-receipt"
    data-modal="receipt"
    :aria-label="copy.requestDetails.receipt"
    @click.self="outside"
    @close="!panel?.open && (record = undefined)"
  >
    <template v-if="record && receipt">
      <button type="button" class="dialog-close" :aria-label="t('common.close')" @click="closePanel">
        <Icon name="x" size="sm" />
      </button>
      <ReceiptPaper
        v-bind="receipt"
        :title="copy.requestDetails.receipt"
        :date-time="record.created_at"
        :breakdown="`${t('usage.costDetails')} · USD`"
      />
      <RouterLink class="receipt-link" :to="detailsLink(record)" @click="panel?.close()">
        {{ copy.requestDetails.details }}<Icon name="arrowRight" size="xs" />
      </RouterLink>
    </template>
  </dialog>
</template>

<style scoped>
.usage-receipt {
  --sans: var(--console-font, system-ui, sans-serif);
  --serif: var(--ag-v2-font-serif, Georgia, serif);
  --mono: var(--ag-v2-font-mono, ui-monospace, monospace);
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(94vw, 380px);
  max-width: 100%;
  max-height: 94vh;
  max-height: 94dvh;
  padding: 0 8px 8px;
  background: transparent;
  border: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  color: #f7f7fc;
}
.usage-receipt::backdrop {
  background: #05070db3;
  backdrop-filter: blur(7px);
}
.usage-receipt .dialog-close,
.usage-receipt .receipt-link {
  display: flex;
  width: fit-content;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: inherit;
  background: #1b1d23;
  border: 1px solid #ffffff24;
  border-radius: 30px;
  min-height: 40px;
  font: 500 13px/1.4 var(--console-font);
  cursor: pointer;
  text-decoration: none;
}
.usage-receipt .dialog-close {
  position: sticky;
  top: 2px;
  z-index: 2;
  min-width: 40px;
  margin: 4px 0 12px auto;
}
.usage-receipt .receipt-link {
  margin: 12px auto 0;
  padding: 8px 16px;
}
.usage-receipt :is(button, a):focus-visible {
  outline: 2px solid #9ad3ff;
  outline-offset: 2px;
}
.usage-receipt :is(button, a):hover {
  background: #343740;
}
@media (pointer: coarse) {
  .usage-receipt :is(.dialog-close, .receipt-link) {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
