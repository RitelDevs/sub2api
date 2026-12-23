<template>
  <img :src="src" :alt="alt" :width="Math.round(height * ratio)" :height="height" class="brand-logo" draggable="false" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useTheme } from '@/composables/useTheme'

// 标志是画出来的图形，不能用字体重打。浅色底用 color，深色底用 reversed。
const files = {
  api: { path: 'api', ratio: 4719 / 1100, alt: 'API.ritel.si' },
  visora: { path: 'visora', ratio: 6011 / 1100, alt: 'Visora.ritel.si' },
  store: { path: 'store', ratio: 5482 / 1100, alt: 'Store.ritel.si' },
  wordmark: { path: 'wordmark', ratio: 2743 / 886, alt: 'ritel.si' },
  horizontal: { path: 'horizontal', ratio: 3679 / 886, alt: 'ritel.si' },
  symbol: { path: 'symbol', ratio: 12.5 / 15.5, alt: 'ritel.si' },
}
const props = withDefaults(defineProps<{ mark?: keyof typeof files; height?: number }>(), { mark: 'api', height: 42 })
const { resolvedTheme } = useTheme()
const ratio = computed(() => files[props.mark].ratio)
const alt = computed(() => files[props.mark].alt)
const src = computed(() => `/brand/logo/${files[props.mark].path}-${resolvedTheme.value === 'dark' ? 'reversed' : 'color'}.svg`)
</script>

<style scoped>
.brand-logo { flex: none; max-width: none; }
</style>
