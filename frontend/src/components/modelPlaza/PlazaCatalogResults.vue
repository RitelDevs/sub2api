<template>
  <div v-if="view === 'grid'" class="catalog-cards">
    <article v-for="row in rows" :key="row.entry.key" data-model-card class="catalog-card">
      <header>
        <BrandShape v-bind="markFor(row.entry.name)" :size="52"><PlazaModelIcon :platform="row.entry.platform" :icon="row.profile?.icon" /></BrandShape>
        <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h2 :title="row.entry.name">{{ row.profile?.display_name || row.entry.name }}</h2>
          <code v-if="row.profile?.display_name" class="block text-sm text-ink-muted">{{ row.entry.name }}</code>
          <p>{{ row.provider }}<template v-if="!row.token"> · {{ row.billing }}</template></p>
        </div>
        <button type="button" class="workspace-icon-action" :aria-label="t('modelPlaza.table.copyModelId', { model: row.entry.name })" @click="copyToClipboard(row.entry.name)">
          <Icon name="copy" size="md" />
        </button>
      </header>

      <PlazaModelProfile :profile="row.profile" compact />
      <p v-if="row.expression" class="text-sm text-ink-muted">{{ t('modelPlaza.catalog.ruleHint') }}</p>
      <dl v-else class="catalog-period" :data-token="row.token || undefined">
        <div v-for="price in row.periods[row.periodIndex].prices" :key="price.label">
          <dt v-if="row.token">{{ t(price.label) }}</dt>
          <dd><PlazaPriceLines :price="price" /></dd>
        </div>
      </dl>
      <p v-if="row.minimum" class="card-note">{{ row.minimum }}</p>

      <div v-if="row.tiers.length || row.periods.length > 1" class="card-controls">
        <template v-if="row.tiers.length">
          <select v-if="row.tiers.length > 1" data-context-tier :aria-label="t('modelPlaza.catalog.context')" :title="row.tierHint" :value="row.index"
            @change="chosen[row.key] = Number(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="(label, i) in row.tiers" :key="i" :value="i">{{ label }}</option>
          </select>
          <span v-else :title="row.tierHint">{{ row.tiers[0] }}</span>
        </template>
        <select v-if="row.periods.length > 1" data-period :aria-label="t('modelPlaza.catalog.period') + ' · ' + row.zone" :title="row.zone" :value="row.periodIndex"
          @change="chosenPeriod[row.key] = Number(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="(period, i) in row.periods" :key="i" :value="i">{{ period.label }}</option>
        </select>
      </div>

      <footer>
        <button v-if="performanceEnabled" type="button" class="group-link" :title="row.group"
          :aria-label="t('modelPlaza.performance.open', { group: row.group })" @click="emit('open', row.entry, row.groupId)"
        ><Icon name="trendingUp" size="sm" /><span class="truncate">{{ row.group }}</span></button>
        <span v-else class="truncate" :title="row.group">{{ row.group }}</span>
        <button type="button" class="card-open" :aria-label="t('modelPlaza.catalog.open', { model: row.entry.name })" @click="emit('open', row.entry)">
          <span>{{ row.priced ? row.more ? t('modelPlaza.catalog.offers', { count: row.more + 1 }) : t('modelPlaza.catalog.details') : t('modelPlaza.detail.noPricing') }}</span><Icon name="arrowRight" size="sm" />
        </button>
      </footer>
    </article>
  </div>

  <div v-else class="table-container">
    <table class="table min-w-[960px]">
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
                <button type="button" class="workspace-icon-action" :aria-label="t('modelPlaza.table.copyModelId', { model: row.entry.name })" @click="copyToClipboard(row.entry.name)">
                  <Icon name="copy" size="sm" />
                </button>
              </div>
            </td>
            <td class="max-w-56">
              <template v-if="index === 0">
                <button v-if="performanceEnabled" type="button" class="group-link" :title="row.group"
                  :aria-label="t('modelPlaza.performance.open', { group: row.group })" @click="emit('open', row.entry, row.groupId)"
                ><Icon name="trendingUp" size="sm" /><span class="truncate">{{ row.group }}</span></button>
                <span v-else>{{ row.group }}</span> <span v-if="row.more" class="text-ink-muted">+{{ row.more }}</span>
                <div v-if="row.tiers.length" class="card-controls mt-1">
                  <select v-if="row.tiers.length > 1" data-context-tier :value="row.index" :aria-label="t('modelPlaza.catalog.context')" :title="row.tierHint"
                    @change="chosen[row.key] = Number(($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="(label, i) in row.tiers" :key="i" :value="i">{{ label }}</option>
                  </select>
                  <span v-else :title="row.tierHint">{{ row.tiers[0] }}</span>
                </div>
                <p v-if="row.minimum" class="card-note">{{ row.minimum }}</p>
              </template>
              <p v-if="period.label" class="text-ink-muted" :title="row.zone">{{ period.label }}</p>
            </td>
            <td v-if="row.expression" :colspan="tokenPriceColumns.length">
              <span class="font-semibold">{{ row.billing }}</span> <span class="text-sm text-ink-muted">{{ t('modelPlaza.catalog.ruleHint') }}</span>
            </td>
            <template v-else-if="row.token">
              <td v-for="price in period.prices" :key="price.label" class="whitespace-nowrap text-right"><PlazaPriceLines :price="price" /></td>
            </template>
            <td v-else :colspan="tokenPriceColumns.length" class="text-right"><PlazaPriceLines :price="period.prices[0]" /></td>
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
import { useClipboard } from '@/composables/useClipboard'
import { formatPlazaPrice, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import PlazaModelIcon from './PlazaModelIcon.vue'
import PlazaModelProfile from './PlazaModelProfile.vue'
import PlazaPriceLines from './PlazaPriceLines.vue'
import {
  billingLabels, extraTokenRates, modelProvider, offerMode, plazaClock, priceSchedule, summarizeOffer, tierLabel, tokenIntervals,
  tokenPriceColumns, type CatalogEntry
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
const { copyToClipboard } = useClipboard()

const chosen = ref<Record<string, number>>({})
const chosenPeriod = ref<Record<string, number>>({})
const rows = computed(() => props.entries.map(entry => {
  const scale = props.unit === '1K' ? 1_000 : 1_000_000
  const offer = entry.offers.find(o => summarizeOffer(o, scale, props.priceDisplay).length)
    ?? entry.offers.find(o => offerMode(o) === 'expression' || extraTokenRates(o.model).length)
    ?? entry.offers[0]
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
      priced: prices.length > 0,
      prices: mode === 'token' && !prices.length
        ? tokenPriceColumns.map(({ label }) => ({ label, lines: [] })) : prices
    }
  })
  const minimum = model.pricing?.image_minimum_charge
  return {
    entry, key, tiers, index, periods, expression, profile: model.profile, provider: modelProvider(model),
    periodIndex: chosenPeriod.value[key] < periods.length ? chosenPeriod.value[key] : 0,
    tierHint: t(model.long_context_basis === 'marginal' ? 'modelPlaza.table.tierHintMarginal' : 'modelPlaza.table.tierHint'),
    zone: schedule?.weekdays_only
      ? t('modelPlaza.table.timePricingWeekdays') + ' · ' + schedule.timezone : schedule?.timezone,
    group: group.name,
    groupId: group.id,
    more: entry.offers.length - 1,
    token: mode === 'token',
    priced: periods[0].priced || expression || extraTokenRates(model).length > 0,
    billing: t(billingLabels[mode]),
    minimum: mode === 'token' && minimum != null && minimum > 0
      ? t('modelPlaza.currency.minimumCharge', { amount: formatPlazaPrice(minimum, 1, 'credit', props.priceDisplay) })
      : ''
  }
}))
</script>

<style scoped>
.catalog-cards { display: grid; gap: var(--ritel-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); }
.catalog-card { position: relative; display: flex; min-width: 0; flex-direction: column; gap: 18px; padding: 22px 24px 18px; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); transition: background-color var(--ritel-duration-fx); }
.catalog-card header { display: flex; align-items: center; gap: 14px; }
.catalog-card h2 { font-family: var(--ritel-ui); font-size: 1.125rem; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere; }
.catalog-card header p { color: var(--ritel-muted); font-size: .9375rem; }
.workspace-icon-action, .group-link, .card-controls { position: relative; z-index: 1; }
.workspace-icon-action { color: var(--ritel-muted); }
/* 输入、输出是要比的两个数，放大；缓存价小一号跟在后面。 */
dl { display: grid; gap: 14px 12px; }
dl[data-token] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
dt { color: var(--ritel-muted); font-size: .875rem; }
dl > div:nth-child(-n + 2) :deep(.price-value) { font-family: var(--ritel-heading); font-size: 1.875rem; font-weight: 560; letter-spacing: -.02em; line-height: 1.2; }
.card-note { color: var(--ritel-orange-deep); font-size: .875rem; }
.card-controls { display: flex; flex-wrap: wrap; gap: 6px; }
.card-controls > * { max-width: 100%; min-height: 36px; padding-block: 6px; padding-inline-start: 14px; border-radius: 18px; background-color: var(--ritel-surface-3); font-size: .875rem; font-weight: 500; }
.card-controls > span { padding-inline-end: 14px; }
.catalog-card footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: auto; color: var(--ritel-muted); font-size: .9375rem; }
.group-link { display: inline-flex; min-width: 0; max-width: 100%; min-height: 40px; align-items: center; gap: 8px; vertical-align: middle; color: var(--ritel-fg); font-weight: 500; }
.group-link:hover { color: var(--ritel-primary); text-decoration: underline; text-underline-offset: 4px; }
.card-open { display: inline-flex; min-height: 40px; flex: none; align-items: center; gap: 8px; color: var(--ritel-primary); font-weight: 600; }
.card-open::after { content: ''; position: absolute; inset: 0; border-radius: var(--ritel-radius-card); }
.card-open:focus-visible { outline: none; }
.card-open:focus-visible::after { outline: 3px solid var(--ritel-focus); outline-offset: 3px; }
.card-open svg { transition: transform var(--ritel-move-fast); }
@media (hover: hover) {
  .catalog-card:hover { background: var(--ritel-surface-2); }
  .catalog-card:hover .card-open svg { transform: translateX(4px); }
}
@media (max-width: 767px) {
  .catalog-card { padding: 18px 20px 14px; border-radius: 28px; }
}
</style>
