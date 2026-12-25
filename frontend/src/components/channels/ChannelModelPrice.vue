<template>
  <div class="base-price">
    <span v-if="!prices.length" class="text-ink-muted">{{ t('availableChannels.noPricing') }}</span>
    <template v-else>
      <span v-if="context" class="context"><span class="sr-only">{{ t('modelPlaza.catalog.context') }} </span>{{ context }}</span>
      <span v-for="price in prices" :key="price.label" class="amount">
        <span v-if="!price.suffix" class="text-ink-muted">{{ t(price.label) }}</span>
        <PlazaPriceLines :price="price" />
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserSupportedModel } from '@/api/channels'
import PlazaPriceLines from '@/components/modelPlaza/PlazaPriceLines.vue'
import { previewPrices, summarizePricing, tierLabel, tokenIntervals } from '@/components/modelPlaza/plazaCatalog'

const props = defineProps<{ model: UserSupportedModel }>()
const { t } = useI18n()
// The channel API supplies base prices, not a personal quote. No group or FX is inferred.
const base = computed(() => {
  const { pricing } = props.model
  return {
    ...props.model, official_pricing: null,
    pricing: pricing?.billing_mode === 'image' && pricing.per_request_price == null
      ? { ...pricing, per_request_price: pricing.image_output_price } : pricing
  }
})
const context = computed(() => {
  if (base.value.pricing?.billing_mode !== 'token') return ''
  const [first] = tokenIntervals(base.value)
  return first ? tierLabel(first) : ''
})
const prices = computed(() => {
  const lines = summarizePricing(base.value, 1, 1_000_000)
  return previewPrices(base.value, lines, 1, 1_000_000).primary
})
</script>

<style scoped>
.base-price, .amount { display: flex; min-width: 0; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
.base-price { font-size: .9375rem; overflow-wrap: anywhere; }
.amount { min-width: min(100%, 7rem); gap: 2px 6px; }
.context { color: var(--ritel-muted); font-size: .875rem; }
@media (min-width: 1120px) {
  .base-price { justify-content: flex-end; }
}
@media (max-width: 1119px) {
  .context { order: 1; margin-left: auto; }
}
</style>
