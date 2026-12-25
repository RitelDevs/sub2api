<template>
  <SwitchField v-for="[field, key, id] in policies" :key="field" v-model="access[field]"
    :data-testid="`${mode}-${id}`" :label="t(`admin.groups.form.${key}`)" :hint="t(`admin.groups.form.${key}Hint`)" />
  <template v-if="platform === 'anthropic'">
    <SwitchField v-model="access.claude_code_only" :label="t('admin.groups.claudeCode.title')" :hint="t('admin.groups.claudeCode.tooltip')" />
    <div v-if="access.claude_code_only">
      <label :for="`${scope}-fallback`" class="input-label">{{ t('admin.groups.claudeCode.fallbackGroup') }}</label>
      <Select :id="`${scope}-fallback`" v-model="access.fallback_group_id" searchable
        :aria-label="t('admin.groups.claudeCode.fallbackGroup')" :options="options(claudeTargets, 'claudeCode')" />
      <p class="input-hint">{{ t('admin.groups.claudeCode.fallbackHint') }}</p>
    </div>
  </template>
  <template v-if="platform === 'antigravity'">
    <fieldset class="min-w-0">
      <legend class="input-label">{{ t('admin.groups.supportedScopes.title') }}</legend>
      <p class="input-hint">{{ t('admin.groups.supportedScopes.tooltip') }}</p>
      <div class="choice-list">
        <label v-for="[value, key] in scopes" :key="value">
          <input v-model="access.supported_model_scopes" type="checkbox" :value="value" />
          {{ t(`admin.groups.supportedScopes.${key}`) }}
        </label>
      </div>
      <p class="input-hint">{{ t('admin.groups.supportedScopes.hint') }}</p>
    </fieldset>
    <SwitchField v-model="access.mcp_xml_inject" :label="t('admin.groups.mcpXml.title')" :hint="t('admin.groups.mcpXml.tooltip')" />
  </template>
  <div v-if="supportsInvalidFallback(platform) && !subscription">
    <label :for="`${scope}-invalid`" class="input-label">{{ t('admin.groups.invalidRequestFallback.title') }}</label>
    <Select :id="`${scope}-invalid`" v-model="access.fallback_group_id_on_invalid_request" searchable
      :aria-label="t('admin.groups.invalidRequestFallback.title')" :options="options(invalidTargets, 'invalidRequestFallback')" />
    <p class="input-hint">{{ t('admin.groups.invalidRequestFallback.hint') }}</p>
  </div>
  <fieldset v-if="supportsAccountFilters(platform)" class="min-w-0 space-y-2">
    <legend class="input-label">{{ t('admin.groups.accountFilters.title') }}</legend>
    <SwitchField v-model="access.require_oauth_only" :label="t('admin.groups.accountFilters.oauthOnly')"
      :hint="t(access.require_oauth_only ? 'admin.groups.accountFilters.oauthOnlyEnabled' : 'admin.groups.accountFilters.disabled')" />
    <SwitchField v-model="access.require_privacy_set" :label="t('admin.groups.accountFilters.privacySetOnly')"
      :hint="t(access.require_privacy_set ? 'admin.groups.accountFilters.privacySetOnlyEnabled' : 'admin.groups.accountFilters.disabled')" />
  </fieldset>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import type { AdminGroup, GroupPlatform } from '@/types'
import type { GroupDraft, GroupMode } from './groupFormModel'
import { supportsAccountFilters, supportsInvalidFallback } from './groupRules'
import SwitchField from '@/components/common/SwitchField.vue'

const access = defineModel<GroupDraft['access']>({ required: true })
defineProps<{ mode: GroupMode, platform: GroupPlatform, subscription: boolean, claudeTargets: AdminGroup[], invalidTargets: AdminGroup[] }>()
const { t } = useI18n()
const scope = useId()
const policies = [
  ['codex_cli_only', 'codexCLIOnly', 'codex-cli-only'],
  ['block_subagents', 'blockSubagents', 'block-subagents'],
  ['stream_only', 'streamOnly', 'stream-only'],
] as const
const scopes = [['claude', 'claude'], ['gemini_text', 'geminiText'], ['gemini_image', 'geminiImage']] as const
function options(groups: AdminGroup[], section: string) {
  return [
    { value: null, label: t(`admin.groups.${section}.noFallback`) },
    ...groups.map(group => ({ value: group.id, label: group.name })),
  ]
}
</script>
