<template>
  <fieldset class="min-w-0 space-y-3">
    <legend class="input-label">{{ t('admin.groups.openaiFast.title') }}</legend>
    <div v-for="tier in levels" :key="tier.name" class="space-y-2">
      <SwitchField v-model="settings[tier.force]" :label="fast(tier.label)" :hint="fast(tier.hint)"
        :data-testid="`${mode}-force-openai-${tier.name}`">
        <NewFeatureBadge v-if="tier.name === 'ultrafast' && userId != null" :user-id="userId" :notice-id="notices.groupForceUltrafast" />
      </SwitchField>
      <SwitchField v-model="settings[tier.oauth]" class="pl-4" :disabled="!settings[tier.force]"
        :label="fast(`${tier.name}OAuthOnly`)" :hint="settings[tier.force] ? fast(`${tier.name}OAuthOnlyHint`) : undefined"
        :data-testid="`${mode}-force-openai-${tier.name}-oauth-only`">
        <NewFeatureBadge v-if="userId != null" :user-id="userId" :notice-id="notices.groupForcedTierOAuthOnly" />
      </SwitchField>
      <SwitchField v-model="settings[tier.free]" :label="fast(tier.discount)" :hint="fast(`${tier.discount}Hint`)"
        :data-testid="`${mode}-free-openai-${tier.name}`">
        <NewFeatureBadge v-if="tier.name === 'ultrafast' && userId != null" :user-id="userId" :notice-id="notices.groupFreeUltrafast" />
      </SwitchField>
    </div>
  </fieldset>
  <SwitchField :model-value="live" :label="t('admin.groups.openaiLive.allow')" :hint="t('admin.groups.openaiLive.hint')"
    :disabled="checking" :data-testid="`${mode}-live`" @update:model-value="setLive" />
  <SwitchField v-model="messages.allow_messages_dispatch" :label="dispatch('allowDispatch')" :hint="dispatch('allowDispatchHint')" />
  <template v-if="platform === 'openai' && messages.allow_messages_dispatch">
    <fieldset class="min-w-0">
      <legend class="input-label">{{ dispatch('familyMappingTitle') }}</legend>
      <p class="input-hint">{{ dispatch('familyMappingHint') }}</p>
      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <label v-for="family in families" :key="family" class="min-w-0">
          <span class="input-label">{{ dispatch(`${family}Model`) }}</span>
          <input v-model="messages[`${family}_mapped_model`]" class="input" :placeholder="dispatch(`${family}ModelPlaceholder`)" />
        </label>
      </div>
    </fieldset>
    <fieldset class="min-w-0 space-y-3">
      <legend class="input-label">{{ dispatch('exactMappingTitle') }}</legend>
      <p class="input-hint">{{ dispatch('exactMappingHint') }}</p>
      <p v-if="!messages.exact_model_mappings.length" class="text-sm text-ink-muted">{{ dispatch('noExactMappings') }}</p>
      <div v-for="(row, index) in messages.exact_model_mappings" :key="rowKey(row)"
        class="grid items-end gap-2 rounded-2xl bg-surface-2 p-3 sm:grid-cols-[1fr_1fr_auto]">
        <label v-for="[field, key] in exactFields" :key="field" class="min-w-0">
          <span class="input-label">{{ dispatch(key) }}</span>
          <input v-model="row[field]" class="input" :placeholder="dispatch(`${key}Placeholder`)" />
        </label>
        <button type="button" class="btn btn-ghost btn-icon justify-self-end" :aria-label="dispatch('removeExactMapping')"
          @click="messages.exact_model_mappings.splice(index, 1)"><Icon name="trash" size="sm" /></button>
      </div>
      <button type="button" class="btn btn-secondary" @click="messages.exact_model_mappings.push({ claude_model: '', target_model: '' })">
        <Icon name="plus" size="sm" />{{ dispatch('addExactMapping') }}
      </button>
    </fieldset>
  </template>
  <ConfirmationPrompt :confirmation="confirmation" />
</template>

<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { GroupPlatform } from '@/types'
import { useAuthStore } from '@/stores/auth'
import { useConfirmation } from '@/composables/useConfirmation'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import Icon from '@/components/icons/Icon.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES as notices } from '@/constants/newFeatureNotices'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import type { MessagesDispatchFormState } from '@/views/admin/groupsMessagesDispatch'
import type { GroupMode, TierSettings } from './groupFormModel'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ mode: GroupMode, platform: GroupPlatform }>()
const settings = defineModel<TierSettings>('tiers', { required: true })
const live = defineModel<boolean>('live', { required: true })
const messages = defineModel<MessagesDispatchFormState>('messages', { required: true })
const { t } = useI18n()
const userId = useAuthStore().user?.id
const fast = (key: string) => t(`admin.groups.openaiFast.${key}`)
const dispatch = (key: string) => t(`admin.groups.openaiMessages.${key}`)
const rowKey = createStableObjectKeyResolver('exact')
const families = ['opus', 'sonnet', 'haiku'] as const
const exactFields = [['claude_model', 'claudeModel'], ['target_model', 'targetModel']] as const
const levels = [
  { name: 'fast', label: 'force', hint: 'hint', discount: 'free', force: 'force_openai_fast', oauth: 'force_openai_fast_oauth_only', free: 'free_openai_fast' },
  { name: 'ultrafast', label: 'forceUltrafast', hint: 'ultrafastHint', discount: 'freeUltrafast', force: 'force_openai_ultrafast', oauth: 'force_openai_ultrafast_oauth_only', free: 'free_openai_ultrafast' },
] as const

const confirmation = useConfirmation(() => ({ active: true, identity: props.platform }))
const checking = ref(false)
let version = 0
watch(() => props.platform, () => { version++; checking.value = false }, { flush: 'sync' })
onScopeDispose(() => { version++ })
async function setLive(enabled: boolean) {
  if (!enabled) { live.value = false; return }
  if (checking.value) return
  const request = ++version
  checking.value = true
  try {
    const capability = await adminAPI.groups.getLiveCapability().catch(() => ({ supported: false }))
    if (version !== request) return
    const accepted = capability.supported || await confirmation.request({
      title: t('admin.groups.openaiLive.unsupportedTitle'), message: t('admin.groups.openaiLive.unsupportedMessage'),
      confirmText: t('admin.groups.openaiLive.enableAnyway'), danger: true,
    })
    if (accepted && version === request) live.value = true
  } finally {
    if (request === version) checking.value = false
  }
}
</script>
