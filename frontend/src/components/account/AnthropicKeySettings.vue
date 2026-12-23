<template>
  <AccountOptionToggle v-model="fields.passthrough" label-key="admin.accounts.anthropic.apiKeyPassthrough" />
  <AccountOptionToggle
    :model-value="fields.identity === 'strip'" label-key="admin.accounts.anthropic.stripClaudeCodeIdentity"
    @update:model-value="chooseIdentity($event ? 'strip' : 'default')"
  />
  <div>
    <AccountOptionToggle
      :model-value="fields.identity === 'mimic'" label-key="admin.accounts.anthropic.mimicClaudeCode"
      test-id="anthropic-mimic-claude-code-toggle" @update:model-value="chooseIdentity($event ? 'mimic' : 'default')"
    />
    <AccountOptionToggle
      v-if="fields.identity === 'mimic'" v-model="fields.deductTokens" class="mt-4"
      label-key="admin.accounts.anthropic.mimicClaudeCodeDeductTokens" test-id="anthropic-mimic-claude-code-deduct-tokens-toggle"
    />
  </div>
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="min-w-0 flex-1 basis-56">
      <p class="input-label mb-0">{{ t('admin.accounts.anthropic.apiKeyAuthScheme') }}</p>
      <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeDesc') }}</p>
    </div>
    <label class="block w-full min-w-0 sm:w-52">
      <span class="mb-1 block text-xs text-ink-muted">{{ t('consoleFields.authScheme') }}</span>
      <select v-model="fields.authScheme" class="input text-sm">
        <option value="x_api_key">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeXApiKey') }}</option>
        <option value="authorization_bearer">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeBearer') }}</option>
      </select>
    </label>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AccountOptionToggle from './AccountOptionToggle.vue'
import type { AnthropicKeyFields } from './accountApiKeyFields'

const { t } = useI18n()
const fields = defineModel<AnthropicKeyFields>({ required: true })
function chooseIdentity(identity: AnthropicKeyFields['identity']) {
  fields.value = { ...fields.value, identity, deductTokens: false }
}
</script>
