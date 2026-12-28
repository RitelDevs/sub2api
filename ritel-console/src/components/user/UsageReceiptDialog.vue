<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import UsageRequestHeader from '@/features/user-usage/UsageRequestHeader.vue'
import UsageRequestId from '@/features/user-usage/UsageRequestId.vue'
import { publicRequestId } from '@/features/user-usage/usageLabels'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { useAppStore } from '@/stores/app'
import type { UsageLog } from '@/types'
import { customerCostSnapshot, customerCostsUnknown, modelSaleLines, type CostComponent } from '@/utils/customerCostDetails'
import { imageFailureLabel, textInputTokens, textOutputTokens } from '@/utils/imageUsage'
import { getUsageServiceTierLabel } from '@/utils/usageServiceTier'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import { matchingKey, overviewDuration, receiptKey, requestModel, usageCharge } from './dashboard/overviewRequests'

defineProps<{ detailsLink: (record: UsageLog) => RouteLocationRaw }>()
const appStore = useAppStore()
const { t, locale } = useI18n()
const copy = computed(() => consoleUiMessages(locale?.value ?? 'en'))
const record = shallowRef<UsageLog>()
const hasPlaza = useConsoleDestination('/model-plaza?embedded=1')
const hasKeys = useConsoleDestination('/keys')
const hasRecords = useConsoleDestination('/usage?view=records', true)

function show(row: UsageLog) { record.value = row }
defineExpose({ show })

const receipt = computed(() => {
  const row = record.value
  if (!row) return
  const response = requestModel(row, userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, row))
  const fallback = row.response_model && requestModel(row, row.response_model)
  // A receipt describes a historical charge. Look up today's offers by the public
  // request model only. Neither the response model nor an inferred platform belongs in the link.
  const model = requestModel(row)
  const prices = hasPlaza.value && model
    ? { path: '/model-plaza', query: { embedded: '1', model } } : undefined
  const key = matchingKey(row)
  const keyLink = hasKeys.value && key && !key.pelican_self_test
    ? { path: '/keys', query: { key: key.id } } : undefined
  const fields: { label: string; value: string; to?: RouteLocationRaw }[] = [
    { label: copy.value.dashboard.availableKey, value: receiptKey(row), to: keyLink },
  ]
  if (response) fields.unshift({ label: t('usage.upstreamResponseModel'), value: response })
  else if (fallback && fallback !== model) {
    fields.unshift({ label: t('usage.responseModel'), value: fallback })
  }
  if (row.image_count > 0 && row.billing_mode !== 'video') {
    fields.push({ label: t('usage.imageCount'), value: String(row.image_count) })
  }

  // A discounted service tier can store provider prices in the raw component
  // columns. Only quote those columns when the customer evidence allows it.
  const snapshot = customerCostSnapshot(row)
  const unavailable = !snapshot && (!Number.isFinite(row.total_cost) || !!row.customer_cost_details || customerCostsUnknown(row))
  const source = snapshot ?? row
  const usage: { component: CostComponent; label: string; tokens?: number; value: string }[] = []
  function addUsage(component: CostComponent, label: string, tokens: number | undefined) {
    if (!tokens && (unavailable || !source[component])) return
    usage.push({ component, label: t(label), tokens, value: unavailable ? '—' : usageCharge(source[component]) })
  }
  addUsage('input_cost', 'usage.in', row.input_tokens == null ? undefined : textInputTokens(row))
  addUsage('image_input_cost', 'usage.personal.imageInput', row.image_input_tokens)
  addUsage('cache_creation_cost', 'usage.cacheCreationTokensLabel', row.cache_creation_tokens)
  addUsage('cache_read_cost', 'usage.cacheReadTokensLabel', row.cache_read_tokens)
  addUsage('output_cost', 'usage.out', row.output_tokens == null ? undefined : textOutputTokens(row))
  addUsage('image_output_cost', 'usage.personal.imageOutput', row.image_output_tokens)
  const charges: { label: string; value: string }[] = []
  const adjustment = snapshot?.image_minimum_charge_adjustment
  const penalty = snapshot?.probe_penalty?.adjustment
  if (snapshot?.model_sale) {
    const tier = getUsageServiceTierLabel(row.service_tier, t, snapshot.free_fast || snapshot.free_ultrafast, snapshot)
    charges.push({ label: t('usage.serviceTier'), value: tier }, ...modelSaleLines(snapshot, t, usageCharge))
  } else {
    const rate = snapshot?.multiplier ?? row.rate_multiplier
    if (!Number.isFinite(source.total_cost)) {
      charges.push({ label: copy.value.dashboard.standard, value: '—' })
    } else if (!unavailable && (source.total_cost !== row.actual_cost || rate !== 1)) {
      charges.push({ label: copy.value.dashboard.standard, value: usageCharge(source.total_cost) })
    }
    if (!unavailable && Number.isFinite(rate) && rate !== 1) charges.push({ label: t('usage.rate'), value: `× ${rate}` })
  }
  if (adjustment) charges.push({ label: copy.value.requestDetails.imageMinimumAdjustment, value: usageCharge(adjustment) })
  if (penalty) charges.push({ label: t('consoleFields.probePenaltyAdjustment'), value: usageCharge(penalty) })

  // The bar represents token counts only. Never infer a share of the charge from them.
  const totalTokens = row.input_tokens + row.output_tokens + row.cache_creation_tokens + row.cache_read_tokens
  const counted = usage.reduce((sum, item) => sum + (item.tokens ?? 0), 0)
  const showMix = Number.isSafeInteger(totalTokens) && totalTokens > 0 && counted === totalTokens &&
    usage.every(({ tokens }) => tokens != null && Number.isSafeInteger(tokens) && tokens >= 0)
  return { model, prices, fields, usage, charges, unavailable, total: usageCharge(row.actual_cost), totalTokens: showMix ? totalTokens : null }
})
</script>

<template>
  <BaseDialog :show="Boolean(record)" :title="copy.requestDetails.receipt" width="narrow" close-on-click-outside @close="record = undefined">
    <article v-if="record && receipt" class="receipt">
      <UsageRequestHeader :id="record.id" :model="receipt.model || ''" :created-at="record.created_at" :group="record.group?.name">
        <RouterLink v-if="receipt.prices" data-testid="receipt-prices" :to="receipt.prices" class="receipt-link" @click="record = undefined">
          <Icon name="calculator" size="sm" aria-hidden="true" />{{ copy.requestDetails.currentPrices }}
        </RouterLink>
      </UsageRequestHeader>
      <UsageRequestId :request-id="publicRequestId(record)" :record-id="record.id" class="receipt-reference" />
      <footer class="card-tone-primary">
        <div>{{ copy.dashboard.actual }}<strong class="ritel-number-display">{{ receipt.total }}</strong></div>
        <span><Icon name="clock" size="sm" aria-hidden="true" /><span class="sr-only">{{ copy.requestStatus.duration }}</span>{{ overviewDuration(record.duration_ms) }}</span>
        <p v-if="record.image_failure_reason" class="receipt-warning"><Icon name="exclamationTriangle" size="sm" aria-hidden="true" />{{ imageFailureLabel(record, t) }}</p>
        <p v-if="receipt.unavailable" class="receipt-warning"><Icon name="infoCircle" size="sm" aria-hidden="true" />{{ t('usage.personal.priceUnavailable') }}</p>
      </footer>
      <div v-if="receipt.usage.length || receipt.charges.length" class="receipt-charges">
        <section v-if="receipt.usage.length" :aria-label="t('usage.tokenDetails')">
          <div class="receipt-labels">
            <span>{{ t(receipt.totalTokens ? 'usage.totalTokens' : 'usage.tokenDetails') }} {{ receipt.totalTokens?.toLocaleString(locale) }}</span>
            <span>{{ t('usage.cost') }}</span>
          </div>
          <div v-if="receipt.totalTokens" class="token-mix" aria-hidden="true">
            <i v-for="item in receipt.usage" :key="item.component" :data-part="item.component" :style="{ flexGrow: item.tokens }" />
          </div>
          <dl class="receipt-items">
            <div v-for="item in receipt.usage" :key="item.component">
              <dt>
                <span class="token-label"><i v-if="receipt.totalTokens" :data-part="item.component" aria-hidden="true" />{{ item.label }}</span>
                <span class="token-count">{{ item.tokens?.toLocaleString(locale) ?? '—' }}</span>
              </dt>
              <dd>{{ item.value }}</dd>
            </div>
          </dl>
        </section>
        <dl v-if="receipt.charges.length" class="receipt-pricing" :aria-label="t('usage.costDetails')">
          <div v-for="item in receipt.charges" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div>
        </dl>
      </div>
      <dl class="receipt-fields">
        <div v-for="field in receipt.fields" :key="field.label">
          <dt>{{ field.label }}</dt>
          <dd>
            <RouterLink v-if="field.to" data-testid="receipt-key" :to="field.to" class="receipt-link" @click="record = undefined">
              {{ field.value }}<Icon name="chevronRight" size="sm" aria-hidden="true" />
            </RouterLink>
            <template v-else>{{ field.value }}</template>
          </dd>
        </div>
      </dl>
    </article>
    <template v-if="hasRecords" #footer>
      <RouterLink v-if="record" class="btn btn-primary" :to="detailsLink(record)" @click="record = undefined">
        {{ copy.requestDetails.details }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
      </RouterLink>
    </template>
  </BaseDialog>
</template>

<style scoped>
.receipt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; font-size: .9375rem; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.receipt header { margin-bottom: 10px; }
.receipt dl, .receipt section { display: grid; gap: 6px; }
.receipt footer, .receipt section, .receipt-pricing, .receipt-fields { padding: 12px 16px; }
.receipt footer { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: space-between; border-radius: 24px 24px 10px 10px; font-weight: 600; }
.receipt footer strong { display: block; font-size: clamp(1.625rem, 7.5vw, 2.125rem); line-height: 1.2; }
.receipt footer > span, .receipt-warning { display: flex; align-items: center; gap: 6px; }
.receipt-warning { flex-basis: 100%; color: var(--ritel-orange-deep); }
.receipt-warning svg { flex: none; }
.receipt-charges { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.receipt section, .receipt-pricing, .receipt-fields { background: var(--ritel-surface-2); border-radius: 10px; }
.receipt-link { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; color: var(--ritel-primary); font-weight: 600; }
.receipt-link:hover { text-decoration: underline; }
.receipt-link svg { flex: none; }
.receipt-fields dt { flex-shrink: 0; max-width: 45%; }
.receipt-fields { border-radius: 10px 10px 24px 24px; }
.receipt dl > div, .receipt-labels { display: flex; align-items: baseline; gap: 12px; justify-content: space-between; }
.receipt dt, .receipt-labels { color: var(--ritel-muted); }
.receipt dd { min-width: 0; margin: 0; text-align: right; font-weight: 600; }
.receipt-pricing dd, .receipt-items dd { flex: none; max-width: 60%; }
.receipt-labels { font-size: .8125rem; }
.token-mix { display: flex; height: 10px; margin-block: 2px 4px; }
.token-mix i { flex-basis: 0; border-radius: 4px; }
.token-label { display: flex; align-items: center; gap: 6px; }
.token-label i { flex: none; width: 10px; height: 10px; border-radius: 4px; }
[data-part='input_cost'] { background: var(--ritel-primary-soft); }
[data-part='output_cost'] { background: var(--ritel-primary); }
[data-part='cache_read_cost'] { background: var(--ritel-primary-mid); }
[data-part='cache_creation_cost'] { background: var(--ritel-violet); }
[data-part='image_input_cost'] { background: var(--ritel-blue-mid); }
[data-part='image_output_cost'] { background: var(--ritel-blue); }
.receipt-items dt { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 6px; width: 58%; }
.token-count { margin-left: auto; max-width: 100%; color: var(--ritel-fg); font-weight: 600; }
.receipt-reference { margin: 0 0 8px; min-width: 0; }
@media (max-width: 360px) {
  .receipt { font-size: .875rem; }
  .receipt footer, .receipt section, .receipt-pricing, .receipt-fields { padding: 10px 12px; }
  .receipt dl > div { gap: 8px; }
}
</style>
