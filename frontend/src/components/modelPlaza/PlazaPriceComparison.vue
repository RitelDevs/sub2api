<template>
  <div class="comparison" :class="{ tiered }">
    <div class="comparison-header" :class="{ pinned: !base?.expanded }">
      <p class="flex flex-wrap items-center gap-x-3 px-1 text-sm text-ink-muted">
        <strong>{{ text('groupPrice') }}</strong>
        <span>{{ currency }}<template v-if="hasTokens"> · {{ t('modelPlaza.catalog.tokenUnit', { unit: tokenUnit }) }}</template></span>
      </p>
      <div aria-hidden="true" class="heading offer">
        <span>{{ t('modelPlaza.filters.groupLabel') }}</span>
        <div class="quote">
          <span>{{ t('modelPlaza.filters.rateLabel') }}</span>
          <span v-if="tiered">{{ t('modelPlaza.catalog.context') }}</span>
          <div v-if="hasTokens" class="amounts">
            <span v-for="column in tokenPriceColumns" :key="column.label">{{ t(column.label) }}</span>
          </div>
          <span v-else>{{ t('modelPlaza.catalog.sitePrice') }}</span>
        </div>
      </div>
    </div>
    <div class="segmented">
      <article v-for="row in rows" :key="row.group.id" data-plaza-offer class="offer">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 class="font-semibold">{{ row.group.name }}</h3>
            <span v-if="row.group.is_exclusive" class="badge badge-purple">{{ t('modelPlaza.badges.exclusive') }}</span>
            <span v-if="row.group.subscription_type === 'subscription'" class="badge badge-info">{{ t('modelPlaza.badges.subscription') }}</span>
            <span v-if="row.marginal" class="badge badge-gray" :title="t('modelPlaza.table.tierHintMarginal')">{{ t('modelPlaza.table.marginalBadge') }}</span>
            <ModelSetupButton :name="row.model.name" :platform="row.model.platform" :groups="[row.group]" />
          </div>
          <p v-if="row.group.description" class="note">{{ row.group.description }}</p>
          <p v-if="row.zone" class="note">{{ row.zone }}</p>
          <p v-for="note in row.notes" :key="note.text" :title="note.title" class="note is-warning">{{ note.text }}</p>
          <p v-if="row.efforts.length" class="note is-warning">
            <span v-for="[effort, multiplier] in row.efforts" :key="effort" class="mr-2" :title="t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier })">{{ t('modelPlaza.table.reasoningMultiplierBadge', { effort, multiplier }) }}</span>
          </p>
        </div>
        <div class="grid min-w-0 gap-4">
          <div v-for="(period, index) in row.periods" :key="index">
            <p v-if="period.label" class="mb-1 text-sm text-ink-muted">{{ period.label }}</p>
            <div class="quote">
              <div class="rate" :style="{ '--tier-count': period.tiers.length }">
                <span class="sr-only">{{ t('modelPlaza.filters.rateLabel') }}</span>
                <del v-if="!index && row.oldRate != null" class="mr-1 text-sm text-ink-muted">{{ row.oldRate }}×</del>
                <span class="font-semibold tabular-nums">{{ period.rate }}×</span>
              </div>
              <template v-for="(tier, i) in period.tiers" :key="i">
                <span v-if="tiered" class="context" :title="row.hint">{{ tier.label || '—' }}</span>
                <dl class="amounts">
                  <div v-for="price in tier.prices" :key="price.label" :class="{ 'col-span-full': price.suffix, 'extra-rate': price.extraRate }">
                    <dt>{{ t(price.label) }}</dt>
                    <dd><PlazaPriceLines :price="price" /></dd>
                  </div>
                  <div v-if="!tier.prices.length" class="col-span-full text-ink-muted">{{ t(row.expression ? 'modelPlaza.catalog.rulePricing' : 'modelPlaza.detail.noPricing') }}</div>
                </dl>
              </template>
            </div>
          </div>
        </div>
      </article>
    </div>
    <details data-plaza-default class="base">
      <summary>
        <span class="font-semibold">{{ t('modelPlaza.catalog.defaultPrice') }}</span>
        <span v-if="hasExpression || base">{{ t(hasExpression ? 'modelPlaza.catalog.rulePricing' : 'modelPlaza.catalog.unscaled') }}</span>
      </summary>
      <p v-if="!base" class="pb-3">{{ t(hasExpression ? 'modelPlaza.catalog.ruleHint' : 'modelPlaza.catalog.defaultUnavailable') }}</p>
      <div v-else class="base-body">
        <label v-if="base.tiers.length">
          <span class="sr-only">{{ t('modelPlaza.catalog.context') }}</span>
          <select v-model="tierIndex" class="native-select-pill">
            <option v-for="(tier, index) in base.tiers" :key="index" :value="index">{{ tier }}</option>
          </select>
          <span v-if="base.marginal" class="block text-sm" :title="t('modelPlaza.table.tierHintMarginal')">{{ t('modelPlaza.table.marginalBadge') }}</span>
        </label>
        <dl class="amounts">
          <div v-for="price in base.prices" :key="price.label" :class="{ 'col-span-full': price.suffix, 'extra-rate': price.extraRate }">
            <dt>{{ t(price.label) }}</dt>
            <dd><PlazaPriceLines :price="price" /></dd>
          </div>
        </dl>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { hasRateDiscount } from '@/utils/groupRate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlazaModel } from '@/api/modelPlaza'
import { useAppStore } from '@/stores/app'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel, sourcePeakRateWindow } from '@/utils/peak-rate'
import { formatPlazaPrice, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { useModelText } from './useModelText'
import ModelSetupButton from './ModelSetupButton.vue'
import PlazaPriceLines from './PlazaPriceLines.vue'
import {
  mediaTokenPrices, offerMode, offerRate, plazaClock, priceSchedule, summarizePricing, tierLabel,
  tokenIntervals, tokenPriceColumns, type CatalogPrice, type PlazaOffer
} from './plazaCatalog'

const props = defineProps<{ offers: PlazaOffer[]; priceDisplay?: PlazaPriceDisplay; tokenUnit: '1K' | '1M' }>()
const { t } = useI18n()
const appStore = useAppStore()
const text = useModelText()
const scale = computed(() => props.tokenUnit === '1K' ? 1_000 : 1_000_000)
const currency = computed(() => props.priceDisplay?.settings.customer_currency ?? t('modelPlaza.currency.credits'))
const tierIndex = ref(0)

// 媒体费率沿用所选的 Token 单位，存储费另按小时计。
function detailPrices(model: PlazaModel, rate: number, index: number) {
  const prices: (CatalogPrice & { extraRate?: boolean })[] =
    summarizePricing(model, rate, scale.value, props.priceDisplay, index)
  for (const price of mediaTokenPrices(model, rate, scale.value, props.priceDisplay)) {
    prices.push({ ...price, extraRate: true })
  }
  return prices
}

const hasExpression = computed(() => props.offers.some(offer => offerMode(offer) === 'expression'))
const base = computed(() => {
  if (hasExpression.value) return null
  const model = props.offers.find(o => o.model.default_pricing)?.model
  if (!model?.default_pricing) return null
  const unscaled = { ...model, pricing: model.default_pricing, token_rates: model.default_token_rates }
  const tiers = unscaled.pricing.billing_mode === 'token' ? tokenIntervals(unscaled).map(tierLabel) : []
  const prices = detailPrices(unscaled, 1, tierIndex.value)
  const expanded = prices.length > 6 || prices.some(price => price.lines.length > 2)
  return prices.length ? { tiers, prices, expanded, marginal: model.default_long_context_basis === 'marginal' } : null
})

const hasTokens = computed(() => props.offers.some(o => offerMode(o) === 'token' || (!hasExpression.value && o.model.default_pricing?.billing_mode === 'token')))
const tiered = computed(() => props.offers.some(o => offerMode(o) === 'token' && o.model.pricing?.intervals?.length))
const rows = computed(() => props.offers.map(offer => {
  const { group, model } = offer
  const mode = offerMode(offer)
  const token = mode === 'token'
  const tiers = token ? tokenIntervals(model).map(tierLabel) : []
  const rate = offerRate(offer)
  const schedule = priceSchedule(model)
  const periods = [undefined, ...(schedule?.periods ?? [])].map(period => {
    const periodRate = rate * (period?.multiplier ?? 1)
    return {
      label: period
        ? t('modelPlaza.catalog.timeRange', { start: plazaClock(period.start_time), end: plazaClock(period.end_time) })
        : schedule?.periods.length ? t('modelPlaza.catalog.normal') : '',
      rate: Number(periodRate.toPrecision(12)),
      tiers: (tiers.length ? tiers : ['']).map((label, index) => ({
        label, prices: mode === 'unknown' ? [] : detailPrices(model, periodRate, index)
      }))
    }
  })
  const notes: { text: string; title?: string }[] = []
  const minimum = model.pricing?.image_minimum_charge
  if (token && minimum != null && minimum > 0) {
    notes.push({ text: t('modelPlaza.currency.minimumCharge', { amount: formatPlazaPrice(minimum, 1, 'credit', props.priceDisplay) }) })
  }
  if ((token || mode === 'per_request' || mode === 'expression') && hasPeakRate(group)) {
    const zone = appStore.cachedPublicSettings?.server_timezone || serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
    const window = formatPeakRateWindow(group, zone)
    notes.push({ text: t('modelPlaza.catalog.peakNote', { window }), title: sourcePeakRateWindow(group, zone) })
  }
  const independent = (mode === 'image' && group.image_rate_independent) ||
    (mode === 'video' && group.video_rate_independent)
  const marginal = token && model.long_context_basis === 'marginal'
  return {
    group, model, periods, notes, marginal, expression: mode === 'expression',
    oldRate: !independent && hasRateDiscount(group.rate_multiplier, rate) ? group.rate_multiplier : null,
    zone: schedule?.weekdays_only ? t('modelPlaza.table.timePricingWeekdays') + ' · ' + schedule.timezone : schedule?.timezone,
    hint: t(marginal ? 'modelPlaza.table.tierHintMarginal' : 'modelPlaza.table.tierHint'),
    efforts: Object.entries(model.pricing?.reasoning_effort_multipliers ?? {}).filter(([, v]) => v > 0 && v !== 1)
  }
}))
</script>

<style scoped>
.comparison, .comparison-header { overflow-wrap: anywhere; display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.comparison-header { gap: 10px; padding-bottom: 10px; background: var(--ritel-bg); }
/* 在抽屉内保留列名，窄屏使用每一行内的标签。 */
@media (min-width: 768px) and (min-height: 520px) {
  .comparison-header.pinned { position: sticky; top: 0; z-index: 1; }
}
.offer, .quote, .amounts { display: grid; min-width: 0; align-items: center; gap: 10px 14px; }
.offer { grid-template-columns: 24% minmax(0, 1fr); padding: 16px 24px; }
.quote { grid-template-columns: 12% minmax(0, 1fr); }
.tiered .quote { grid-template-columns: 12% 12% minmax(0, 1fr); }
.amounts { grid-column: -2 / -1; grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 1.55fr); }
.base { margin-top: 12px; padding: 4px 20px; border-radius: 26px; background: var(--ritel-surface-2); }
.base summary { flex-wrap: wrap; gap: 4px 12px; }
.base summary span + span, .base dt { color: var(--ritel-muted); font-size: .875rem; }
.base-body { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 12px; padding-bottom: 16px; }
.base-body dl { width: 100%; }
.base :deep(.price-note) { color: inherit; }
select { background-color: var(--ritel-surface-3); color: inherit; }
.heading { padding-block: 6px 0; color: var(--ritel-muted); font-size: .875rem; }
.note { margin-top: 4px; color: var(--ritel-muted); font-size: .875rem; }
.is-warning { color: var(--ritel-orange-deep); }
.context { grid-column: 2; color: var(--ritel-muted); font-size: .875rem; }
.offer dt { color: var(--ritel-muted); font-size: .875rem; }
.extra-rate { grid-column: span 2; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; }
@media (min-width: 768px) {
  .offer .amounts > :not(.extra-rate) > dt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .rate { grid-row: 1 / span var(--tier-count); }
}
@media (max-width: 767px) {
  .heading { display: none; }
  .offer { grid-template-columns: minmax(0, 1fr); padding: 12px 16px 16px; gap: 4px; }
  .offer :deep(.model-setup) { margin-left: auto; padding-inline: 6px; }
  .offer .amounts { row-gap: 6px; }
  .offer .rate { font-size: .875rem; }
  .quote, .tiered .quote { grid-template-columns: max-content minmax(0, 1fr); }
  .quote .amounts, .base-body > * { grid-column: 1 / -1; }
  .context { justify-self: end; }
  .extra-rate { grid-column: auto; display: block; }
  .amounts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
