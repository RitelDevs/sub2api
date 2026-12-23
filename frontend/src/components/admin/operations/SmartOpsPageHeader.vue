<template>
  <header class="workspace-page-header" data-testid="smart-ops-page-header">
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <slot name="icon" />
      <AppHeading as="h1" variant="page">{{ title }}</AppHeading>
      <slot name="badges" />
    </div>
    <div v-if="$slots.actions" class="workspace-header-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'

// Only for views which explicitly disable AppLayout's page title.
defineProps<{ title: string; description?: string }>()
</script>
