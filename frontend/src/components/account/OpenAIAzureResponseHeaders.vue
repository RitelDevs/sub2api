<template>
  <div class="space-y-2">
    <label v-if="bulk" class="input-label flex items-center justify-between gap-3">
      {{ t('admin.accounts.openai.applyAzureHeaders') }}
      <input v-model="apply" type="checkbox" data-testid="bulk-apply-azure-headers" />
    </label>
    <AccountOptionToggle v-model="enabled" label-key="admin.accounts.openai.azureResponseHeaders"
      test-id="openai-azure-response-headers" :disabled="bulk && !apply">
      <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.openaiAzureResponseHeaders" :user-id="userId" />
    </AccountOptionToggle>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AccountOptionToggle from './AccountOptionToggle.vue'

defineProps<{ userId?: number | null; bulk?: boolean }>()
const enabled = defineModel<boolean>({ required: true })
const apply = defineModel<boolean>('apply', { default: false })
const { t } = useI18n()
</script>
