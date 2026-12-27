<template>
  <BrandShape :shape="mark.shape" :tone="mark.tone" :size="size" class="shrink-0 font-heading font-semibold" aria-hidden="true">{{ [...(alt || 'U')][0].toUpperCase() }}</BrandShape>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
const props = withDefaults(defineProps<{ alt?: string; size?: number }>(), { size: 40 })
const mark = computed(() => markFor(props.alt || 'U'))
</script>
