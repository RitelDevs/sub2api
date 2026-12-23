<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'

const icons = {
  keys: 'key',
  protocols: 'cube',
  records: 'shield',
  visibility: 'globe',
  services: 'server',
  rewards: 'gift',
  identity: 'users',
  network: 'shield',
  signin: 'link',
  admin: 'key',
  route: 'server',
  limits: 'clock',
  policy: 'filter',
  probes: 'chart',
  clients: 'cube',
  forward: 'arrowsUpDown',
  bridge: 'globe',
  usage: 'document',
} as const
const props = defineProps<{ task: keyof typeof icons; failed?: boolean }>()
const { t } = useI18n()
const prefix = `admin.settings.taskGroups.${props.task}`
</script>

<template>
  <details class="settings-group" :data-task="task">
    <summary>
      <BrandShape class="task-mark" v-bind="markFor(task)" :size="38" aria-hidden="true">
        <Icon :name="icons[task]" size="md" />
      </BrandShape>
      <span class="task-brief min-w-0">
        <strong class="block font-semibold">{{ t(`${prefix}.title`) }}</strong>
        <span class="block text-sm text-ink-muted">{{ t(`${prefix}.hint`) }}</span>
        <span v-if="failed" class="text-sm text-[var(--ritel-danger)]">{{ t('admin.settings.failedToLoad') }}</span>
      </span>
    </summary>
    <div class="task-content"><slot /></div>
  </details>
</template>

<style scoped>
.settings-group { min-width: 0; }
.settings-group > summary {
  gap: 16px; padding: 16px 20px; background: var(--ritel-surface-1);
  border-radius: var(--ritel-radius-menu); line-height: 1.5;
  transition: background-color var(--ritel-move-fast);
}
.settings-group > summary:hover { background: var(--ritel-surface-2); }
.settings-group[open] > summary { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.settings-group[open] > summary .text-ink-muted { color: inherit; }
.task-mark { display: grid; place-items: center; flex-shrink: 0; }
.task-content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 8px; }
@media (min-width: 960px) {
  .settings-group > summary { padding-block: 11px; }
  .task-brief { display: grid; grid-template-columns: minmax(12rem, 0.55fr) minmax(0, 1.45fr); align-items: center; gap: 4px 16px; flex: 1; }
  .task-brief > span + span { grid-column: 2; }
}
@media (max-width: 600px) {
  .settings-group > summary { gap: 12px; padding: 14px; }
}
</style>
