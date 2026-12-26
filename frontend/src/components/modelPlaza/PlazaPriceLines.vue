<template>
  <span v-if="!price?.lines.length" class="text-ink-muted">—</span>
  <span v-for="(line, index) in price?.lines" :key="index" class="block">
    <span class="price-value">{{ line.value }}</span>
    <span v-if="price?.suffix" class="price-note">{{ t(price.suffix) }}</span>
    <span v-if="line.qualifier" class="price-note">{{ qualifier(line.qualifier) }}</span>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { CatalogPrice } from './plazaCatalog'

const props = defineProps<{ price?: CatalogPrice }>()
const { t } = useI18n()
function qualifier(value: string) {
  let label = value
  if (props.price?.label === 'modelPlaza.catalog.cacheWrite') {
    const key = value.endsWith('h') ? 'modelPlaza.catalog.hours' : 'modelPlaza.catalog.minutes'
    label = t(key, { count: value.slice(0, -1) })
  }
  return t('modelPlaza.catalog.duration', { label })
}
</script>

<style scoped>
.price-value { font-weight: 600; font-variant-numeric: tabular-nums; }
.price-note { margin-left: 4px; color: var(--ritel-muted); font-size: .8125rem; overflow-wrap: anywhere; }
</style>
