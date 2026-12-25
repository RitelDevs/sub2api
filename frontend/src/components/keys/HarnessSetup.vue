<template>
  <section class="connection" data-testid="dsh-guide">
    <div class="command-row">
      <Icon name="terminal" aria-hidden="true" /><code>{{ command }}</code>
      <button type="button" class="btn btn-secondary btn-sm" @click="clipboardCopy(command)">{{ kc.copyCommand }}</button>
    </div>
    <div class="setup-path">
      <span v-for="step in ['Settings', 'Models', 'Add model provider', 'Custom model API']" :key="step">
        <Icon v-if="step !== 'Settings'" name="chevronRight" size="sm" aria-hidden="true" />{{ step }}
      </span>
    </div>
    <dl class="segmented">
      <div class="segmented-row flex-wrap gap-2"><dt class="font-medium">Provider ID</dt><dd class="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]"><code>ritel</code></dd></div>
      <div class="segmented-row flex-wrap gap-2"><dt class="font-medium">{{ kc.configUrl }}</dt><dd class="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]"><code>{{ endpoint }}</code></dd>
        <button type="button" class="btn btn-secondary btn-sm" @click="clipboardCopy(endpoint)">{{ kc.copyUrl }}</button>
      </div>
      <div class="segmented-row flex-wrap gap-2"><dt class="font-medium">API</dt><dd class="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">{{ protocol }}</dd>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('copy-key')">{{ kc.copySecret }}</button>
      </div>
    </dl>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span>{{ kc.dshModels }}</span>
      <a href="https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/providers.md" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.officialGuide }} <Icon name="externalLink" size="sm" aria-hidden="true" /></a>
    </div>
  </section>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useKeyConnectionCopy } from './keyConnectionCopy'

defineProps<{ endpoint: string; protocol: string }>()
defineEmits<{ 'copy-key': [] }>()
const kc = useKeyConnectionCopy()
const { copyToClipboard: clipboardCopy } = useClipboard()
const command = 'npx @deepseek-ai/dsh web'
</script>

<style scoped>
.command-row, .setup-path, .setup-path span { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.command-row { padding: 14px 18px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); }
.command-row code { min-width: 0; flex: 1 1 200px; overflow-wrap: anywhere; }
.setup-path { padding: 10px; font-weight: 600; }
</style>
