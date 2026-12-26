<template>
  <div class="space-y-4">
    <OpenAIProtocolMode v-model="compact" kind="compact" />
    <div v-if="editing" class="rounded-[18px] bg-surface-2 px-3 py-2 text-xs text-ink-muted">
      <span class="font-medium">{{ t(status) }}</span>
      <span v-if="extra?.openai_compact_checked_at" class="ml-2 text-ink-muted">
        {{ t('admin.accounts.openai.compactLastChecked') }}: {{ formatDateTime(new Date(String(extra.openai_compact_checked_at))) }}
      </span>
    </div>
    <details :open="mappings.length > 0">
      <summary class="font-medium">{{ t('admin.accounts.openai.compactModelMapping') }}</summary>
      <p class="input-hint mb-3">{{ t('admin.accounts.openai.compactModelMappingDesc') }}</p>
      <ModelMappingEditor v-model="mappings" short-labels />
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpenAICompactMode } from '@/types'
import type { ModelMappingEntry } from '@/composables/useModelWhitelist'
import { formatDateTime } from '@/utils/format'
import ModelMappingEditor from './ModelMappingEditor.vue'
import OpenAIProtocolMode from './OpenAIProtocolMode.vue'

const props = defineProps<{ editing?: boolean; extra?: Record<string, unknown> | null }>()
const compact = defineModel<OpenAICompactMode>({ required: true })
const mappings = defineModel<ModelMappingEntry[]>('mappings', { required: true })
const { t } = useI18n()
// 显示上次保存和探测的结果，不能用还未提交的选择替换它。
const status = computed(() => {
  const mode = props.extra?.openai_compact_mode
  if (mode === 'force_on') return 'admin.accounts.openai.compactSupported'
  if (mode === 'force_off') return 'admin.accounts.openai.compactUnsupported'
  const supported = props.extra?.openai_compact_supported
  if (typeof supported !== 'boolean') return 'admin.accounts.openai.compactAuto'
  return supported ? 'admin.accounts.openai.compactSupported' : 'admin.accounts.openai.compactUnsupported'
})
</script>
