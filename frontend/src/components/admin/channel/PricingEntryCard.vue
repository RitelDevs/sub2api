<template>
  <div class="min-w-0 rounded-3xl bg-surface p-4">
    <!-- Collapsed summary header (clickable) -->
    <div class="flex min-w-0 items-center gap-2">
      <button type="button" :aria-expanded="!collapsed"
      class="flex min-h-11 min-w-0 flex-1 cursor-pointer select-none items-center gap-2 text-left"
      @click="collapsed = !collapsed"
    >
      <Icon
        :name="collapsed ? 'chevronRight' : 'chevronDown'"
        size="sm"
        :stroke-width="2"
        class="flex-shrink-0 text-gray-400 transition-transform duration-200"
      />

      <!-- Summary: model tags + billing badge -->
      <div v-if="collapsed" class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <!-- Compact model tags (show first 3) -->
        <div class="flex min-w-0 flex-[1_1_10rem] flex-wrap items-center gap-1">
          <span
            v-for="(m, i) in entry.models.slice(0, 3)"
            :key="i"
            class="max-w-full truncate rounded-2xl px-1.5 py-0.5 text-xs" :title="m"
            :class="getPlatformTagClass(props.platform || '')"
          >
            {{ m }}
          </span>
          <span
            v-if="entry.models.length > 3"
            class="whitespace-nowrap text-xs text-gray-400"
          >
            +{{ entry.models.length - 3 }}
          </span>
          <span
            v-if="entry.models.length === 0"
            class="text-xs italic text-gray-400"
          >
            {{ t('admin.channels.form.noModels') }}
          </span>
        </div>

        <span v-if="sale.prices" class="text-xs font-medium text-[var(--ritel-leaf-deep)]">
          {{ t('admin.channels.form.saleDiscount') }} ×{{ sale.prices.sale_discount.multiplier }}
        </span>
        <!-- Billing mode badge -->
        <span
          class="shrink-0 rounded-full bg-[var(--ritel-primary-container)] px-2 py-0.5 text-xs font-medium text-[var(--ritel-on-primary-container)]"
        >
          {{ billingModeLabel }}
        </span>
      </div>

      <!-- Expanded: show the label "Pricing Entry" or similar -->
      <div v-else class="flex-1 text-xs font-medium text-ink-muted">
        {{ t('admin.channels.form.pricingEntry') }}
      </div>

      </button>
      <!-- Remove button (always visible, stop propagation) -->
      <button :aria-label="t('consoleFields.remove')"
        type="button"
        @click.stop="emit('remove')"
        class="btn btn-ghost min-h-11 min-w-11 shrink-0 !px-2"
      >
        <Icon name="trash" size="sm" />
      </button>
    </div>

    <!-- Expandable content with transition -->
    <div
      class="collapsible-content" :inert="collapsed"
      :class="{ 'collapsible-content--collapsed': collapsed }"
    >
      <div class="collapsible-inner">
        <!-- Header: Models + Billing Mode -->
        <div class="mt-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-start">
          <div class="flex-1">
            <label class="text-xs font-medium text-ink-muted">
              {{ t('admin.channels.form.models') }} <span class="text-red-500">*</span>
            </label>
            <ModelTagInput
              :models="entry.models"
              :platform="props.platform"
              @update:models="onModelsUpdate($event)"
              :placeholder="t('admin.channels.form.modelsPlaceholder')"
              class="mt-1"
            />
          </div>
          <div class="w-full sm:w-40">
            <label :id="'field-' + fieldLabelScope + '-1'" class="text-xs font-medium text-ink-muted">
              {{ t('admin.channels.form.billingMode') }}
            </label>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-1'" :aria-label="t('admin.channels.form.billingMode')"
              :modelValue="entry.billing_mode"
              :disabled="saleEnabled"
              @update:modelValue="emit('update', {
                ...entry,
                billing_mode: $event as BillingMode,
                intervals: [],
                time_pricing: { ...entry.time_pricing, periods: [] },
              })"
              :options="billingModeOptions"
              class="mt-1"
            />
          </div>
        </div>

        <!-- Token mode -->
        <div v-if="entry.billing_mode === 'token'">
          <div v-if="enableSaleDiscount && platform === 'openai'" class="mt-3 space-y-2">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label class="flex min-h-11 items-center gap-2 text-sm font-medium text-ink md:min-h-8">
                <input type="checkbox" data-testid="sale-toggle" :checked="saleEnabled"
                  @change="emit('update', { ...entry, sale_multiplier: ($event.target as HTMLInputElement).checked ? '' : null })" />
                {{ t('admin.channels.form.saleDiscount') }}
              </label>
              <label v-if="saleEnabled" class="flex items-center gap-2 text-xs text-ink-muted">
                {{ t('admin.channels.form.saleMultiplier') }}
                <input type="number" step="0.0001" min="0.0001" max="0.9999" required placeholder="0.6"
                  class="input w-28 text-sm" data-testid="sale-multiplier" :value="entry.sale_multiplier"
                  :aria-invalid="sale.error === 'admin.channels.form.saleMultiplierError'"
                  @input="emit('update', { ...entry, sale_multiplier: ($event.target as HTMLInputElement).value })" />
              </label>
            </div>
            <p v-if="saleEnabled" class="text-xs text-ink-muted">{{ t('admin.channels.form.saleHelp') }}</p>
            <p v-if="sale.error" role="alert" class="text-xs text-[var(--ritel-danger)]">{{ t(sale.error) }}</p>
            <button v-if="saleEnabled && hasOtherSalePrices(entry)" type="button" data-testid="clear-non-text-prices"
              class="theme-action-link min-h-11 text-xs md:min-h-8"
              @click="clearNonTextPrices">
              {{ t('admin.channels.form.clearNonTextPrices') }}
            </button>
          </div>
          <!-- Default prices (fallback when no interval matches) -->
          <label class="mt-3 block text-xs font-medium text-ink-muted">
            {{ t(saleEnabled ? 'admin.channels.form.saleOriginal' : 'admin.channels.form.defaultPrices') }}
            <span class="ml-1 font-normal text-gray-400">$/MTok</span>
          </label>
          <div class="pricing-default-grid mt-1 grid gap-2">
            <div>
              <label :id="'field-' + fieldLabelScope + '-2'" class="text-xs text-gray-400">{{ t('admin.channels.form.inputPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-2'" :value="entry.input_price" @input="emitField('input_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" v-bind="textPriceAttrs" />
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-3'" class="text-xs text-gray-400">{{ t('admin.channels.form.outputPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-3'" :value="entry.output_price" @input="emitField('output_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" v-bind="textPriceAttrs" />
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-4'" class="text-xs text-gray-400">{{ t(props.platform === 'openai' ? 'admin.channels.form.cacheWrite30mPrice' : 'admin.channels.form.cacheWrite5mPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-4'" :value="entry.cache_write_price" @input="emitField('cache_write_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" v-bind="textPriceAttrs" />
            </div>
            <div v-if="props.platform !== 'openai'">
              <label :id="'field-' + fieldLabelScope + '-5'" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheWrite1hPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-5'" :value="entry.cache_write_1h_price" @input="emitField('cache_write_1h_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.pricePlaceholder')" />
            </div>
            <div v-if="props.platform === 'openai'">
              <label :for="'cache-12h-' + fieldLabelScope" class="text-xs text-gray-400" :title="saleEnabled ? undefined : t('admin.channels.form.cacheWrite12hHint')">{{ t('admin.channels.form.cacheWrite12hPrice') }}</label>
              <NewFeatureBadge v-if="noticeUserId != null" :notice-id="NEW_FEATURE_NOTICES.openaiCacheWriteTTL12h" :user-id="noticeUserId" />
              <input :id="'cache-12h-' + fieldLabelScope" data-testid="cache-write-12h-price" :value="entry.cache_write_12h_price" @input="emitField('cache_write_12h_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" v-bind="textPriceAttrs" />
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-6'" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheReadPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-6'" :value="entry.cache_read_price" @input="emitField('cache_read_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" v-bind="textPriceAttrs" />
            </div>
            <div v-if="!saleEnabled || entry.image_input_price != null">
              <label :id="'field-' + fieldLabelScope + '-7'" class="text-xs text-gray-400">{{ t('admin.channels.form.imageInputPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-7'" :value="entry.image_input_price" @input="emitField('image_input_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.pricePlaceholder')" />
            </div>
            <div v-if="!saleEnabled || entry.image_output_price != null">
              <label :id="'field-' + fieldLabelScope + '-8'" class="text-xs text-gray-400">{{ t('admin.channels.form.imageTokenPrice') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-8'" :value="entry.image_output_price" @input="emitField('image_output_price', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.pricePlaceholder')" />
            </div>
          </div>

          <div v-if="sale.prices" aria-live="polite" class="mt-3 rounded-[18px] bg-[var(--ritel-leaf-container)] p-3 text-[var(--ritel-on-leaf-container)]" data-testid="sale-preview">
            <p class="text-xs font-medium">
              {{ t('admin.channels.form.saleEffective', { percent: Math.round((1 - sale.prices.sale_discount.multiplier) * 10000) / 100 }) }} · $/MTok
            </p>
            <dl class="pricing-default-grid mt-2 grid gap-2">
              <div v-for="(label, field) in salePriceLabels" :key="field">
                <dt class="text-xs opacity-80">{{ t(`admin.channels.form.${label}`) }}</dt>
                <dd class="text-sm font-semibold tabular-nums" :data-sale-price="field">{{ salePricePerMillion(sale.prices[field]) }}</dd>
              </div>
            </dl>
          </div>

          <div v-if="hideTokenIntervals && props.platform === 'openai'" class="mt-3 max-w-xl">
            <label class="text-xs text-ink-muted">
              {{ t('imageUsage.minimumLabel') }}
              <NewFeatureBadge v-if="noticeUserId != null" :notice-id="NEW_FEATURE_NOTICES.imageUsageBilling" :user-id="noticeUserId" />
            </label>
            <input :value="entry.image_minimum_charge" @input="emitField('image_minimum_charge', ($event.target as HTMLInputElement).value)"
              type="number" min="0" max="1000" step="0.00000001" class="input mt-1 text-sm" />
            <p class="mt-1 text-xs text-gray-500">{{ t('imageUsage.minimumHelp') }}</p>
          </div>

          <div v-if="enableTierMultipliers" class="mt-3 grid max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label :id="'field-' + fieldLabelScope + '-9'" class="text-xs text-gray-400">{{ t('admin.channels.form.fastMultiplier') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-9'" :value="entry.fast_multiplier" @input="emitField('fast_multiplier', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0.000001" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.multiplierPlaceholder')" />
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-10'" class="text-xs text-gray-400">{{ t('admin.channels.form.flexMultiplier') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-10'" :value="entry.flex_multiplier" @input="emitField('flex_multiplier', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0.000001" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.multiplierPlaceholder')" />
            </div>
            <div v-if="props.platform === 'openai'">
              <label class="text-xs text-gray-400">{{ t('admin.channels.form.ultrafastMultiplier') }} <NewFeatureBadge v-if="noticeUserId != null" :notice-id="NEW_FEATURE_NOTICES.channelUltrafastPricing" :user-id="noticeUserId" /></label>
              <input :value="entry.ultrafast_multiplier" @input="emitField('ultrafast_multiplier', ($event.target as HTMLInputElement).value)"
                type="number" step="any" min="0.000001" class="input mt-0.5 text-sm" :placeholder="t('admin.channels.form.multiplierPlaceholder')" />
            </div>
          </div>

          <!-- Channel token intervals; the group long-context toggle controls whether tiers apply. -->
          <div v-if="!hideTokenIntervals && (!saleEnabled || entry.intervals.length)" class="mt-3">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium text-ink-muted">
                {{ t('admin.channels.form.intervals') }}
                <span class="ml-1 font-normal text-gray-400">(min, max]</span>
              </label>
              <button type="button" @click="addInterval" class="text-xs text-primary-600 hover:text-primary-700">
                + {{ t('admin.channels.form.addInterval') }}
              </button>
            </div>
            <div v-if="entry.intervals && entry.intervals.length > 0" class="mt-2 space-y-2">
              <IntervalRow :notice-user-id="noticeUserId"
                v-for="(iv, idx) in entry.intervals"
                :key="idx"
                :interval="iv"
                :platform="props.platform"
                :mode="entry.billing_mode"
                :enable-multipliers="enableTierMultipliers"
                @update="updateInterval(idx, $event)"
                @remove="removeInterval(idx)"
              />
            </div>
          </div>

          <TimePricingSection
            v-if="enableTimePricing"
            :model-value="entry.time_pricing"
            @update:model-value="emit('update', { ...entry, time_pricing: $event })"
          />
        </div>

        <!-- Per-request mode -->
        <div v-else-if="entry.billing_mode === 'per_request'">
          <!-- Default per-request price -->
          <label class="mt-3 block text-xs font-medium text-ink-muted">
            {{ t('admin.channels.form.defaultPerRequestPrice') }}
            <span class="ml-1 font-normal text-gray-400">$</span>
          </label>
          <div class="mt-1 w-full sm:w-48">
            <label class="block min-w-0">
              <span class="mb-1 block text-2xs text-gray-600 dark:text-gray-300">{{ t('admin.channels.form.pricePlaceholder') }}</span>
              <input :value="entry.per_request_price" @input="emitField('per_request_price', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0" class="input text-sm" :placeholder="t('admin.channels.form.pricePlaceholder')" />
            </label>
          </div>

          <!-- Tiers -->
          <div class="mt-3 flex items-center justify-between">
            <label class="text-xs font-medium text-ink-muted">
              {{ t('admin.channels.form.requestTiers') }}
            </label>
            <button type="button" @click="addInterval" class="text-xs text-primary-600 hover:text-primary-700">
              + {{ t('admin.channels.form.addTier') }}
            </button>
          </div>
          <div v-if="entry.intervals && entry.intervals.length > 0" class="mt-2 space-y-2">
            <IntervalRow :notice-user-id="noticeUserId"
              v-for="(iv, idx) in entry.intervals"
              :key="idx"
              :interval="iv"
              :mode="entry.billing_mode"
              @update="updateInterval(idx, $event)"
              @remove="removeInterval(idx)"
            />
          </div>
          <div v-else class="mt-2 rounded border border-dashed border-gray-300 p-3 text-center text-xs text-gray-400 dark:border-dark-500">
            {{ t('admin.channels.form.noTiersYet') }}
          </div>
        </div>

        <!-- Image/video mode -->
        <div v-else-if="entry.billing_mode === 'image' || entry.billing_mode === 'video'">
          <!-- Default image price (per-request, same as per_request mode) -->
          <label class="mt-3 block text-xs font-medium text-ink-muted">
            {{ entry.billing_mode === 'video' ? t('admin.channels.form.defaultVideoPrice') : t('admin.channels.form.defaultImagePrice') }}
            <span class="ml-1 font-normal text-gray-400">$</span>
          </label>
          <div class="mt-1 w-full sm:w-48">
            <label class="block min-w-0">
              <span class="mb-1 block text-2xs text-gray-600 dark:text-gray-300">{{ t('admin.channels.form.pricePlaceholder') }}</span>
              <input :value="entry.per_request_price" @input="emitField('per_request_price', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0" class="input text-sm" :placeholder="t('admin.channels.form.pricePlaceholder')" />
            </label>
          </div>

          <!-- Image tiers -->
          <div class="mt-3 flex items-center justify-between">
            <label class="text-xs font-medium text-ink-muted">
              {{ entry.billing_mode === 'video' ? t('admin.channels.form.videoTiers') : t('admin.channels.form.imageTiers') }}
              <NewFeatureBadge v-if="entry.billing_mode === 'image'" :notice-id="NEW_FEATURE_NOTICES.geminiImage8kPricing" :user-id="noticeUserId" />
            </label>
            <button type="button" @click="addMediaTier" class="text-xs text-primary-600 hover:text-primary-700">
              + {{ t('admin.channels.form.addTier') }}
            </button>
          </div>
          <div v-if="entry.intervals && entry.intervals.length > 0" class="mt-2 space-y-2">
            <IntervalRow :notice-user-id="noticeUserId"
              v-for="(iv, idx) in entry.intervals"
              :key="idx"
              :interval="iv"
              :mode="entry.billing_mode"
              @update="updateInterval(idx, $event)"
              @remove="removeInterval(idx)"
            />
          </div>
        </div>

        <div class="mt-3 pt-3" data-testid="reasoning-effort-multipliers">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-medium text-ink-muted">
              {{ t('admin.channels.form.reasoningEffortMultipliers') }}
            </label>
            <button
              v-if="Object.keys(entry.reasoning_effort_multipliers || {}).length"
              type="button"
              class="text-xs text-gray-500 hover:text-red-500"
              @click="emit('update', { ...entry, reasoning_effort_multipliers: null })"
            >
              {{ t('admin.channels.form.clearReasoningEffortMultipliers') }}
            </button>
          </div>
          <p class="mt-1 text-xs text-gray-400">{{ t('admin.channels.form.reasoningEffortMultipliersHint') }}</p>
          <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <label v-for="effort in REASONING_EFFORT_LEVELS" :key="effort" class="text-xs text-ink-muted">
              {{ effort }}
              <input
                :value="entry.reasoning_effort_multipliers?.[effort]"
                :aria-label="t('admin.channels.form.reasoningEffortMultiplierLabel', { effort })"
                :aria-invalid="!isValidPositiveMultiplier(entry.reasoning_effort_multipliers?.[effort])"
                :data-reasoning-effort="effort"
                @input="updateReasoningEffortMultiplier(effort, ($event.target as HTMLInputElement).value)"
                type="number"
                step="any"
                min="0"
                class="input mt-0.5 text-sm"
                :placeholder="t('admin.channels.form.reasoningEffortMultiplierDefault')"
              />
            </label>
          </div>
          <p v-if="reasoningEffortMultiplierError" role="alert" class="mt-1 text-xs text-red-500">
            {{ reasoningEffortMultiplierError }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import IntervalRow from './IntervalRow.vue'
import ModelTagInput from './ModelTagInput.vue'
import TimePricingSection from './TimePricingSection.vue'
import type { PricingFormEntry, IntervalFormEntry } from './types'
import { hasOtherSalePrices, saleDiscountPreview, salePriceLabels, salePricePerMillion } from './channelPricingForm'
import { perTokenToMTok, getPlatformTagClass, isValidPositiveMultiplier, validateReasoningEffortMultipliers } from './types'
import { REASONING_EFFORT_LEVELS, type ReasoningEffortLevel } from '@/constants/channel'
import type { BillingMode } from '@/api/admin/channels'
import channelsAPI from '@/api/admin/channels'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  noticeUserId?: number | null
  entry: PricingFormEntry
  platform?: string
  hideTokenIntervals?: boolean
  enableTimePricing?: boolean
  enableTierMultipliers?: boolean
  enableSaleDiscount?: boolean
}>(), {
  hideTokenIntervals: false,
  enableTimePricing: false,
  enableTierMultipliers: false,
  enableSaleDiscount: false,
})

const emit = defineEmits<{
  update: [entry: PricingFormEntry]
  remove: []
}>()

// Collapse state: entries with existing models default to collapsed
const collapsed = ref(props.entry.models.length > 0)

const saleEnabled = computed(() => props.enableSaleDiscount && props.platform === 'openai' && props.entry.sale_multiplier != null)
const sale = computed(() => saleDiscountPreview(props.entry, props.platform ?? ''))
const textPriceAttrs = computed(() => ({
  placeholder: t(saleEnabled.value ? 'common.required' : 'admin.channels.form.pricePlaceholder'),
  'aria-required': saleEnabled.value || undefined,
}))

const billingModeOptions = computed(() => [
  { value: 'token', label: t('admin.channels.billingMode.token') },
  { value: 'per_request', label: t('admin.channels.billingMode.perRequest') },
  { value: 'image', label: t('admin.channels.billingMode.image') },
  { value: 'video', label: t('admin.channels.billingMode.video') }
])

const billingModeLabel = computed(() => {
  const opt = billingModeOptions.value.find(o => o.value === props.entry.billing_mode)
  return opt ? opt.label : props.entry.billing_mode
})

const reasoningEffortMultiplierError = computed(() =>
  validateReasoningEffortMultipliers(props.entry.reasoning_effort_multipliers, t)
)

function updateReasoningEffortMultiplier(effort: ReasoningEffortLevel, value: string) {
  const multipliers = { ...props.entry.reasoning_effort_multipliers }
  if (value === '') delete multipliers[effort]
  else multipliers[effort] = value
  emit('update', {
    ...props.entry,
    reasoning_effort_multipliers: Object.keys(multipliers).length ? multipliers : null,
  })
}

function emitField(field: keyof PricingFormEntry, value: string) {
  emit('update', { ...props.entry, [field]: value === '' ? null : value })
}

function clearNonTextPrices() {
  // The image minimum belongs to group pricing and is never a channel file field.
  const { image_minimum_charge: _minimum, ...entry } = props.entry
  emit('update', { ...entry, cache_write_1h_price: null, image_input_price: null, image_output_price: null, per_request_price: null })
}

function addInterval() {
  const intervals = [...(props.entry.intervals || [])]
  intervals.push({
    min_tokens: 0, max_tokens: null, tier_label: '',
    input_price: null, output_price: null, cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null, per_request_price: null,
    input_multiplier: null, output_multiplier: null,
    cache_write_multiplier: null, cache_read_multiplier: null,
    sort_order: intervals.length
  })
  emit('update', { ...props.entry, intervals })
}

function addMediaTier() {
  const intervals = [...(props.entry.intervals || [])]
  const labels = props.entry.billing_mode === 'video'
    ? ['480p', '720p', '1080p']
    : ['1K', '2K', '4K', '8K', 'HD']
  intervals.push({
    min_tokens: 0, max_tokens: null, tier_label: labels[intervals.length] || '',
    input_price: null, output_price: null, cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null, per_request_price: null,
    input_multiplier: null, output_multiplier: null,
    cache_write_multiplier: null, cache_read_multiplier: null,
    sort_order: intervals.length
  })
  emit('update', { ...props.entry, intervals })
}

function updateInterval(idx: number, updated: IntervalFormEntry) {
  const intervals = [...(props.entry.intervals || [])]
  intervals[idx] = updated
  emit('update', { ...props.entry, intervals })
}

function removeInterval(idx: number) {
  const intervals = [...(props.entry.intervals || [])]
  intervals.splice(idx, 1)
  emit('update', { ...props.entry, intervals })
}

function hasTextPrices(entry: PricingFormEntry) {
  return entry.input_price != null || entry.output_price != null || entry.cache_write_price != null ||
    entry.cache_write_1h_price != null || entry.cache_write_12h_price != null || entry.cache_read_price != null
}

async function onModelsUpdate(newModels: string[]) {
  const oldModels = props.entry.models
  emit('update', { ...props.entry, models: newModels })

  // 仅在「空条目首次加入单个模型」时自动填充默认价：
  // 条目已有模型时（即使价格留空、按各模型的官方默认价回退）追加模型不应改写整条价格，
  // 一次加入多个模型也不应把第一个模型的价格套用到整条，否则条目内所有模型都会被静默改价。
  const addedModels = newModels.filter(m => !oldModels.includes(m))
  if (oldModels.length !== 0 || addedModels.length !== 1) return

  if (hasTextPrices(props.entry)) return

  // 查询第一个新增模型的默认价格
  try {
    const result = await channelsAPI.getModelDefaultPricing(addedModels[0])
    // A slow catalog response must not overwrite a price typed while it was in flight.
    if (props.enableSaleDiscount && (props.entry.models.length !== 1 || props.entry.models[0] !== addedModels[0] ||
        hasTextPrices(props.entry) || hasOtherSalePrices(props.entry))) return
    if (result.found) {
      emit('update', {
        ...props.entry,
        models: newModels,
        input_price: perTokenToMTok(result.input_price ?? null),
        output_price: perTokenToMTok(result.output_price ?? null),
        cache_write_price: perTokenToMTok(result.cache_write_price ?? null),
        cache_write_1h_price: perTokenToMTok(result.cache_write_1h_price ?? null),
        cache_write_12h_price: perTokenToMTok(result.cache_write_12h_price ?? null),
        cache_read_price: perTokenToMTok(result.cache_read_price ?? null),
        image_input_price: perTokenToMTok(result.image_input_price ?? null),
        image_output_price: perTokenToMTok(result.image_output_price ?? null),
        reasoning_effort_multipliers: props.entry.reasoning_effort_multipliers ?? result.reasoning_effort_multipliers ?? null,
      })
    }
  } catch {
    // 查询失败不影响用户操作
  }
}
</script>

<style scoped>
.pricing-default-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
}

.collapsible-content {
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows var(--ritel-move-def);
}

@media (prefers-reduced-motion: reduce) {
  .collapsible-content { transition: none; }
}

.collapsible-content--collapsed {
  grid-template-rows: 0fr;
}

.collapsible-inner {
  overflow: hidden;
}
</style>
