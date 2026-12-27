<template>
  <component :is="as" class="brand-shape" :data-tone="tone" :style="{ width: length, height: length, clipPath: `var(--ritel-shape-${shape})` }">
    <slot />
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BrandShapeName, BrandTone } from '@/brand/shapes'

const props = withDefaults(defineProps<{
  shape?: BrandShapeName
  tone?: BrandTone | 'dot' | 'solid'
  size?: number | string
  as?: string
}>(), { shape: 'cookie9', tone: 'primary', size: 40, as: 'span' })
const length = computed(() => typeof props.size === 'number' ? `${props.size}px` : props.size)
</script>

<style scoped>
[data-tone='primary'] { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
[data-tone='orange'] { background: var(--ritel-orange-mid); color: var(--ritel-on-orange-container); }
[data-tone='blue'] { background: var(--ritel-blue-mid); color: var(--ritel-on-blue-container); }
[data-tone='violet'] { background: var(--ritel-violet-mid); color: var(--ritel-on-violet-container); }
[data-tone='leaf'] { background: var(--ritel-leaf-mid); color: var(--ritel-on-leaf-container); }
[data-tone='gold'] { background: var(--ritel-gold-mid); color: var(--ritel-on-gold-container); }
[data-tone='teal'] { background: var(--ritel-teal-mid); color: var(--ritel-on-teal-container); }
[data-tone='rose'] { background: var(--ritel-rose-mid); color: var(--ritel-on-rose-container); }
[data-tone='indigo'] { background: var(--ritel-indigo-mid); color: var(--ritel-on-indigo-container); }
[data-tone='neutral'] { background: var(--ritel-surface-4); color: var(--ritel-fg); }
[data-tone='dot'] { background: var(--ritel-dot); color: #2d2123; }
[data-tone='solid'] { background: var(--ritel-primary); color: var(--ritel-on-primary); }
</style>
