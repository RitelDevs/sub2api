<template>
  <details
    class="space-y-3 rounded-[18px] p-3 bg-surface-2"
    data-testid="quality-reuse-controls"
    :open="!!reuseSourceLabel || !!store.presetsError"
  >
    <summary class="py-2 font-semibold">{{ t('qualityOps.reuseConfig') }}</summary>
    <div class="space-y-2" data-testid="quality-account-source-option">
      <p class="font-medium">{{ t('qualityOps.copy') }}</p>
      <label class="block space-y-1">
        <span>{{ t('qualityOps.sourceAccount') }}</span>
        <select
          v-model="sourceAccountId"
          class="input"
          data-testid="quality-source-account"
          :disabled="!canCopyRules"
          @change="sourceRuleId = ''"
        >
          <option value="">{{ t('qualityOps.selectSourceAccount') }}</option>
          <option v-for="account in sourceAccounts" :key="account.id" :value="String(account.id)">
            {{ account.name }} #{{ account.id }}
          </option>
        </select>
      </label>
      <label class="block space-y-1">
        <span>{{ t('qualityOps.sourceRule') }}</span>
        <select
          v-model="sourceRuleId"
          class="input"
          data-testid="quality-source-rule"
          :disabled="!canCopyRules || !sourceAccountId"
        >
          <option value="">{{ t('qualityOps.selectSourceRule') }}</option>
          <option v-for="rule in sourceRules" :key="rule.id" :value="String(rule.id)">
            #{{ rule.id }} · {{ rule.pelican_config?.rule_name || rule.model_id }} · {{ planGroups(rule) }}
          </option>
        </select>
      </label>
      <button
        type="button"
        class="btn btn-secondary"
        data-testid="quality-apply-source"
        :disabled="!canCopyRules || !sourceRuleId"
        @click="emit('apply-source')"
      >
        {{ t('qualityOps.copy') }}
      </button>
    </div>
    <p v-if="store.presetsError" role="alert">
      {{ t('qualityOps.presetsLoadFailed') }} {{ store.presetsError }}
      <button type="button" class="underline" @click="store.refreshPresets">{{ t('qualityOps.retry') }}</button>
    </p>
    <p class="font-medium">{{ t('qualityOps.selectPreset') }}</p>
    <label class="block space-y-1">
      <span>{{ t('qualityOps.savedPresets') }}</span>
      <select
        v-model="selectedPresetId"
        class="input"
        data-testid="quality-preset-select"
        :disabled="store.presetsLoading || !canCopyRules"
      >
        <option value="">{{ t(store.presetsLoading ? 'qualityOps.loading' : 'qualityOps.selectPreset') }}</option>
        <option v-for="preset in presets" :key="preset.id" :value="String(preset.id)">{{ preset.name }}</option>
      </select>
    </label>
    <button
      type="button"
      class="btn btn-secondary"
      data-testid="quality-edit-preset"
      :disabled="!selectedPresetId || !canCopyRules || store.presetsLoading"
      @click="emit('edit-preset')"
    >
      {{ t('qualityOps.editPreset') }}
    </button>
    <button
      type="button"
      class="btn btn-secondary"
      data-testid="quality-apply-preset"
      :disabled="!selectedPresetId || !canCopyRules || store.presetsLoading"
      @click="emit('apply-preset')"
    >
      {{ t('qualityOps.applyPreset') }}
    </button>
    <p class="text-xs text-ink-muted">{{ t('qualityOps.reuseHint') }}</p>
    <section v-if="reuseSourceLabel" class="space-y-3 border-t pt-3" data-testid="quality-reuse-preview">
      <p class="font-medium">{{ t('qualityOps.reusePreview') }} · {{ reuseSourceLabel }}</p>
      <p v-if="editing && reuseEditingPlan" data-testid="quality-reuse-edit-target">
        {{ t('qualityOps.reuseTarget') }}: {{ name(reuseEditingPlan) }} · #{{ reuseEditingPlan.account_id }} ·
        {{ t('qualityOps.rule') }} #{{ editing }}
      </p>
      <p v-if="bulkEditing" class="text-sm" data-testid="quality-reuse-bulk-hint">
        {{ t('qualityOps.reuseBulkHint') }}
      </p>
      <table class="w-full table-fixed text-left text-xs">
        <thead>
          <tr>
            <th>{{ t('qualityOps.reuseField') }}</th>
            <th v-if="!bulkEditing">{{ t('qualityOps.reuseBefore') }}</th>
            <th>{{ t('qualityOps.reuseDraft') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="field in qualityRuleFields" :key="field" :data-reuse-field="field">
            <th class="p-2">
              <label v-if="bulkEditing" class="flex items-center gap-2">
                <input
                  v-model="bulkFields"
                  type="checkbox"
                  :value="field"
                  :data-testid="`quality-reuse-field-${field}`"
                />
                {{ t(`qualityOps.bulkFields.${field}`) }}
              </label>
              <template v-else>{{ t(`qualityOps.bulkFields.${field}`) }}</template>
            </th>
            <td v-if="!bulkEditing" class="p-2">
              <pre class="max-h-24 overflow-auto whitespace-pre-wrap break-words">{{
                reuseBefore ? reuseFieldSummary(reuseBefore, field) : '—'
              }}</pre>
            </td>
            <td class="p-2">
              <pre class="max-h-24 overflow-auto whitespace-pre-wrap break-words">{{
                reuseFieldSummary(form, field)
              }}</pre>
            </td>
          </tr>
          <template v-if="!bulkEditing">
            <tr>
              <th class="p-2">{{ t('qualityOps.maxResults') }}</th>
              <td class="p-2">{{ reuseBefore?.max_results }}</td>
              <td class="p-2">{{ form.max_results }}</td>
            </tr>
            <tr>
              <th class="p-2">{{ t('qualityOps.trigger5xx') }}</th>
              <td class="p-2">
                {{
                  t(
                    reuseBefore?.pelican_config.quality.trigger_on_upstream_5xx
                      ? 'qualityOps.on'
                      : 'qualityOps.off'
                  )
                }}
              </td>
              <td class="p-2">
                {{ t(form.pelican_config.quality.trigger_on_upstream_5xx ? 'qualityOps.on' : 'qualityOps.off') }}
              </td>
            </tr>
          </template>
        </tbody>
      </table>
      <template v-if="bulkEditing">
        <div class="flex flex-wrap gap-3">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-testid="quality-reuse-select-all"
            @click="bulkFields = [...qualityRuleFields]"
          >
            {{ t('qualityOps.reuseSelectAllFields') }}
          </button>
          <button
            type="button"
            class="text-sm text-[var(--ritel-primary)]"
            data-testid="quality-reuse-clear-fields"
            @click="bulkFields = []"
          >
            {{ t('qualityOps.reuseClearFields') }}
          </button>
        </div>
        <p
          v-if="!bulkFields.length"
          role="status"
          class="text-sm text-[var(--ritel-gold-deep)]"
          data-testid="quality-reuse-empty-fields"
        >
          {{ t('qualityOps.reuseSelectFieldsHint') }}
        </p>
        <p>
          {{ t('qualityOps.reuseSelectedFields') }}:
          {{ bulkFields.map((field) => t(`qualityOps.bulkFields.${field}`)).join(' / ') || '—' }}
        </p>
        <details v-for="target in reuseTargets" :key="target.id" :data-reuse-target="target.id">
          <summary>
            {{ target.name }} · #{{ target.accountId }} · {{ t('qualityOps.rule') }} #{{ target.id }}
          </summary>
          <p v-if="target.error" role="alert">{{ target.error }}</p>
          <table v-else class="w-full table-fixed text-left text-xs">
            <thead>
              <tr>
                <th>{{ t('qualityOps.reuseField') }}</th>
                <th>{{ t('qualityOps.reuseBefore') }}</th>
                <th>{{ t('qualityOps.reuseDraft') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="change in target.changes" :key="change.field">
                <th class="p-2">{{ t(`qualityOps.bulkFields.${change.field}`) }}</th>
                <td class="p-2">
                  <pre class="max-h-24 overflow-auto whitespace-pre-wrap break-words">{{ change.before }}</pre>
                </td>
                <td class="p-2">
                  <pre class="max-h-24 overflow-auto whitespace-pre-wrap break-words">{{ change.after }}</pre>
                </td>
              </tr>
            </tbody>
          </table>
        </details>
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            data-testid="quality-reuse-confirm"
            :checked="reuseConfirmed"
            :disabled="!bulkFields.length || !bulkRuleIds.length || reuseTargets.some((target) => target.error)"
            @change="confirmReuse"
          />
          {{ t('qualityOps.reuseConfirm', { count: bulkRuleIds.length }) }}
        </label>
      </template>
    </section>
  </details>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { storeToRefs } from 'pinia'
import { qualityRuleFields, type QualityRuleField } from '@/utils/qualityRulePatch'
import type { QualityReuse } from './useQualityReuse'
import type { RuleForm } from './useQualityDraft'
import type { QualitySession } from './useQualitySession'
import type { ScheduledTestPlan } from '@/types'
import { useQualityPresentation } from './useQualityPresentation'

const props = defineProps<{
  session: QualitySession
  reuse: QualityReuse
  form: RuleForm
  reuseEditingPlan?: ScheduledTestPlan
  editing: number | null
  bulkEditing: boolean
  bulkRuleIds: number[]
}>()
const emit = defineEmits<{ 'apply-source': []; 'edit-preset': []; 'apply-preset': [] }>()
const bulkFields = defineModel<QualityRuleField[]>('bulkFields', { required: true })
const { t } = useI18n()
const store = useAccountQualityStore()
const { presets } = storeToRefs(store)
const { name, canCopyRules } = props.session
const { planGroups, reuseFieldSummary } = useQualityPresentation()
const {
  sourceAccountId,
  sourceRuleId,
  selectedPresetId,
  sourceAccounts,
  sourceRules,
  reuseSourceLabel,
  reuseBefore,
  reuseConfirmed,
  reuseTargets,
  confirmReuse
} = props.reuse
</script>

<style scoped>
button:disabled {
  @apply cursor-not-allowed opacity-40;
}
.input {
  @apply w-full;
}
label {
  @apply text-sm;
}
section {
  overflow-wrap: anywhere;
}
</style>
