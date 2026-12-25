<template>
  <div>
    <label v-if="bulk" :id="`${id}-label`" class="input-label flex items-center justify-between gap-3">
      {{ t('admin.accounts.openai.endpointCapabilities') }}
      <input :id="`${id}-enabled`" v-model="enabled" type="checkbox" :aria-controls="`${id}-body`" />
    </label>
    <p v-else :id="`${id}-label`" class="input-label">{{ t('admin.accounts.openai.endpointCapabilities') }}</p>
    <div v-show="!bulk || enabled" :id="`${id}-body`" class="choice-list" role="group" :aria-labelledby="`${id}-label`" :aria-describedby="`${id}-hint`">
      <div v-for="key in endpointCapabilities" :key="key" class="flex items-center gap-2 px-3">
        <label class="flex flex-1 items-center gap-3">
          <input
            v-model="selection" type="checkbox" :value="key" :disabled="bulk && !enabled"
            :data-testid="`${bulk ? 'bulk-edit-' : ''}openai-endpoint-capability-${key}`"
          />
          <span class="min-w-0 break-words">{{ labels[key] }}</span>
        </label>
        <NewFeatureBadge v-if="key === 'videos'" :notice-id="NEW_FEATURE_NOTICES.openaiVideos" :user-id="userId" />
      </div>
    </div>
    <p v-show="!bulk || enabled" :id="`${id}-hint`" class="input-hint">{{ t('admin.accounts.openai.endpointCapabilitiesDesc') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { OpenAIEndpointCapability, OpenAIResponsesMode } from '@/types'
import { endpointCapabilities, normalizeCapabilities } from './openaiProtocolFields'

const props = defineProps<{ bulk?: boolean; userId?: number; responsesSupported?: unknown }>()
const capabilities = defineModel<OpenAIEndpointCapability[]>({ required: true })
const responses = defineModel<OpenAIResponsesMode>('responses', { required: true })
const enabled = defineModel<boolean>('enabled')
const { t } = useI18n()
const id = props.bulk ? 'bulk-edit-openai-endpoint-capabilities' : useId()
const selection = computed({
  get: () => capabilities.value,
  set(values: OpenAIEndpointCapability[]) {
    // 拒绝取消最后一项，传回新数组让原生复选框恢复勾选。
    if (!values.length) {
      capabilities.value = [...capabilities.value]
      return
    }
    capabilities.value = normalizeCapabilities(values)
    if (!values.includes('chat_completions')) responses.value = 'auto'
  }
})
const textLabel = computed(() => {
  if (responses.value === 'follow_inbound') return t('admin.accounts.openai.responsesModeFollowInbound')
  if (responses.value === 'force_responses') return t('admin.accounts.openai.capabilityResponses')
  if (responses.value === 'force_chat_completions') return t('admin.accounts.openai.capabilityChatCompletions')
  if (props.responsesSupported === true) return t('admin.accounts.openai.capabilityResponsesAuto')
  if (props.responsesSupported === false) return t('admin.accounts.openai.capabilityChatCompletionsAuto')
  return t('admin.accounts.openai.capabilityTextAuto')
})
const labels = computed(() => ({
  chat_completions: textLabel.value,
  embeddings: t('admin.accounts.openai.capabilityEmbeddings'),
  seedance: 'Seedance (Ark)',
  videos: 'OpenAI Videos'
}))
</script>
