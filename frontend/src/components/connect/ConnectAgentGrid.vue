<template>
  <ul class="agent-grid" data-testid="connect-agent-grid">
    <li v-for="item in items" :key="item.id">
      <button type="button" class="connect-agent-card" :aria-pressed="modelValue === item.id" :data-testid="`connect-agent-card-${item.id}`"
        @click="emit('update:modelValue', item.id)">{{ item.name }}</button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { ConnectClient } from '@/data/connectHub'
defineProps<{ items: { id: ConnectClient; name: string }[]; modelValue: ConnectClient }>()
const emit = defineEmits<{ (event: 'update:modelValue', client: ConnectClient): void }>()
</script>

<style scoped>
.agent-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px; }
.connect-agent-card { width: 100%; min-height: 84px; padding: 14px 12px; border-radius: 14px; background: var(--ritel-surface-2); font-size: 1.0625rem; font-weight: 600; transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.connect-agent-card:hover { border-radius: 26px; background: var(--ritel-surface-3); }
.connect-agent-card[aria-pressed='true'] { border-radius: 42px; background: var(--ritel-primary); color: var(--ritel-on-primary); }
@media (max-width: 767px) { .agent-grid { grid-template-columns: 1fr 1fr; } .connect-agent-card { min-height: 64px; } }
</style>
