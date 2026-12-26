<template>
  <details class="group rounded-[22px] bg-surface-2" :open="initiallyOpen">
    <summary class="flex items-center justify-between gap-3 rounded-[22px] px-4 py-3 font-medium">
      <span>{{ title }}</span>
      <span class="flex shrink-0 items-center gap-2">
        <span v-if="status" class="text-xs font-normal text-ink-muted">{{ status }}</span>
      </span>
    </summary>
    <div class="space-y-3 p-4"><slot /></div>
  </details>
</template>

<script setup lang="ts">

defineProps<{ title: string; status?: string; initiallyOpen?: boolean }>()
</script>
