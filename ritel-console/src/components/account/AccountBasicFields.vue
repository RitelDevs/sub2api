<template>
  <div>
    <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
      <label :for="nameId" class="input-label mb-0">{{ t(scope === 'create' ? 'admin.accounts.accountName' : 'common.name') }}</label>
      <UpstreamGroupSyncButton v-if="apiKey || manualSync" v-model:name="name" v-model:notes="notes"
        :user-id="auth.user?.id" :source="source" :allow-auto="apiKey" :auto="auto" @update:auto="setAuto" />
    </div>
    <input :id="nameId" v-model="name" type="text" :required="!optionalName" class="input"
      :placeholder="scope === 'create' ? t('admin.accounts.enterAccountName') : undefined"
      :data-testid="scope === 'create' ? 'account-form-name' : 'edit-account-form-name'" />
    <p v-if="apiKey && auto" class="input-hint">{{ t('admin.accounts.upstreamBilling.autoSyncGroupHint') }}</p>
  </div>
  <slot />
  <div>
    <label :for="notesId" class="input-label">{{ t('admin.accounts.notes') }}</label>
    <textarea :id="notesId" v-model="notes" rows="3" class="input" :placeholder="t('admin.accounts.notesPlaceholder')"></textarea>
  </div>
  <SwitchField v-model="streamOnly" :label="t('admin.accounts.streamOnly')" :hint="t('admin.accounts.streamOnlyHint')"
    :data-testid="`${scope}-stream-only`">
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.accountAntiDistillation" :user-id="auth.user?.id" />
  </SwitchField>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UpstreamGroupSource } from '@/api/admin/accounts'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import UpstreamGroupSyncButton from './UpstreamGroupSyncButton.vue'

defineProps<{
  scope: 'create' | 'edit'
  apiKey: boolean
  manualSync?: boolean
  optionalName?: boolean
  source: UpstreamGroupSource | null
}>()
const name = defineModel<string>('name', { required: true })
const notes = defineModel<string>('notes', { required: true })
const streamOnly = defineModel<boolean>('streamOnly', { required: true })
const auto = defineModel<boolean>('auto', { required: true })
const probe = defineModel<boolean>('probe', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
const nameId = useId()
const notesId = useId()

function setAuto(enabled: boolean) {
  auto.value = enabled
  if (enabled) probe.value = true
}
</script>
