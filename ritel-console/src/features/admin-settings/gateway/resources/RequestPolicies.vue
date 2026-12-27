<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BetaPolicyRule } from '@/api/admin/settings'
import BetaAllowlistPicker from '@/components/admin/settings/BetaAllowlistPicker.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import SwitchField from '@/components/common/SwitchField.vue'
import PatternList from './PatternList.vue'
import ResourceSection from './ResourceSection.vue'
import type { GatewaySources } from './useGatewayResources'

const props = defineProps<{
  rectifier: GatewaySources['rectifier']
  betaPolicy: GatewaySources['betaPolicy']
}>()
const { t } = useI18n()
const auth = useAuthStore()
const repairs = props.rectifier.form
const repairOptions = [
  { field: 'thinking_signature_enabled', label: 'thinkingSignature' },
  { field: 'thinking_budget_enabled', label: 'thinkingBudget' },
  { field: 'apikey_signature_enabled', label: 'apikeySignature' },
] as const
const actions = {
  pass: 'actionPass', filter: 'actionFilter', block: 'actionBlock',
} satisfies Record<BetaPolicyRule['action'], string>
const scopes = {
  all: 'scopeAll', oauth: 'scopeOAuth', apikey: 'scopeAPIKey', bedrock: 'scopeBedrock',
} satisfies Record<BetaPolicyRule['scope'], string>
const contextToken = 'context-1m-2025-08-07'
const displayNames: Record<string, string> = {
  'fast-mode-2026-02-01': 'Fast Mode',
  [contextToken]: 'Context 1M',
}
const opusModel = 'claude-opus-4-6'
const commonPatterns = [opusModel, 'claude-sonnet-4-6', 'claude-opus-*', 'claude-sonnet-*']

function allowOpusOnly(rule: BetaPolicyRule) {
  rule.action = 'pass'
  rule.model_whitelist = [opusModel]
  rule.fallback_action = 'filter'
}

function addPattern(rule: BetaPolicyRule, pattern: string) {
  const patterns = rule.model_whitelist ??= []
  if (!patterns.includes(pattern)) patterns.push(pattern)
}
</script>

<template>
  <ResourceSection id="settings-section-rectifier" :source="rectifier">
    <SwitchField
      v-for="{ field, label } in repairOptions" :key="field" v-model="repairs[field]"
      :label="t(`admin.settings.rectifier.${label}`)" :hint="t(`admin.settings.rectifier.${label}Hint`)"
    />
    <PatternList
      v-if="repairs.apikey_signature_enabled"
      v-model="repairs.apikey_signature_patterns"
      label="admin.settings.rectifier.apikeyPatterns"
      placeholder="admin.settings.rectifier.apikeyPatternPlaceholder"
      add-label="admin.settings.rectifier.addPattern"
    />
  </ResourceSection>

  <ResourceSection
    id="settings-section-beta-policy" :source="betaPolicy" retry-test-id="retry-beta-policy"
    load-error="admin.settings.betaPolicy.loadFailed"
  >
    <fieldset v-for="(rule, index) in betaPolicy.form.rules" :key="`${rule.beta_token}:${index}`" class="min-w-0 space-y-4">
      <legend class="max-w-full break-words font-medium text-ink">
        {{ displayNames[rule.beta_token] ?? rule.beta_token }}
        <span v-if="displayNames[rule.beta_token]" class="text-sm text-ink-muted">{{ rule.beta_token }}</span>
      </legend>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="min-w-0">
          <span class="input-label">{{ t('admin.settings.betaPolicy.action') }}</span>
          <select v-model="rule.action" class="input">
            <option v-for="(label, value) in actions" :key="value" :value="value">
              {{ t(`admin.settings.betaPolicy.${label}`) }}
            </option>
          </select>
        </label>
        <label class="min-w-0">
          <span class="input-label">{{ t('admin.settings.betaPolicy.scope') }}</span>
          <select v-model="rule.scope" class="input">
            <option v-for="(label, value) in scopes" :key="value" :value="value">
              {{ t(`admin.settings.betaPolicy.${label}`) }}
            </option>
          </select>
        </label>
      </div>
      <label v-if="rule.action === 'block'" class="block">
        <span class="input-label">{{ t('admin.settings.betaPolicy.errorMessage') }}</span>
        <input
          v-model="rule.error_message"
          type="text"
          class="input"
          :placeholder="t('admin.settings.betaPolicy.errorMessagePlaceholder')"
        />
        <span class="input-hint block">{{ t('admin.settings.betaPolicy.errorMessageHint') }}</span>
      </label>
      <div class="space-y-2">
        <h3 class="flex flex-wrap items-center gap-2 font-medium">
          {{ t('admin.settings.betaPolicy.allowlist') }}
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.betaPolicyAllowlists" :user-id="auth.user?.id" />
        </h3>
        <p class="input-hint">{{ t('admin.settings.betaPolicy.allowlistHint') }}</p>
        <div class="grid items-start gap-3 sm:grid-cols-2">
          <BetaAllowlistPicker v-model="rule.allow_account_ids" kind="account" :disabled="betaPolicy.saving" />
          <BetaAllowlistPicker v-model="rule.allow_group_ids" kind="group" :disabled="betaPolicy.saving" />
        </div>
      </div>
      <div v-if="rule.beta_token === contextToken" class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-ink-muted">{{ t('admin.settings.betaPolicy.quickPresets') }}</span>
        <button
          type="button"
          class="btn btn-tonal btn-sm"
          :title="t('admin.settings.betaPolicy.presetOpusOnlyDesc')"
          @click="allowOpusOnly(rule)"
        >
          {{ t('admin.settings.betaPolicy.presetOpusOnly') }}
        </button>
      </div>
      <PatternList
        v-model="rule.model_whitelist"
        label="admin.settings.betaPolicy.modelWhitelist"
        placeholder="admin.settings.betaPolicy.modelPatternPlaceholder"
        add-label="admin.settings.betaPolicy.addModelPattern"
      />
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-ink-muted">{{ t('admin.settings.betaPolicy.commonPatterns') }}</span>
        <button
          v-for="pattern in commonPatterns"
          :key="pattern"
          type="button"
          class="chip"
          @click="addPattern(rule, pattern)"
        >
          {{ pattern }}
        </button>
      </div>
      <template v-if="rule.model_whitelist?.length">
        <label class="block">
          <span class="input-label">{{ t('admin.settings.betaPolicy.fallbackAction') }}</span>
          <select
            class="input"
            :value="rule.fallback_action || 'pass'"
            @change="rule.fallback_action = ($event.target as HTMLSelectElement).value as BetaPolicyRule['action']"
          >
            <option v-for="(label, value) in actions" :key="value" :value="value">
              {{ t(`admin.settings.betaPolicy.${label}`) }}
            </option>
          </select>
          <span class="input-hint block">{{ t('admin.settings.betaPolicy.fallbackActionHint') }}</span>
        </label>
        <label v-if="rule.fallback_action === 'block'" class="block">
          <span class="input-label">{{ t('admin.settings.betaPolicy.fallbackErrorMessagePlaceholder') }}</span>
          <input
            v-model="rule.fallback_error_message"
            type="text"
            class="input"
            :placeholder="t('admin.settings.betaPolicy.fallbackErrorMessagePlaceholder')"
          />
          <span class="input-hint block">{{ t('admin.settings.betaPolicy.errorMessageHint') }}</span>
        </label>
      </template>
    </fieldset>
  </ResourceSection>
</template>
