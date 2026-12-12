<template>
  <span
    class="ritel-lockup"
    :class="{ 'ritel-lockup-compact': compact, 'ritel-lockup-named': !compact && parts.suffix }"
    role="img"
    :aria-label="label"
  >
    <img
      v-if="customLogo && customLogo !== failedLogo"
      :key="customLogo"
      class="ritel-lockup-icon"
      :src="customLogo"
      alt=""
      @error="failedLogo = customLogo"
    />
    <span v-else class="ritel-lockup-icon ritel-lockup-shape" :style="{ '--lockup-mask': markMask }" />
    <template v-if="!compact">
      <span v-if="parts.brand" class="ritel-lockup-word ritel-lockup-shape" :style="{ '--lockup-mask': wordMask }" />
      <span v-if="parts.suffix" class="ritel-lockup-suffix">{{ parts.suffix.trim() }}</span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { BRAND_LOGO, BRAND_NAME, splitBrandName } from '@/utils/branding'
import mark from '../../../public/brand/assets/ritel-r.svg?inline'
import darkMark from '../../../public/brand/assets/ritel-r-dark.svg?inline'
import wordmark from '../../../public/brand/assets/ritel-wordmark-cinzel.svg?inline'

const props = defineProps<{ name?: string; logo?: string; compact?: boolean }>()
const label = computed(() => props.name?.trim() || BRAND_NAME)
const parts = computed(() => splitBrandName(label.value))
const brandMarks = [mark, darkMark, BRAND_LOGO, '/brand/ritel-r.svg', '/brand/assets/ritel-r-dark.svg', '/brand/ritel-r-dark.svg', '/ritel-r.svg']
const customLogo = computed(() => props.logo && !brandMarks.includes(props.logo) ? props.logo : '')
const failedLogo = ref('')
const markMask = `url("${mark}")`
const wordMask = `url("${wordmark}")`
</script>

<style scoped>
:where(.ritel-lockup) {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  width: 130px;
  max-width: 100%;
  min-width: 0;
  gap: 6%;
  color: inherit;
}
.ritel-lockup-icon {
  flex: none;
  width: 22%;
  aspect-ratio: 860 / 680;
  object-fit: contain;
}
.ritel-lockup-word {
  width: 72%;
  aspect-ratio: 3665 / 860;
}
.ritel-lockup-shape {
  background: currentColor;
  -webkit-mask: var(--lockup-mask) center / contain no-repeat;
  mask: var(--lockup-mask) center / contain no-repeat;
}
:where(.ritel-lockup-compact) {
  width: 26px;
}
.ritel-lockup-compact .ritel-lockup-icon {
  width: 100%;
}
.ritel-lockup-named {
  width: auto;
  gap: 7px;
}
.ritel-lockup-named .ritel-lockup-icon {
  width: 25px;
}
.ritel-lockup-named .ritel-lockup-word {
  width: 84px;
  flex: none;
}
.ritel-lockup-suffix {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (forced-colors: active) {
  .ritel-lockup-shape {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
</style>
