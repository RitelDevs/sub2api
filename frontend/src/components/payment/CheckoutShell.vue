<template>
  <main class="shell">
    <div class="open-page">
      <header class="shell-top">
        <slot name="back" />
        <BrandLogo class="ml-auto" :height="30" />
      </header>
      <slot />
    </div>
  </main>
</template>

<script setup lang="ts">
import BrandLogo from '@/components/brand/BrandLogo.vue'
</script>

<style scoped>
.shell { min-height: 100svh; padding: 32px 16px 64px; }
.shell > div { width: 100%; max-width: 580px; margin-inline: auto; }
.shell-top { display: flex; flex-wrap: wrap; min-height: 48px; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 6px; }
@media (max-width: 639px) { .shell { padding: 14px 12px 40px; } }
</style>
