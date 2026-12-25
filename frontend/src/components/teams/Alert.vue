<template>
  <div class="team-alert" :data-tone="color || 'info'" :role="color === 'error' ? 'alert' : 'status'">
    <Icon v-if="icon" :name="icon" class="mt-1 shrink-0" />
    <div class="min-w-0 flex-1 break-words">
      <p v-if="title" class="font-semibold">{{ title }}</p>
      <p v-if="description">{{ description }}</p>
      <slot />
      <div v-if="$slots.actions" class="mt-3 flex flex-wrap gap-2"><slot name="actions" /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from './Icon.vue'
defineProps<{ title?: string; description?: string; color?: string; variant?: string; icon?: string }>()
</script>

<style scoped>
.team-alert { display: flex; gap: 12px; padding: 16px 20px; border-radius: 22px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); font-size: .9375rem; }
.team-alert[data-tone='success'] { background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.team-alert[data-tone='warning'] { background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.team-alert[data-tone='error'] { background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
</style>
