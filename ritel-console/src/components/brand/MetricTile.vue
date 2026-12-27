<template>
  <component :is="to ? 'router-link' : 'div'" :to="to" class="metric-tile" :data-tone="tone" :data-pill="pill || undefined">
    <BrandShape :shape="shape" :tone="tone === 'neutral' ? 'primary' : tone" :size="76" class="metric-shape"><Icon :name="icon" size="lg" :stroke-width="2" /></BrandShape>
    <span class="metric-body">
      <span class="ritel-number-display metric-value" :title="title">{{ value }}</span>
      <span class="metric-label">{{ label }}</span>
      <span v-if="hint" class="metric-hint">{{ hint }}</span>
    </span>
  </component>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import type { BrandShapeName } from '@/brand/shapes'
import BrandShape from './BrandShape.vue'

withDefaults(defineProps<{
  label: string
  value: string
  title?: string
  hint?: string
  icon: InstanceType<typeof Icon>['$props']['name']
  shape?: BrandShapeName
  tone?: 'neutral' | 'primary' | 'orange' | 'blue' | 'violet' | 'leaf' | 'gold'
  pill?: boolean
  to?: RouteLocationRaw
}>(), { shape: 'cookie9', tone: 'neutral' })
</script>

<style scoped>
.metric-tile { display: flex; min-width: 0; min-height: 220px; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 26px 12px; border-radius: 36px; background: var(--ritel-surface-1); text-align: center; }
.metric-tile[data-tone='primary'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.metric-tile[data-tone='orange'] { background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.metric-tile[data-tone='blue'] { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.metric-tile[data-tone='violet'] { background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); }
.metric-tile[data-tone='leaf'] { background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.metric-tile[data-tone='gold'] { background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.metric-tile[data-pill] { border-radius: 130px; }
.metric-body { display: grid; max-width: 100%; min-width: 0; }
.metric-value { font-size: clamp(1.5rem, 2.4vw, 2.25rem); overflow-wrap: anywhere; }
.metric-hint { margin-top: 2px; font-size: .875rem; opacity: .8; }
@media (hover: hover) { a.metric-tile:hover .metric-shape { transform: rotate(24deg) scale(1.06); } }
@media (max-width: 767px) {
  .metric-tile { min-height: 0; flex-direction: row; justify-content: flex-start; gap: 16px; padding: 16px 20px; border-radius: 28px; text-align: left; }
  .metric-tile[data-pill] { border-radius: 54px; }
  .metric-shape { width: 56px !important; height: 56px !important; }
}
</style>
