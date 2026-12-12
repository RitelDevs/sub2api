<template>
  <header class="workbench-heading">
    <div class="workbench-titles">
      <AppHeading :id="id" as="h1" variant="page" class="workbench-title">{{ title }}</AppHeading>
      <div v-if="$slots.summary" class="workbench-summary"><slot name="summary" /></div>
    </div>
    <div v-if="$slots.actions" class="workbench-actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'

defineProps<{ title: string; id?: string }>()
</script>

<style scoped>
.workbench-heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px 24px;
  margin-block: 0 clamp(22px, 3vw, 40px);
}
.workbench-titles { min-width: 0; }
.workbench-title.ritel-type {
  margin: 0;
  color: var(--console-text);
  font-family: var(--ritel-display, Georgia, serif);
  font-size: clamp(36px, 3.6vw, 54px);
  line-height: 1.16;
  letter-spacing: -.025em;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.workbench-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-top: 8px;
  color: var(--console-muted);
  font: 400 .875rem/1.55 var(--console-font);
  font-variant-numeric: lining-nums tabular-nums;
}
.workbench-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
@media (max-width: 640px) {
  .workbench-heading { gap: 12px 16px; margin-bottom: 22px; }
  .workbench-summary { margin-top: 4px; }
}
</style>
