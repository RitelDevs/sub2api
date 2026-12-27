<template>
  <div v-if="!editing">
    <p class="input-label">{{ t('admin.accounts.bedrockAuthMode') }}</p>
    <SegmentedControl v-model="draft.mode" :label="t('admin.accounts.bedrockAuthMode')" :options="modes" />
  </div>
  <template v-if="draft.mode === 'sigv4'">
    <label class="block">
      <span class="input-label">{{ t('admin.accounts.bedrockAccessKeyId') }}</span>
      <input v-model="draft.accessKeyId" type="text" :required="!editing" class="input font-mono" placeholder="AKIA..." />
    </label>
    <label class="block">
      <span class="input-label">{{ t('admin.accounts.bedrockSecretAccessKey') }}</span>
      <input v-model="draft.secret" type="password" :required="!editing" class="input font-mono" :placeholder="secretHint" />
      <span v-if="editing" class="input-hint">{{ secretHint }}</span>
    </label>
    <label class="block">
      <span class="input-label">{{ t('admin.accounts.bedrockSessionToken') }}</span>
      <input v-model="draft.session" type="password" class="input font-mono" :placeholder="secretHint" />
      <span class="input-hint">{{ t('admin.accounts.bedrockSessionTokenHint') }}</span>
    </label>
  </template>
  <label v-else class="block">
    <span class="input-label">{{ t('admin.accounts.bedrockApiKeyInput') }}</span>
    <input v-model="draft.apiKey" type="password" :required="!editing" class="input font-mono"
      :placeholder="editing ? t('admin.accounts.bedrockApiKeyLeaveEmpty') : undefined" />
    <span v-if="editing" class="input-hint">{{ t('admin.accounts.bedrockApiKeyLeaveEmpty') }}</span>
  </label>
  <label class="block">
    <span class="input-label">{{ t('admin.accounts.bedrockRegion') }}</span>
    <input v-if="editing" v-model="draft.region" type="text" class="input" placeholder="us-east-1" />
    <select v-else v-model="draft.region" class="input">
      <optgroup label="US">
        <option value="us-east-1">us-east-1 (N. Virginia)</option>
        <option value="us-east-2">us-east-2 (Ohio)</option>
        <option value="us-west-1">us-west-1 (N. California)</option>
        <option value="us-west-2">us-west-2 (Oregon)</option>
        <option value="us-gov-east-1">us-gov-east-1 (GovCloud US-East)</option>
        <option value="us-gov-west-1">us-gov-west-1 (GovCloud US-West)</option>
      </optgroup>
      <optgroup label="Europe">
        <option value="eu-west-1">eu-west-1 (Ireland)</option>
        <option value="eu-west-2">eu-west-2 (London)</option>
        <option value="eu-west-3">eu-west-3 (Paris)</option>
        <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
        <option value="eu-central-2">eu-central-2 (Zurich)</option>
        <option value="eu-south-1">eu-south-1 (Milan)</option>
        <option value="eu-south-2">eu-south-2 (Spain)</option>
        <option value="eu-north-1">eu-north-1 (Stockholm)</option>
      </optgroup>
      <optgroup label="Asia Pacific">
        <option value="ap-northeast-1">ap-northeast-1 (Tokyo)</option>
        <option value="ap-northeast-2">ap-northeast-2 (Seoul)</option>
        <option value="ap-northeast-3">ap-northeast-3 (Osaka)</option>
        <option value="ap-south-1">ap-south-1 (Mumbai)</option>
        <option value="ap-south-2">ap-south-2 (Hyderabad)</option>
        <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
        <option value="ap-southeast-2">ap-southeast-2 (Sydney)</option>
      </optgroup>
      <optgroup label="Canada">
        <option value="ca-central-1">ca-central-1 (Canada)</option>
      </optgroup>
      <optgroup label="South America">
        <option value="sa-east-1">sa-east-1 (São Paulo)</option>
      </optgroup>
    </select>
    <span class="input-hint">{{ t('admin.accounts.bedrockRegionHint') }}</span>
  </label>
  <div>
    <label class="flex cursor-pointer items-center gap-2">
      <input v-model="draft.forceGlobal" type="checkbox" />
      <span class="text-sm text-ink">{{ t('admin.accounts.bedrockForceGlobal') }}</span>
    </label>
    <p class="input-hint mt-1">{{ t('admin.accounts.bedrockForceGlobalHint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { BedrockDraft } from './bedrockCredentials'

const props = defineProps<{ editing?: boolean }>()
const draft = defineModel<BedrockDraft>({ required: true })
const { t } = useI18n()
const secretHint = computed(() => props.editing ? t('admin.accounts.bedrockSecretKeyLeaveEmpty') : undefined)
const modes = computed(() => [
  { value: 'sigv4' as const, label: t('admin.accounts.bedrockAuthModeSigv4') },
  { value: 'apikey' as const, label: t('admin.accounts.bedrockAuthModeApikey') }
])
</script>
