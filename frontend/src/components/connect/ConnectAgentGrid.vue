<template>
  <ul class="agent-grid" :class="{ compact }" data-testid="connect-agent-grid">
    <li v-for="id in items" :key="id" :data-selected="modelValue === id">
      <button type="button" :class="compact ? 'chip' : 'tool-choice'" :aria-pressed="modelValue === id"
        :data-testid="`connect-agent-card-${id}`" @click="emit('select', id)">
        <SetupToolIcon v-if="isSetupTool(id)" :tool="id" />
        <CcsAppIcon v-else :app="id" />
        <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <strong>{{ clientName(id) }}</strong>
          <StatusBadge v-if="id === 'magpie'" status="recommended" tone="primary" :label="t('connectHub.recommended')" />
        </span>
        <Icon v-if="modelValue === id" class="ml-auto shrink-0" name="check" size="sm" :stroke-width="3" aria-hidden="true" />
      </button>
      <a v-if="isSetupTool(id)" :href="downloadUrl(id)" target="_blank" rel="noopener noreferrer"
        :aria-label="t('connectHub.downloadTool', { tool: clientName(id) })" class="btn btn-ghost btn-sm">
        <Icon name="download" size="sm" aria-hidden="true" />
        <span class="download-label">{{ t('connectHub.download') }}</span>
      </a>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { clientName, isSetupTool, type ConnectClient } from '@/data/connectHub'
import { setupDownload, type SetupTool } from '@/data/setupTools'
import StatusBadge from '@/components/common/StatusBadge.vue'
import CcsAppIcon from '@/components/keys/CcsAppIcon.vue'
import SetupToolIcon from '@/components/keys/SetupToolIcon.vue'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ items: ConnectClient[]; modelValue?: ConnectClient; compact?: boolean }>()
const emit = defineEmits<{ select: [client: ConnectClient] }>()
const { t, locale } = useI18n()
const downloadUrl = (tool: SetupTool) => setupDownload(tool, locale.value || 'en')
</script>

<style scoped>
.agent-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 10px; }
.agent-grid li { display: flex; align-items: center; min-width: 0; }
.agent-grid button { flex: 1; min-width: 0; height: 100%; text-align: left; white-space: normal; overflow-wrap: anywhere; }
.agent-grid:not(.compact) li { container-type: inline-size; padding-right: 12px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); transition: background-color var(--ritel-duration-fx); }
.agent-grid:not(.compact) li[data-selected='true'] { color: var(--ritel-on-blue-container); background: var(--ritel-blue-container); }
.tool-choice { display: flex; align-items: center; gap: 12px; min-height: 88px; padding: 14px 16px; border-radius: inherit; font-size: 1.125rem; }
.tool-choice .tool-icon { width: 48px; height: 48px; }
.agent-grid a { min-width: 44px; min-height: 44px; }
@container (max-width: 390px) {
  .download-label { display: none; }
}
.compact { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.compact strong { font-weight: 500; }
@media (hover: hover) {
  .agent-grid li[data-selected='false']:has(.tool-choice:hover) { background: var(--ritel-surface-3); }
}
@media (max-width: 959px) {
  .compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 767px) {
  .agent-grid { gap: 6px; }
  .agent-grid:not(.compact) li { padding-right: 6px; border-radius: var(--ritel-radius-control); }
  .tool-choice { min-height: 62px; padding: 8px 12px; gap: 8px; font-size: 1rem; }
  .tool-choice .tool-icon { width: 40px; height: 40px; }
  .compact button { padding: 6px 10px; }
}
</style>
