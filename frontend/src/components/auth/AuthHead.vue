<template>
  <header class="mb-6 [overflow-wrap:anywhere]">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading variant="auth" as="h1">{{ title }}</AppHeading>
      <slot name="action" />
    </div>
    <p v-if="$slots.default" class="auth-lead"><slot /></p>
  </header>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'

defineProps<{ title: string }>()
</script>

<style scoped>
.auth-lead { margin-top: 10px; color: var(--ritel-muted); overflow-wrap: anywhere; }
.auth-lead :slotted(a) { display: inline-flex; align-items: center; min-height: 44px; margin-block: -10px; color: var(--ritel-primary); font-weight: 650; }
.auth-lead :slotted(strong) { color: var(--ritel-fg); font-weight: 600; }
</style>
