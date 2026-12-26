<template>
  <template v-for="kind in kinds" :key="kind">
    <section class="space-y-3">
      <AppHeading variant="minor" as="h4">{{ label(kind, 'title') }}</AppHeading>
      <p class="input-hint">{{ label(kind, 'description') }}</p>
      <template v-if="kind === 'image'">
        <SwitchField v-model="media.allow_image_generation" :label="label(kind, 'allowImageGeneration')" :data-testid="`${mode}-image-generation`" />
        <SwitchField v-if="media.allow_image_generation && ['openai', 'composite'].includes(platform)"
          v-model="media.image_count_billing" :label="label(kind, 'perImageBilling')" />
      </template>
      <SwitchField v-model="media[`${kind}_rate_independent`]" :label="label(kind, 'independentMultiplier')" :hint="label(kind, 'modeHint')" />
      <label v-if="media[`${kind}_rate_independent`]" class="block">
        <span class="input-label">{{ label(kind, `${kind}Multiplier`) }}</span>
        <input v-model.number="media[`${kind}_rate_multiplier`]" type="number" class="input" step="0.0001" min="0" placeholder="1" />
      </label>
      <div class="grid items-end gap-3" :class="kind === 'image' ? 'grid-cols-2 sm:grid-cols-4' : 'sm:grid-cols-3'">
        <div v-for="tier in mediaTierFields(platform, kind)" :key="tier.key" class="min-w-0">
          <div class="flex items-center gap-1">
            <label class="input-label" :for="`${scope}-${tier.key}`">{{ tier.label }} {{ kind === 'image' ? '($)' : '($/s)' }}</label>
            <NewFeatureBadge v-if="tier.key === 'image_price_8k' && userId != null" :notice-id="NEW_FEATURE_NOTICES.geminiImage8kPricing" :user-id="userId" />
          </div>
          <input :id="`${scope}-${tier.key}`" v-model.number="media.prices[tier.key]" type="number" min="0" step="0.001" class="input"
            :name="tier.key" :placeholder="tier.placeholder" />
        </div>
      </div>
      <div class="rounded-2xl bg-surface-2 p-3 text-sm" aria-live="polite">
        <p class="font-medium">{{ label(kind, 'finalPricePreview') }}</p>
        <dl class="mt-2 flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
          <div v-for="tier in previews[kind]" :key="tier.key" class="flex gap-2">
            <dt class="text-ink-muted">{{ tier.label }}</dt><dd>{{ tier.preview ?? label(kind, 'notConfigured') }}</dd>
          </div>
        </dl>
      </div>
      <template v-if="kind === 'image'">
        <template v-if="platform === 'gemini' && media.allow_image_generation">
          <SwitchField v-model="media.allow_batch_image_generation" :label="label(kind, 'allowBatchImageGeneration')" :hint="label(kind, 'batchSectionHint')" />
          <div v-if="media.allow_batch_image_generation" class="grid gap-3 sm:grid-cols-2">
            <label v-for="[field, key, placeholder] in batch" :key="field" class="min-w-0">
              <span class="input-label">{{ label(kind, key) }}</span>
              <input v-model.number="media[field]" type="number" min="0" step="0.0001" class="input" :placeholder="placeholder" />
            </label>
          </div>
        </template>
        <p v-else-if="platform !== 'gemini'" class="input-hint">{{ label(kind, 'batchGeminiOnlyHint') }}</p>
      </template>
      <details v-else :data-testid="`${mode}-grok-video-model-prices`">
        <summary class="text-sm font-medium">{{ label(kind, 'modelOverridesTitle') }}</summary>
        <p class="input-hint">{{ label(kind, 'modelOverridesDescription') }}</p>
        <fieldset v-for="family in videoModelPriceFamilyRows(media.video_model_prices)" :key="family.key" class="mt-3 min-w-0">
          <legend class="font-mono text-sm">{{ family.label }}</legend>
          <div class="grid gap-2 sm:grid-cols-3">
            <label v-for="resolution in grokVideoPriceResolutions" :key="resolution.key" class="min-w-0">
              <span class="input-label">{{ resolution.label }} ($/s)</span>
              <input v-model.number="media.video_model_prices[family.key][resolution.key]" type="number" step="0.001" min="0" class="input"
                :data-testid="`${mode}-grok-video-price-${family.key}-${resolution.key}`" />
            </label>
          </div>
        </fieldset>
      </details>
    </section>
  </template>
  <MiniMaxH3VideoPricing v-if="platform === 'minimax'" v-model="media.video_model_prices" :multiplier="rate" />
  <section v-if="platform === 'grok'" class="space-y-3">
    <AppHeading variant="minor" as="h4">{{ t('admin.groups.explicitPricing.title') }}</AppHeading>
    <p class="input-hint">{{ t('admin.groups.explicitPricing.description') }}</p>
    <div class="grid items-end gap-3 sm:grid-cols-2">
      <label v-for="[field, key, test] in grokPrices" :key="field" class="min-w-0">
        <span class="input-label">{{ t(`admin.groups.${key}`) }}</span>
        <input v-model.number="media.prices[field]" type="number" step="0.000001" min="0" class="input" :data-testid="`${mode}-${test}`"
          :placeholder="t(field === 'search_price_per_1k' ? 'admin.groups.explicitPricing.pricePlaceholder' : 'admin.groups.voicePricing.pricePlaceholder')" />
      </label>
    </div>
  </section>
  <section v-if="platform === 'openai'" class="space-y-3">
    <AppHeading variant="minor" as="h4">{{ t('admin.groups.webSearchPricing.title') }}</AppHeading>
    <label class="block">
      <span class="input-label">{{ t('admin.groups.webSearchPricing.pricePerCall') }}</span>
      <input v-model.number="media.prices.web_search_price_per_call" type="number" min="0" step="0.001" class="input" placeholder="0.01" />
      <span class="input-hint">{{ t('admin.groups.webSearchPricing.pricePerCallHint') }}</span>
    </label>
    <p class="rounded-2xl bg-surface-2 p-3 text-sm" aria-live="polite">
      {{ t('admin.groups.webSearchPricing.finalPricePreview', { price: previewPrice(media.prices.web_search_price_per_call, 0.01, rate) }) }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GroupPlatform } from '@/types'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import MiniMaxH3VideoPricing from '@/views/admin/MiniMaxH3VideoPricing.vue'
import { supportsImagePricingPlatform, supportsVideoPricingPlatform } from '@/views/admin/groupsImagePricing'
import { grokVideoPriceResolutions, videoModelPriceFamilyRows } from '@/views/admin/groupsVideoModelPricing'
import { grokPrices, mediaTierFields, normalizeImageOptions, previewPrice, previewTiers, type MediaPricing } from './mediaPricing'
import type { GroupMode } from './groupFormModel'
import SwitchField from '@/components/common/SwitchField.vue'

const media = defineModel<MediaPricing>({ required: true })
const props = defineProps<{ platform: GroupPlatform, rate: number, mode: GroupMode, userId?: number }>()
const scope = useId()
const { t } = useI18n()
const label = (kind: string, key: string) => t(`admin.groups.${kind}Pricing.${key}`)
const kinds = computed(() => (['image', 'video'] as const).filter(kind => kind === 'image'
  ? supportsImagePricingPlatform(props.platform) : supportsVideoPricingPlatform(props.platform)))
const previews = computed(() => ({
  image: previewTiers(media.value, props.platform, props.rate, 'image'),
  video: previewTiers(media.value, props.platform, props.rate, 'video'),
}))
const batch = [
  ['batch_image_discount_multiplier', 'batchDiscountMultiplier', '0.5'],
  ['batch_image_hold_multiplier', 'batchHoldMultiplier', '0.6'],
] as const
watch(() => [media.value.allow_image_generation, media.value.allow_batch_image_generation],
  () => normalizeImageOptions(media.value, props.platform))
</script>
