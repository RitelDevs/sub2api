<template>
  <ul class="agent-grid" :class="{ compact }" :style="{ '--clients': items.length }" data-testid="connect-agent-grid">
    <li v-for="id in items" :key="id">
      <button type="button" class="connect-agent-card" :aria-pressed="modelValue === id" :data-testid="`connect-agent-card-${id}`"
        @click="emit('select', id)">
        <span class="agent-icon" aria-hidden="true">
          <Icon v-if="id === 'ccswitch'" name="sync" size="lg" />
          <CcsAppIcon v-else :app="id" />
        </span>
        <strong>{{ clientName(id) }}</strong>
        <Icon v-if="modelValue === id" class="chosen" name="check" size="sm" :stroke-width="3" aria-hidden="true" />
      </button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { clientName, type ConnectClient } from '@/data/connectHub'
import CcsAppIcon from '@/components/keys/CcsAppIcon.vue'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ items: ConnectClient[]; modelValue?: ConnectClient; compact?: boolean }>()
const emit = defineEmits<{ select: [client: ConnectClient] }>()
</script>

<style scoped>
.agent-grid { display: grid; grid-template-columns: repeat(var(--clients), minmax(0, 1fr)); gap: 8px; }
.connect-agent-card { position: relative; display: flex; width: 100%; height: 100%; min-height: 144px; flex-direction: column; justify-content: center; align-items: center; gap: 14px; padding: 20px 12px; background: var(--ritel-surface-2); border-radius: var(--ritel-radius-menu); transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.agent-icon { display: grid; place-items: center; width: 52px; height: 52px; flex: none; border-radius: 50%; background: var(--ritel-bg); color: var(--ritel-fg); }
.agent-icon :deep(.ccs-app-glyph) { transform: scale(1.8); }
.connect-agent-card strong { font-size: 1.125rem; font-weight: 600; overflow-wrap: anywhere; }
.connect-agent-card:hover { background: var(--ritel-surface-3); }
.connect-agent-card[aria-pressed='true'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.connect-agent-card:active { border-radius: 12px; }
.chosen { position: absolute; top: 14px; right: 14px; }
.compact { grid-template-columns: repeat(auto-fit, minmax(min(100%, 195px), 1fr)); gap: 4px; }
.compact .connect-agent-card { flex-direction: row; min-height: 60px; padding: 8px 14px; gap: 10px; border-radius: var(--ritel-radius-control); justify-content: flex-start; text-align: left; }
.compact strong { font-size: 1rem; }
.compact .agent-icon { width: 32px; height: 32px; }
.compact :deep(.ccs-app-glyph) { transform: none; }
.compact .chosen { position: static; margin-left: auto; flex: none; }
@media (max-width: 767px) {
  .agent-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .connect-agent-card { min-height: 110px; gap: 10px; padding: 14px 4px; border-radius: var(--ritel-radius-tile); }
  .connect-agent-card strong { font-size: 1rem; }
  .agent-icon { width: 44px; height: 44px; }
  .agent-icon :deep(.ccs-app-glyph) { transform: scale(1.5); }
  .agent-grid:not(.compact) li:nth-child(3):last-child { grid-column: span 2; }
  .picked .connect-agent-card { min-height: 60px; flex-direction: row; gap: 6px; padding: 6px; border-radius: var(--ritel-radius-control); }
  .picked .agent-icon { width: 30px; height: 30px; }
  .picked .agent-icon :deep(.ccs-app-glyph) { transform: none; }
  .picked strong { font-size: .9375rem; }
  .picked .chosen { top: 3px; right: 4px; width: 14px; }
  .compact .connect-agent-card { padding-inline: 8px; gap: 6px; }
  .compact strong { font-size: .9375rem; }
  .compact :deep(.ccs-app-glyph) { transform: none; }
}
</style>
