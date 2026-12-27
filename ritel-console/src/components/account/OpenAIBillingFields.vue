<template>
  <AccountOptionToggle
    v-if="!hideLongContext" v-model="billing.longContext" label-key="admin.accounts.openai.longContextBilling"
    test-id="openai-long-context-billing-toggle" @update:model-value="billing.longContextTouched = true"
  />
  <template v-if="apiKey">
    <div>
      <AccountOptionToggle
        :model-value="custom && billing.ignoreDowngrade" :disabled="!custom"
        label-key="admin.accounts.openai.ignoreDefaultServiceTierDowngrade"
        :label-id="`${scope}-openai-ignore-default-service-tier-downgrade-label`"
        test-id="openai-ignore-default-service-tier-downgrade-toggle"
        @update:model-value="billing.ignoreDowngrade = $event"
      >
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openaiRelayIgnoreDefaultTier" :user-id="auth.user?.id" />
      </AccountOptionToggle>
      <p v-if="custom && !billing.ignoreDowngrade" class="badge-warning mt-3 rounded-[18px] px-3 py-2 text-xs"
        data-testid="openai-ignore-default-service-tier-downgrade-custom-base-url-hint">
        {{ t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeCustomBaseUrlHint') }}
      </p>
    </div>
    <AccountOptionToggle v-model="billing.responseTier" label-key="admin.accounts.openai.ultrafastBilling"
      :test-id="`${scope}-openai-ultrafast-billing-toggle`" />
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AccountOptionToggle from './AccountOptionToggle.vue'
import { isCustomOpenAIBaseUrl } from './openaiServiceTierBilling'
import type { OpenAISettings } from './openaiAccountSettings'

const props = defineProps<{ scope: 'create' | 'edit'; apiKey: boolean; hideLongContext: boolean; baseUrl: string }>()
const billing = defineModel<OpenAISettings['billing']>({ required: true })
const { t } = useI18n()
const auth = useAuthStore()
const custom = computed(() => isCustomOpenAIBaseUrl(props.baseUrl))
</script>
