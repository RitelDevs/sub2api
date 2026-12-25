<template>
  <div class="space-y-3">
    <div :class="bulkId ? 'space-y-3' : 'flex flex-wrap items-center justify-between gap-3'">
      <div class="min-w-0 flex-1 basis-56">
        <div class="flex flex-wrap items-center gap-2">
          <label v-if="bulkId" :id="labelId" class="input-label mb-0 flex min-w-0 flex-1 items-center justify-between gap-3">
            {{ field.label }}
            <input :id="`${bulkId}-enabled`" v-model="enabled" type="checkbox" :aria-controls="bodyId" />
          </label>
          <p v-else :id="labelId" class="input-label mb-0">{{ field.label }}</p>
          <NewFeatureBadge v-if="kind === 'responses' && userId != null"
            :notice-id="NEW_FEATURE_NOTICES.openaiFollowInbound" :user-id="userId" />
        </div>
        <p v-show="!bulkId || enabled" :id="`${labelId}-hint`" class="mt-1 text-sm text-ink-muted">{{ field.description }}</p>
        <p v-if="wsHint" v-show="!bulkId || enabled" class="mt-1 text-sm text-ink-muted">{{ wsHint }}</p>
      </div>
      <div v-show="!bulkId || enabled" :id="bodyId" :class="!bulkId && ['w-full min-w-0', kind === 'responses' ? 'sm:w-64' : 'sm:w-56']">
        <Select
          v-if="kind === 'ws'" v-model="mode" :options="field.options" :disabled="disabled"
          :aria-labelledby="labelId" :aria-label="field.label" :aria-describedby="`${labelId}-hint`"
          :data-testid="testId"
        >
          <template #option="{ option, selected }">
            <span class="min-w-0 break-words">
              <span :class="selected && 'font-semibold'">{{ option.label }}</span>
              <span v-if="option.hint" class="mt-1 block text-sm font-normal">{{ option.hint }}</span>
            </span>
          </template>
        </Select>
        <select
          v-else v-model="mode" class="input" :disabled="disabled" :aria-labelledby="labelId"
          :aria-describedby="`${labelId}-hint`" :data-testid="testId"
        >
          <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </div>
    </div>
    <p v-if="unavailable" class="badge-warning mt-2 rounded-[18px] px-3 py-2 text-sm"
      :data-testid="`${bulkId || 'openai-responses-mode'}-not-applicable`">
      {{ t('admin.accounts.openai.responsesModeTextDisabledHint') }}
    </p>
    <p v-else-if="kind === 'responses' && mode === 'follow_inbound' && !disabled" class="input-hint">
      {{ t('admin.accounts.openai.responsesFollowInboundHint') }}
    </p>
    <slot v-else />
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { OpenAICompactMode, OpenAIResponsesMode } from '@/types'
import {
  OPENAI_WS_MODE_CTX_POOL, OPENAI_WS_MODE_OFF, OPENAI_WS_MODE_PASSTHROUGH, OPENAI_WS_MODE_HTTP_BRIDGE,
  normalizeOpenAIWSMode, resolveOpenAIWSModeHintKey, type OpenAIWSMode
} from '@/utils/openaiWsMode'

const props = defineProps<{
  kind: 'ws' | 'responses' | 'compact'
  bulkId?: string
  userId?: number
  selectTestId?: string
  unavailable?: boolean
}>()
const mode = defineModel<OpenAIWSMode | OpenAICompactMode | OpenAIResponsesMode>({ required: true })
const enabled = defineModel<boolean>('enabled')
const { t } = useI18n()
const id = useId()
const labelId = computed(() => `${props.bulkId || id}-label`)
const bodyId = computed(() => props.kind === 'responses' ? `${props.bulkId || id}-body` : props.bulkId || id)
const testId = computed(() => {
  if (props.bulkId) return `${props.bulkId}-select`
  return props.kind === 'responses' ? 'openai-responses-mode-select' : props.selectTestId
})
const disabled = computed(() => !!props.unavailable || (!!props.bulkId && !enabled.value))
function hintFor(mode: OpenAIWSMode) {
  const key = resolveOpenAIWSModeHintKey(mode)
  return key && t(key)
}
const wsHint = computed(() => props.kind === 'ws' && hintFor(normalizeOpenAIWSMode(mode.value) ?? OPENAI_WS_MODE_OFF))
const field = computed(() => {
  if (props.kind === 'ws') return {
    label: t('admin.accounts.openai.wsMode'),
    description: t('admin.accounts.openai.wsModeDesc'),
    options: ([
      { value: OPENAI_WS_MODE_OFF, label: t('admin.accounts.openai.wsModeOff') },
      { value: OPENAI_WS_MODE_CTX_POOL, label: t('admin.accounts.openai.wsModeCtxPool') },
      { value: OPENAI_WS_MODE_PASSTHROUGH, label: t('admin.accounts.openai.wsModePassthrough') },
      { value: OPENAI_WS_MODE_HTTP_BRIDGE, label: t('admin.accounts.openai.wsModeHttpBridge') }
    ] as const).map(option => ({ ...option, hint: hintFor(option.value) }))
  }
  if (props.kind === 'compact') return {
    label: t('admin.accounts.openai.compactMode'),
    description: t('admin.accounts.openai.compactModeDesc'),
    options: [
      { value: 'auto', label: t('admin.accounts.openai.compactModeAuto') },
      { value: 'force_on', label: t('admin.accounts.openai.compactModeForceOn') },
      { value: 'force_off', label: t('admin.accounts.openai.compactModeForceOff') }
    ]
  }
  return {
    label: t('admin.accounts.openai.responsesMode'),
    description: t('admin.accounts.openai.responsesModeDesc'),
    options: [
      { value: 'auto', label: t('admin.accounts.openai.responsesModeAuto') },
      { value: 'follow_inbound', label: t('admin.accounts.openai.responsesModeFollowInbound') },
      { value: 'force_responses', label: t('admin.accounts.openai.responsesModeForceResponses') },
      { value: 'force_chat_completions', label: t('admin.accounts.openai.responsesModeForceChatCompletions') }
    ]
  }
})
</script>
