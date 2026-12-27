<template>
  <div class="grid grid-cols-1 gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div v-if="performanceEnabled" ref="tablist" role="tablist" :aria-label="entry.name" class="button-group">
        <button
          v-for="tab in tabs" :id="tabId(tab)" :key="tab" type="button" role="tab" :data-plaza-tab="tab"
          :aria-selected="active === tab" :tabindex="active === tab ? 0 : -1" :aria-controls="panelId(tab)"
          @click="select(tab)" @keydown="navigate"
        >{{ label(tab) }}</button>
      </div>
      <span class="inline-flex min-w-0 flex-wrap items-center gap-2 text-ink-muted">
        <PlazaModelIcon :platform="entry.platform" :icon="model.profile?.icon" size="md" />
        {{ inline ? platformLabel(entry.platform) : modelProvider(model) }} · {{ t('modelPlaza.catalog.offers', { count: entry.offers.length }) }}
        <code v-if="inline || model.profile?.display_name" class="min-w-0 text-sm [overflow-wrap:anywhere]">{{ entry.name }}</code>
        <ModelCopyButton :name="entry.name" />
      </span>
    </div>
    <PlazaModelProfile :profile="model.profile" />
    <div
      v-for="tab in tabs" :id="panelId(tab)" :key="tab" :hidden="active !== tab"
      :role="performanceEnabled ? 'tabpanel' : undefined" :aria-labelledby="performanceEnabled ? tabId(tab) : undefined"
    >
      <!-- Mount each pane only on its first visit. Keep its chart choices until close. -->
      <PlazaPriceComparison
        v-if="tab === 'prices' && (active === tab || visitedBoth)"
        :offers="offers" :price-display="priceDisplay" :token-unit="tokenUnit"
      />
      <div v-else-if="tab === 'status' && (active === tab || visitedBoth)" class="grid min-w-0 grid-cols-1 gap-3">
        <PlazaGroupSection v-for="{ group, model } in offers" :key="group.id" status-only :group="{ ...group, models: [model] }" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ModelCopyButton from './ModelCopyButton.vue'
import PlazaModelIcon from './PlazaModelIcon.vue'
import PlazaModelProfile from './PlazaModelProfile.vue'
import type { PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { platformLabel } from '@/utils/platformColors'
import { modelProvider, type CatalogEntry } from './plazaCatalog'
import PlazaPriceComparison from './PlazaPriceComparison.vue'
import PlazaGroupSection from './PlazaGroupSection.vue'

const props = defineProps<{
  entry: CatalogEntry
  inline?: boolean
  initialGroup?: number
  priceDisplay?: PlazaPriceDisplay
  tokenUnit: '1K' | '1M'
  performanceEnabled?: boolean
}>()
type Tab = 'prices' | 'status'
const { t } = useI18n()
const model = computed(() => props.entry.offers[0].model)
const id = useId()
const tablist = ref<HTMLElement>()
const tabId = (tab: Tab) => `plaza-tab-${id}-${tab}`
const panelId = (tab: Tab) => `plaza-panel-${id}-${tab}`
const label = (tab: Tab) => tab === 'prices' ? t('modelPlaza.catalog.modelPrices') : t('modelPlaza.performance.title')
const tabs = computed<Tab[]>(() => props.performanceEnabled ? ['prices', 'status'] : ['prices'])
const active = ref<Tab>(props.performanceEnabled && props.initialGroup != null ? 'status' : 'prices')
const visitedBoth = ref(false)
const offers = computed(() => {
  const list = props.entry.offers
  if (props.initialGroup == null) return list
  return [...list].sort((a, b) => Number(b.group.id === props.initialGroup) - Number(a.group.id === props.initialGroup))
})

watch(() => props.performanceEnabled, enabled => {
  if (!enabled) {
    active.value = 'prices'
    visitedBoth.value = false
  }
})

function select(tab: Tab) {
  if (tab === active.value) return
  visitedBoth.value = true
  active.value = tab
}

function navigate(event: KeyboardEvent) {
  let next: Tab
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      next = active.value === 'prices' ? 'status' : 'prices'
      break
    case 'Home': next = 'prices'; break
    case 'End': next = 'status'; break
    default: return
  }
  event.preventDefault()
  select(next)
  tablist.value?.querySelector<HTMLButtonElement>(`[data-plaza-tab="${next}"]`)?.focus()
}
</script>

<style scoped>
@media (max-width: 480px) {
  .button-group { width: 100%; }
  .button-group > button { min-width: 0; flex: 1 1 0; padding-inline: 8px; white-space: normal; }
}
</style>
