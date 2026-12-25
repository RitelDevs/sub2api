<template>
  <div v-if="view === 'grid'" class="catalog-cards">
    <article v-for="row in rows" :key="row.key" data-model-card class="catalog-card">
      <header>
        <BrandShape v-bind="markFor(row.entry.name)" :size="48"><PlazaModelIcon :platform="row.entry.platform" :icon="row.profile?.icon" /></BrandShape>
        <div class="min-w-0 flex-1">
          <h2 :title="row.entry.name">{{ row.profile?.display_name || row.entry.name }}</h2>
          <code v-if="row.profile?.display_name" class="block text-sm text-ink-muted">{{ row.entry.name }}</code>
          <div class="byline">
            <span>{{ row.provider }}</span>
            <span aria-hidden="true">·</span>
            <button v-if="performanceEnabled" type="button" class="group-link" :title="row.group"
              :aria-label="t('modelPlaza.performance.open', { group: row.group })" @click="emit('open', row.entry, row.groupId)"
            ><Icon name="trendingUp" size="sm" /><span>{{ row.group }}</span></button>
            <span v-else class="min-w-0">{{ row.group }}</span>
            <StatusBadge v-if="row.offer.group.is_exclusive" status="exclusive" tone="violet" :label="t('availableChannels.exclusive')" />
            <StatusBadge v-if="row.offer.group.subscription_type === 'subscription'" status="subscription" tone="info" :label="t('modelPlaza.badges.subscription')" />
            <span v-if="!row.token">· {{ row.billing }}</span>
          </div>
        </div>
        <ModelCopyButton :name="row.entry.name" />
      </header>
      <PlazaModelProfile :profile="row.profile" compact />
      <p v-if="row.expression" class="text-sm text-ink-muted">{{ t('modelPlaza.catalog.ruleHint') }}</p>
      <dl v-else-if="row.primary.length" class="catalog-period" :class="{ precise: row.precise }" :data-token="row.token || undefined">
        <div v-for="price in row.primary" :key="price.label">
          <dt v-if="row.token">{{ t(price.label) }}</dt>
          <dd><PlazaPriceLines :price="price" /></dd>
        </div>
      </dl>
      <p v-else-if="row.knownMode" class="text-ink-muted">{{ t('modelPlaza.detail.noPricing') }}</p>
      <p v-if="row.minimum" class="card-note">{{ row.minimum }}</p>
      <details v-if="row.additional.length || row.tiers.length || row.periods.length > 1" class="card-rates">
        <summary :title="row.cacheLabel">
          <template v-if="row.cacheLabel">
            <Icon name="database" size="sm" aria-hidden="true" />
            <span class="sr-only">{{ row.cacheLabel }}</span>
          </template>
          <span v-if="row.conditions">{{ row.conditions }}</span>
          <span v-if="row.peak" class="card-note">{{ text('peak') }}</span>
        </summary>
        <div v-if="row.tiers.length || row.periods.length > 1" class="card-controls">
          <template v-if="row.tiers.length">
            <select v-if="row.tiers.length > 1" data-context-tier class="input" :aria-label="t('modelPlaza.catalog.context')" :title="row.tierHint" :value="row.index"
              @change="chosen[row.key] = Number(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="(label, i) in row.tiers" :key="i" :value="i">{{ label }}</option>
            </select>
            <span v-else :title="row.tierHint">{{ row.tiers[0] }}</span>
          </template>
          <select v-if="row.periods.length > 1" data-period class="input" :aria-label="t('modelPlaza.catalog.period') + ' · ' + row.zone" :title="row.zone" :value="row.periodIndex"
            @change="chosenPeriod[row.key] = Number(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="(period, i) in row.periods" :key="i" :value="i">{{ period.label }}</option>
          </select>
        </div>
        <p v-if="row.tiers.length" class="rate-note">{{ row.tierHint }}</p>
        <p v-if="row.zone" class="rate-note">{{ row.zone }}</p>
        <p v-if="row.peak" class="card-note">{{ t('modelPlaza.catalog.peakNote', { window: row.peak }) }}</p>
        <dl v-if="row.additional.length" data-token>
          <div v-for="price in row.additional" :key="price.label">
            <dt>{{ t(price.label) }}</dt>
            <dd><PlazaPriceLines :price="price" /></dd>
          </div>
        </dl>
      </details>
      <p v-else-if="row.peak" class="card-note">{{ text('peak') }}</p>
      <footer>
        <button type="button" class="btn btn-ghost btn-sm card-open" aria-haspopup="dialog"
          :aria-label="t('modelPlaza.catalog.open', { model: row.entry.name })"
          :title="row.more ? text('compare', { count: row.more + 1 }) : t('modelPlaza.catalog.details')" @click="emit('open', row.entry)"
        >
          <Icon name="calculator" size="md" aria-hidden="true" />
          <span v-if="row.more">{{ t('modelPlaza.catalog.offers', { count: row.more + 1 }) }}</span>
        </button>
        <ModelSetupButton :name="row.entry.name" :platform="row.entry.platform" :groups="row.groups" :preferred-id="row.groupId" tonal />
      </footer>
    </article>
  </div>

  <div v-else class="table-container">
    <table class="table min-w-[960px]">
      <caption class="px-4 text-left text-sm text-ink-muted">
        {{ priceDisplay?.settings.customer_currency ?? t('modelPlaza.currency.credits') }}<template v-if="rows.some(row => row.token)"> · {{ t('modelPlaza.catalog.tokenUnit', { unit }) }}</template>
      </caption>
      <thead>
        <tr>
          <th>{{ t('modelPlaza.table.model') }}</th>
          <th>{{ t('modelPlaza.filters.groupLabel') }}</th>
          <th v-for="column in tokenPriceColumns" :key="column.label" scope="col" class="!text-right">{{ t(column.label) }}</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="row in rows" :key="row.entry.key">
          <tr v-for="(period, index) in row.periods" :key="index" class="catalog-period">
            <td v-if="index === 0" :rowspan="row.periods.length">
              <div class="flex items-center gap-3">
                <BrandShape v-bind="markFor(row.entry.name)" :size="40"><PlazaModelIcon :platform="row.entry.platform" :icon="row.profile?.icon" size="md" /></BrandShape>
                <div class="min-w-0 max-w-64 [overflow-wrap:anywhere]">
                  <button type="button" class="text-left font-semibold hover:underline" :title="t('modelPlaza.catalog.open', { model: row.entry.name })" @click="emit('open', row.entry)">{{ row.profile?.display_name || row.entry.name }}</button>
                  <p class="text-sm text-ink-muted">
                    <code v-if="row.profile?.display_name">{{ row.entry.name }} · </code>{{ row.provider }}
                    <StatusBadge v-if="row.profile?.status === 'preview'" status="preview" tone="warning" :label="t('modelPlaza.catalog.previewStatus')" />
                  </p>
                </div>
                <div class="flex items-center gap-1">
                  <ModelCopyButton :name="row.entry.name" />
                  <ModelSetupButton :name="row.entry.name" :platform="row.entry.platform" :groups="row.groups" :preferred-id="row.groupId" />
                </div>
              </div>
            </td>
            <td class="max-w-56">
              <template v-if="index === 0">
                <button v-if="performanceEnabled" type="button" class="group-link" :title="row.group"
                  :aria-label="t('modelPlaza.performance.open', { group: row.group })" @click="emit('open', row.entry, row.groupId)"
                ><Icon name="trendingUp" size="sm" /><span class="truncate">{{ row.group }}</span></button>
                <span v-else>{{ row.group }}</span> <span v-if="row.more" class="text-ink-muted">+{{ row.more }}</span>
                <div v-if="row.tiers.length" class="card-controls mt-1">
                  <select v-if="row.tiers.length > 1" data-context-tier class="input" :value="row.index" :aria-label="t('modelPlaza.catalog.context')" :title="row.tierHint"
                    @change="chosen[row.key] = Number(($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="(label, i) in row.tiers" :key="i" :value="i">{{ label }}</option>
                  </select>
                  <span v-else :title="row.tierHint">{{ row.tiers[0] }}</span>
                </div>
                <p v-if="row.peak" class="card-note">{{ text('peak') }}</p>
                <p v-if="row.minimum" class="card-note">{{ row.minimum }}</p>
              </template>
              <p v-if="period.label" class="text-ink-muted" :title="row.zone">{{ period.label }}</p>
              <p v-if="index && row.zone" class="text-sm text-ink-muted">{{ row.zone }}</p>
            </td>
            <td v-if="row.expression" :colspan="tokenPriceColumns.length">
              <span class="font-semibold">{{ row.billing }}</span> <span class="text-sm text-ink-muted">{{ t('modelPlaza.catalog.ruleHint') }}</span>
            </td>
            <template v-else-if="row.token">
              <td v-for="price in period.prices" :key="price.label" class="whitespace-nowrap text-right"><PlazaPriceLines :price="price" /></td>
            </template>
            <td v-else :colspan="tokenPriceColumns.length" class="text-right">
              <PlazaPriceLines v-if="period.prices.length" :price="period.prices[0]" />
              <span v-else class="text-ink-muted">{{ t('modelPlaza.detail.noPricing') }}</span>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useAppStore } from '@/stores/app'
import { serverTimezoneLabel, sourcePeakRateWindow } from '@/utils/peak-rate'
import ModelCopyButton from './ModelCopyButton.vue'
import ModelSetupButton from './ModelSetupButton.vue'
import { useModelText } from './useModelText'
import { formatPlazaPrice, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import PlazaModelIcon from './PlazaModelIcon.vue'
import PlazaModelProfile from './PlazaModelProfile.vue'
import PlazaPriceLines from './PlazaPriceLines.vue'
import {
  billingLabels, modelProvider, offerMode, offerRate, plazaClock, previewOffer, previewPrices,
  priceSchedule, summarizeOffer, tierLabel, tokenIntervals, tokenPriceColumns, type CatalogEntry, type CatalogPrice
} from './plazaCatalog'

const props = defineProps<{
  entries: CatalogEntry[]
  performanceEnabled?: boolean
  priceDisplay?: PlazaPriceDisplay
  view: 'grid' | 'table'
  unit: '1K' | '1M'
}>()
const emit = defineEmits<{ open: [entry: CatalogEntry, groupId?: number] }>()
const { t } = useI18n()
const text = useModelText()
const app = useAppStore()
const timezone = computed(() => app.cachedPublicSettings?.server_timezone || serverTimezoneLabel(app.cachedPublicSettings?.server_utc_offset))

const chosen = ref<Record<string, number>>({})
const chosenPeriod = ref<Record<string, number>>({})
const rows = computed(() => props.entries.map(entry => {
  const scale = props.unit === '1K' ? 1_000 : 1_000_000
  const offer = previewOffer(entry)
  const { model, group } = offer
  const mode = offerMode(offer)
  const key = JSON.stringify([entry.key, group.id])
  const tiers = mode === 'token' ? tokenIntervals(model).map(tierLabel) : []
  const index = chosen.value[key] < tiers.length ? chosen.value[key] : 0
  const expression = mode === 'expression'
  const schedule = priceSchedule(model)
  const periods = [undefined, ...(schedule?.periods ?? [])].map(period => {
    const prices = summarizeOffer(offer, scale, props.priceDisplay, index, period)
    const label = period
      ? t('modelPlaza.catalog.timeRange', { start: plazaClock(period.start_time), end: plazaClock(period.end_time) })
      : schedule?.periods?.length ? t('modelPlaza.catalog.normal') : ''
    return {
      label: period && expression ? `${label} · ${period.multiplier}×` : label,
      prices: mode === 'token' && !prices.length
        ? tokenPriceColumns.map<CatalogPrice>(({ label }) => ({ label, lines: [] })) : prices
    }
  })
  const minimum = model.pricing?.image_minimum_charge
  const periodIndex = chosenPeriod.value[key] < periods.length ? chosenPeriod.value[key] : 0
  const current = periods[periodIndex]
  const rate = offerRate(offer) * (schedule?.periods[periodIndex - 1]?.multiplier ?? 1)
  const { primary, additional } = previewPrices(model, current.prices, rate, scale, props.priceDisplay)
  const conditions = [
    tiers.length ? `${t('modelPlaza.catalog.context')} ${tiers[index]}` : '',
    current.label,
    periodIndex && schedule?.weekdays_only ? t('modelPlaza.table.timePricingWeekdays') : '',
    periodIndex ? schedule?.timezone : ''
  ].filter(Boolean)
  return {
    entry, offer, key, tiers, index, periods, expression, profile: model.profile, provider: modelProvider(model),
    primary, additional, periodIndex, conditions: conditions.join(' · '),
    cacheLabel: additional.length ? text('cache', { model: entry.name }) : undefined,
    precise: primary.some(p => p.lines.some(line => line.value.length > 7)),
    peak: (mode === 'token' || mode === 'per_request' || expression) && sourcePeakRateWindow(group, timezone.value),
    tierHint: t(model.long_context_basis === 'marginal' ? 'modelPlaza.table.tierHintMarginal' : 'modelPlaza.table.tierHint'),
    zone: schedule?.weekdays_only
      ? t('modelPlaza.table.timePricingWeekdays') + ' · ' + schedule.timezone : schedule?.timezone,
    groups: entry.offers.map(o => o.group),
    group: group.name,
    groupId: group.id,
    more: entry.offers.length - 1,
    token: mode === 'token', knownMode: mode !== 'unknown',
    billing: t(billingLabels[mode]),
    minimum: mode === 'token' && minimum != null && minimum > 0
      ? t('modelPlaza.currency.minimumCharge', { amount: formatPlazaPrice(minimum, 1, 'credit', props.priceDisplay) })
      : ''
  }
}))
</script>

<style scoped>
.catalog-cards { display: grid; gap: var(--ritel-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); align-items: start; }
.catalog-card { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) fit-content(60%); gap: 10px; min-width: 0; padding: 20px 22px 16px; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); overflow-wrap: anywhere; }
.catalog-card > * { grid-column: 1 / -1; }
.catalog-card header, .catalog-card footer { display: flex; align-items: center; gap: 6px 10px; }
.catalog-card h2 { font-family: var(--ritel-ui); font-size: 1.125rem; font-weight: 650; line-height: 1.3; }
.catalog-card :deep(.model-copy), .catalog-card :deep(.model-setup), .group-link, .card-rates { position: relative; z-index: 1; }
.catalog-card :deep(.model-copy) { margin-right: -8px; }
.byline { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; color: var(--ritel-muted); font-size: .875rem; }
.byline .group-link { margin-block: -10px; color: inherit; }
.byline .group-link:hover { color: var(--ritel-primary); }
dl { display: grid; gap: 10px; }
dl[data-token] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.catalog-period.precise :deep(.price-value) { font-size: 1.25rem; }
.catalog-period.precise { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); }
dt, .rate-note, .card-rates { color: var(--ritel-muted); font-size: .875rem; }
.catalog-period :deep(.price-value) { font-family: var(--ritel-heading); font-size: 1.75rem; font-weight: 560; letter-spacing: -.02em; line-height: 1.2; }
.card-note { color: var(--ritel-orange-deep); font-size: .875rem; }
.card-rates:not([open]) { grid-column: 1; align-self: center; }
.card-rates summary { width: fit-content; gap: 4px 6px; flex-wrap: wrap; }
.card-rates dl { margin-top: 8px; color: var(--ritel-fg); }
.card-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.card-controls select { flex: 1 1 7rem; min-height: 44px; padding-block: 6px; font-size: .9375rem; }
.rate-note { margin-top: 6px; }
.catalog-card footer { grid-column: 2; justify-content: flex-end; gap: 4px; }
.group-link { display: inline-flex; min-width: 0; max-width: 100%; min-height: 44px; align-items: center; gap: 6px; text-align: left; color: var(--ritel-fg); font-weight: 500; }
.group-link:hover { color: var(--ritel-primary); text-decoration: underline; text-underline-offset: 4px; }
.card-open { min-width: 44px; min-height: 44px; padding-inline: 8px; gap: 4px; }
.card-open::after { content: ''; position: absolute; inset: 0; border-radius: var(--ritel-radius-card); }
.card-open:focus-visible { outline: none; }
.card-open:focus-visible::after { outline: 3px solid var(--ritel-focus); outline-offset: 3px; }
@media (max-width: 767px) {
  .catalog-card { padding: 16px 18px 12px; border-radius: 28px; }
}
</style>
