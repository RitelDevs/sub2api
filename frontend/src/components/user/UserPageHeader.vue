<template>
  <header class="flex flex-wrap items-start justify-between gap-4" :class="flush ? '' : 'mb-5'">
    <div class="min-w-0">
      <h1 class="text-2xl font-semibold text-ink-strong">{{ title }}</h1>
      <p v-if="description" class="mt-1 text-sm text-ink-muted">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
<script setup lang="ts">
defineProps<{ title: string; description?: string; flush?: boolean }>()
</script>
