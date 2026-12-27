<template>
  <template v-if="type !== 'apikey'">
    <div>
      <AccountOptionToggle v-model="codex.cliOnly" label-key="admin.accounts.openai.codexCLIOnly" />
      <AccountOptionToggle v-if="codex.cliOnly" v-model="codex.allowAppServer"
        class="mt-4 pl-4" label-key="admin.accounts.openai.codexCLIOnlyAppServer" />
    </div>
    <slot name="tickets" />
    <AccountOptionToggle v-model="codex.compression" label-key="admin.accounts.openai.codexRequestCompression"
      :test-id="`${scope}-codex-request-compression-toggle`">
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.codexRequestCompression" :user-id="auth.user?.id" />
    </AccountOptionToggle>
  </template>
  <CodexVideoReadSettings v-if="video" v-model:mode="codex.video" v-model:audio="codex.audio"
    :scope="scope" :user-id="auth.user?.id" :api-key="type === 'apikey'" />
  <div v-if="type === 'oauth'" class="flex flex-wrap items-center justify-between gap-4">
    <div class="min-w-0 flex-1 basis-56">
      <label :for="id" class="input-label mb-0">{{ t('admin.accounts.openai.codexFingerprintMode') }}</label>
      <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.codexFingerprintModeDesc') }}</p>
    </div>
    <select :id="id" v-model="codex.fingerprint" class="input sm:w-52" :data-testid="`${scope}-codex-fingerprint-mode-select`">
      <option v-for="mode in fingerprintModes" :key="mode" :value="mode">{{ t(fingerprintLabels[mode]) }}</option>
    </select>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import type { AccountType } from '@/types'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AccountOptionToggle from './AccountOptionToggle.vue'
import CodexVideoReadSettings from './CodexVideoReadSettings.vue'
import { fingerprintModes, fingerprintLabels, type OpenAISettings } from './openaiAccountSettings'

defineProps<{ scope: 'create' | 'edit'; type: AccountType; video: boolean }>()
const codex = defineModel<OpenAISettings['codex']>({ required: true })
const { t } = useI18n()
const auth = useAuthStore()
const id = useId()
</script>
