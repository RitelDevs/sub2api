<template>
  <div>
    <AccountOptionToggle v-model="routing.passthrough" label-key="admin.accounts.openai.oauthPassthrough"
      :test-id="`${scope}-openai-passthrough-toggle`" />
    <label v-if="routing.passthrough" class="mt-3 flex items-start gap-2">
      <input v-model="routing.filter" type="checkbox" :data-testid="`${scope}-openai-passthrough-model-filter`" class="mt-1" />
      <span class="text-sm">
        {{ t('admin.accounts.openai.passthroughModelFilter') }}
        <NewFeatureBadge v-if="auth.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.passthroughModelFilter" :user-id="auth.user.id" />
        <span class="mt-1 block text-xs text-ink-muted">{{ t('admin.accounts.openai.passthroughModelFilterDesc') }}</span>
      </span>
    </label>
  </div>
  <OpenAIRequestTimezoneField v-model="routing.timezone" />
  <AccountOptionToggle v-if="type === 'oauth'" v-model="routing.flatten" label-key="admin.accounts.openai.flattenNamespaces"
    :test-id="`${scope}-openai-flatten-namespaces-toggle`" />
  <OpenAIProtocolMode v-model="ws[type === 'apikey' ? 'apikey' : 'oauth']" kind="ws"
    :data-testid="scope === 'create' ? 'create-openai-ws-mode' : undefined"
    :select-test-id="scope === 'edit' ? 'edit-openai-ws-mode-select' : undefined" />
  <AccountOptionToggle v-if="type === 'oauth'" v-model="routing.accelerate" label-key="admin.accounts.openai.wsSseAcceleration"
    :test-id="scope === 'create' ? 'create-openai-ws-sse-acceleration' : 'openai-ws-sse-acceleration'" />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AccountType } from '@/types'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AccountOptionToggle from './AccountOptionToggle.vue'
import OpenAIRequestTimezoneField from './OpenAIRequestTimezoneField.vue'
import OpenAIProtocolMode from './OpenAIProtocolMode.vue'
import type { OpenAISettings } from './openaiAccountSettings'

defineProps<{ scope: 'create' | 'edit'; type: AccountType }>()
const routing = defineModel<OpenAISettings['routing']>({ required: true })
const ws = defineModel<OpenAISettings['protocol']['ws']>('ws', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
</script>
