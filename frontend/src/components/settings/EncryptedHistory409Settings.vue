<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SwitchField from '@/components/common/SwitchField.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'

defineProps<{ userId?: number }>()
const enabled = defineModel<boolean>({ required: true })
const sameUser = defineModel<boolean>('sameUser', { default: false })
const { t } = useI18n()
</script>

<template>
  <SwitchField
    id="openai-409-omit-encrypted-history" v-model="enabled" class="md:col-span-2"
    data-testid="openai-409-omit-encrypted-history-toggle" hint-id="openai-409-omit-encrypted-history-hint"
    :label="t('admin.settings.gatewayForwarding.omitEncryptedHistory409')"
    :hint="t('admin.settings.gatewayForwarding.omitEncryptedHistory409Hint')"
  >
    <StatusBadge status="beta" label="Beta" tone="warning" />
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openai409OmitEncryptedHistory" :user-id="userId" />
  </SwitchField>
  <SwitchField
    id="openai-same-user-continuation" v-model="sameUser" class="md:col-span-2" :disabled="!enabled && !sameUser"
    data-testid="openai-same-user-continuation-toggle" hint-id="openai-same-user-continuation-hint"
    :label="t('admin.settings.gatewayForwarding.sameUserContinuation')"
    :hint="t('admin.settings.gatewayForwarding.sameUserContinuationHint')"
  >
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openaiSameUserContinuation" :user-id="userId" />
  </SwitchField>
</template>
