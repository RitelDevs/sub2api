<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <span class="input-label mb-0">{{ t('admin.accounts.accountType') }}</span>
      <slot name="action" />
    </div>
    <SegmentedControl v-model="choice" class="types" :label="t('admin.accounts.accountType')"
      :options="options" data-testid="account-form-type">
      <template #default="{ option }">
        <span :data-testid="testId(option.value)">
          {{ option.label }}
          <span v-if="platform === 'antigravity'" class="block text-sm font-normal">{{ hintFor(option.value) }}</span>
        </span>
      </template>
    </SegmentedControl>
    <p v-if="platform !== 'antigravity'" class="input-hint" aria-live="polite">{{ hintFor(choice) }}</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'

export type AccountCategory = 'oauth-based' | 'apikey' | 'bedrock' | 'service_account'
type Choice = AccountCategory | 'two-fa' | 'bps-oauth' | 'upstream' | 'oauth'
const props = defineProps<{ platform: string }>()
const category = defineModel<AccountCategory>('category', { required: true })
const twoFA = defineModel<boolean>('twoFactor', { required: true })
const bps = defineModel<boolean>('bps', { required: true })
const antigravity = defineModel<'oauth' | 'upstream'>('antigravity', { required: true })
const { t } = useI18n()
const choice = computed<Choice>({
  get() {
    if (props.platform === 'antigravity') return antigravity.value
    if (props.platform === 'openai' && category.value === 'oauth-based') {
      if (twoFA.value) return 'two-fa'
      if (bps.value) return 'bps-oauth'
    }
    return category.value
  },
  set(value) {
    if (value === 'oauth' || value === 'upstream') {
      antigravity.value = value
      return
    }
    twoFA.value = value === 'two-fa'
    bps.value = value === 'bps-oauth'
    category.value = value === 'two-fa' || value === 'bps-oauth' ? 'oauth-based' : value
  }
})
function hintFor(value: Choice) { return options.value.find(item => item.value === value)?.hint }
function testId(value: Choice) {
  if (value === 'two-fa' || value === 'bps-oauth') return `openai-${value}`
  if (props.platform === 'grok' && value === 'apikey') return 'grok-account-type-api-key'
}
const option = (value: Choice, label: string, hint: string) => ({ value, label, hint: t(hint) })
const options = computed(() => {
  switch (props.platform) {
    case 'anthropic': return [
      option('oauth-based', t('admin.accounts.claudeCode'), 'admin.accounts.oauthSetupToken'),
      option('apikey', t('admin.accounts.claudeConsole'), 'admin.accounts.apiKey'),
      option('bedrock', t('admin.accounts.bedrockLabel'), 'admin.accounts.bedrockDesc'),
      option('service_account', t('admin.accounts.vertexLabel'), 'admin.accounts.vertexDesc')
    ]
    case 'openai': return [
      option('oauth-based', 'OAuth', 'admin.accounts.types.chatgptOauth'),
      option('apikey', 'API Key', 'admin.accounts.types.responsesApi'),
      option('two-fa', '2FA', 'openaiRelogin.twoFA.label'),
      option('bps-oauth', 'BPS OAuth', 'admin.accounts.oauth.openai.excelTypeDesc')
    ]
    case 'grok': return [
      option('oauth-based', 'OAuth', 'admin.accounts.types.grokOauth'),
      option('apikey', 'API Key', 'admin.accounts.types.responsesApi')
    ]
    case 'antigravity': return [
      option('oauth', 'OAuth', 'admin.accounts.types.antigravityOauth'),
      option('upstream', 'API Key', 'admin.accounts.types.antigravityApikey')
    ]
    case 'gemini': return [
      option('oauth-based', t('admin.accounts.gemini.accountType.oauthTitle'), 'admin.accounts.gemini.accountType.oauthDesc'),
      option('apikey', t('admin.accounts.gemini.accountType.apiKeyTitle'), 'admin.accounts.gemini.accountType.apiKeyDesc'),
      option('service_account', t('admin.accounts.vertexLabel'), 'admin.accounts.vertexGeminiDesc')
    ]
    default: return []
  }
})
</script>

<style scoped>
.types { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr)); }
.types :deep(button) { height: auto; min-height: 48px; padding: 10px; white-space: normal; overflow-wrap: anywhere; }
</style>
