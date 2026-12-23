<template>
  <header class="public-header">
    <router-link to="/home" class="public-logo"><BrandLogo mark="api" :height="42" /></router-link>
    <nav v-if="$slots.default" class="public-nav"><slot /></nav>
    <div class="public-tools"><ThemeSwitcher /><LocaleSwitcher /><slot name="action" /></div>
  </header>
</template>

<script setup lang="ts">
import BrandLogo from '@/components/brand/BrandLogo.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
</script>

<style scoped>
.public-header { display: flex; width: 100%; max-width: 1600px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin: 0 auto; padding: 14px 24px; }
.public-logo { display: block; width: 176px; flex: none; }
.public-logo :deep(img) { max-width: 100%; height: auto; }
.public-nav { display: flex; gap: 2px; padding: 6px; border-radius: 30px; background: var(--ritel-surface-1); }
.public-nav :slotted(a) { display: inline-flex; min-height: 40px; align-items: center; padding: 0 20px; border-radius: 22px; font-weight: 500; white-space: nowrap; transition: background-color var(--ritel-duration-fx); }
.public-nav :slotted(a:hover), .public-nav :slotted(a[aria-current='page']) { background: var(--ritel-surface-3); }
.public-tools { display: flex; align-items: center; gap: 8px; }
@media (max-width: 860px) {
  .public-header { padding: 12px 14px; }
  .public-logo { width: auto; flex: 1 1 110px; max-width: 164px; }
  .public-tools { gap: 4px; }
  .public-tools :deep(:is(.theme-switcher-trigger, .locale-trigger)) { width: 44px; min-width: 44px; height: 44px; padding: 0; }
  .public-tools :slotted(.btn) { padding: 8px 16px; min-height: 44px; }
  .public-header { column-gap: 8px; }
  .public-nav { order: 3; width: 100%; overflow-x: auto; }
  .public-nav :slotted(a) { flex: 1 0 auto; justify-content: center; }
}
</style>
