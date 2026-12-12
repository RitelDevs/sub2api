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
    <span v-if="!compact" class="ritel-lockup-name">
      <span v-if="parts.brand" class="ritel-lockup-word ritel-brand-mark">{{ parts.brand }}</span>
      <span v-if="parts.suffix" class="ritel-lockup-suffix ritel-brand-suffix">{{ parts.suffix }}</span>
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { BRAND_LOGO, BRAND_NAME, splitBrandName } from '@/utils/branding'
import mark from '../../../public/brand/assets/ritel-r.svg?inline'
import darkMark from '../../../public/brand/assets/ritel-r-dark.svg?inline'

const props = defineProps<{ name?: string; logo?: string; compact?: boolean }>()
const label = computed(() => props.name?.trim() || BRAND_NAME)
const parts = computed(() => splitBrandName(label.value))
const brandMarks = [mark, darkMark, BRAND_LOGO, '/brand/ritel-r.svg', '/brand/assets/ritel-r-dark.svg', '/brand/ritel-r-dark.svg', '/ritel-r.svg']
const customLogo = computed(() => props.logo && !brandMarks.includes(props.logo) ? props.logo : '')
const failedLogo = ref('')
const markMask = `url("${mark}")`
</script>

<style scoped>
:where(.ritel-lockup) {
  display: inline-flex;
  container-type: inline-size;
  align-items: center;
  vertical-align: middle;
  width: 130px;
  max-width: 100%;
  min-width: 0;
  gap: 5%;
  color: inherit;
}
.ritel-lockup-icon {
  flex: none;
  width: 22%;
  aspect-ratio: 860 / 680;
  object-fit: contain;
}
.ritel-lockup-name {
  font: 400 min(20px, 16cqi)/1.2 var(--ritel-heading, Cinzel, Georgia, serif);
  font-synthesis: none;
  letter-spacing: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  width: 162px;
  gap: 4%;
}
.ritel-lockup-named .ritel-lockup-icon {
  width: 17%;
}
.ritel-lockup-named .ritel-lockup-name {
  font-size: min(20px, 12.8cqi);
}
.ritel-lockup-suffix {
  font-family: var(--ritel-display, 'Cormorant Garamond', Georgia, serif);
  font-size: 1.12em;
  font-weight: 600;
}
@media (forced-colors: active) {
  .ritel-lockup-shape {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
</style>
