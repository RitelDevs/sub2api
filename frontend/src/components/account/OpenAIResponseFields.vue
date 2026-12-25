<template>
  <div class="space-y-4">
    <OpenAIProtocolMode v-model="protocol.responses" kind="responses" :user-id="auth.user?.id"
      :unavailable="!protocol.capabilities.includes('chat_completions')">
      <div v-if="editing" class="rounded-[18px] bg-surface-2 px-3 py-2 text-sm text-ink-muted">
        <span class="font-medium">{{ t(status) }}</span>
      </div>
    </OpenAIProtocolMode>
    <OpenAIAzureResponseHeaders v-model="protocol.azureHeaders" :user-id="auth.user?.id" />
    <OpenAIEndpointCapabilities v-model="protocol.capabilities" v-model:responses="protocol.responses"
      :user-id="auth.user?.id" :responses-supported="supported" />
  </div>
  <AccountOptionToggle v-model="backfill" label-key="admin.accounts.openai.imagesUrlToB64Json"
    test-id="openai-images-url-to-b64-json-toggle" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AccountOptionToggle from './AccountOptionToggle.vue'
import OpenAIAzureResponseHeaders from './OpenAIAzureResponseHeaders.vue'
import OpenAIEndpointCapabilities from './OpenAIEndpointCapabilities.vue'
import OpenAIProtocolMode from './OpenAIProtocolMode.vue'
import type { OpenAISettings } from './openaiAccountSettings'

const props = defineProps<{ editing?: boolean; supported?: unknown }>()
const protocol = defineModel<OpenAISettings['protocol']>({ required: true })
const backfill = defineModel<boolean>('backfill', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
const status = computed(() => {
  if (protocol.value.responses === 'force_responses') return 'admin.accounts.openai.responsesStatusForcedResponses'
  if (protocol.value.responses === 'force_chat_completions') return 'admin.accounts.openai.responsesStatusForcedChatCompletions'
  if (props.supported === true) return 'admin.accounts.openai.responsesStatusAutoSupported'
  if (props.supported === false) return 'admin.accounts.openai.responsesStatusAutoUnsupported'
  return 'admin.accounts.openai.responsesStatusAutoUnknown'
})
</script>
