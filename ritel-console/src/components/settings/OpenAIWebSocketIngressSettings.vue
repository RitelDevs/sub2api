<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { OpenAIWebSocketIngressMode } from '@/api/admin/settings'

const mode = defineModel<OpenAIWebSocketIngressMode>({ required: true })
defineProps<{ dirty: boolean; saving: boolean; feedback?: 'saved' | 'mismatch' | 'saveFailed' }>()
defineEmits<{ save: [] }>()
const { t } = useI18n()
const prefix = 'admin.settings.openaiWebSocketIngress'
const options = computed(() => (['auto', 'enabled', 'disabled'] as const).map(value => ({
  value, label: t(`${prefix}.modes.${value}.title`),
})))
</script>

<template>
  <div class="space-y-3" data-testid="openai-ws-ingress-settings">
    <SegmentedControl
      v-model="mode" :options="options" :label="t(`${prefix}.title`)" :disabled="saving"
      test-id-prefix="openai-ws-ingress-mode" aria-describedby="openai-ws-ingress-description"
    />
    <p id="openai-ws-ingress-description" class="input-hint">{{ t(`${prefix}.modes.${mode}.description`) }}</p>
    <div class="flex flex-wrap items-center justify-end gap-3">
      <span
        v-if="feedback && (feedback === 'saveFailed' || !dirty)" :role="feedback === 'saveFailed' ? 'alert' : 'status'"
        class="text-sm" :class="feedback === 'saved' ? 'text-ink-muted' : 'text-[var(--ritel-orange-deep)]'"
      >{{ t(`${prefix}.${feedback}`) }}</span>
      <button
        type="button" class="btn btn-tonal btn-sm" data-testid="openai-ws-ingress-save"
        :disabled="saving || !dirty" @click="$emit('save')"
      >{{ t(saving ? 'common.saving' : 'common.save') }}</button>
    </div>
  </div>
</template>
