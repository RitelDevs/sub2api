<template>
  <BaseDialog
    :show="showForm"
    :title="title"
    placement="right"
    width="wide"
    :close-on-escape="!busy && !confirming && !discardPrompt"
    @close="closeForm"
  >
    <p v-if="error" role="alert" class="editor-error">{{ error }}</p>
    <p v-if="store.groupsError" role="alert" class="editor-error">
      {{ store.groupsError }}
      <button class="underline" @click="store.refreshGroups">{{ t('qualityOps.retry') }}</button>
    </p>
    <form id="quality-rule-form" class="quality-editor space-y-5" @submit.prevent="save">
      <fieldset :disabled="busy" class="space-y-5">
        <div v-if="bulkEditing" class="bulk-editor-intro">
          <p>{{ t('qualityOps.bulkEditHint') }}</p>
          <details>
            <summary>{{ t('qualityOps.rulesSelected', { count: bulkRuleIds.length }) }}</summary>
            <ul>
              <li v-for="id in bulkRuleIds" :key="id">
                {{ name(plans.find((plan) => plan.id === id) || ({ id } as ScheduledTestPlan)) }} ·
                {{ t('qualityOps.rule') }} {{ id }}
              </li>
            </ul>
          </details>
          <div class="bulk-fields">
            <label v-for="field in qualityRuleFields" :key="field">
              <input
                v-model="bulkFields"
                type="checkbox"
                :value="field"
                :data-testid="`quality-bulk-field-${field}`"
              />
              {{ t(`qualityOps.bulkFields.${field}`) }}
            </label>
          </div>
          <p v-if="bulkProgress" role="status">{{ bulkProgress }}</p>
        </div>
        <p v-if="copying" class="template-hint" data-testid="quality-copy-hint">{{ t('qualityOps.copyHint') }}</p>
        <template v-if="savingPreset">
          <p class="template-hint" data-testid="quality-save-preset-hint">{{ t('qualityOps.savePresetHint') }}</p>
          <label class="block space-y-1">
            <span>{{ t('qualityOps.presetName') }}</span>
            <input
              v-model.trim="presetName"
              required
              maxlength="100"
              class="input"
              data-testid="quality-preset-name"
            />
          </label>
        </template>
        <QualityReusePanel
          v-if="!editingTemplate && !savingPreset"
          :session="session"
          :reuse="reuse"
          :form="form"
          :reuse-editing-plan="reuseEditingPlan"
          :editing="editing"
          :bulk-editing="bulkEditing"
          :bulk-rule-ids="bulkRuleIds"
          v-model:bulk-fields="bulkFields"
          @apply-source="applySourceRule"
          @apply-preset="applyPreset"
          @edit-preset="editPreset"
        />
        <p v-if="reuseSourceLabel" class="template-hint" data-testid="quality-draft-source">
          {{ t('qualityOps.draftSource') }}: {{ reuseSourceLabel }} · {{ t('qualityOps.draftNotSaved') }}
        </p>
        <p v-if="editing && reuseEditingPlan" data-testid="quality-saved-models">
          {{ t('qualityOps.savedModels') }}: {{ ruleModels(reuseEditingPlan).join(', ') }} ·
          {{ t('qualityOps.nameIsLabel') }}
        </p>
        <QualityOwnershipReview
          v-if="editing"
          :plan-id="editing"
          :draft-action="form.pelican_config.quality.action"
          :draft-models="[form.model_id, ...form.pelican_config.model_ids]"
          :draft-group-ids="form.pelican_config.quality.remove_group_ids"
          @blocked="ownershipBlocked = $event"
          @reconciled="store.refreshRules(true)"
          :disabled="busy || !canCopyRules"
          @working="ownershipWorking = $event"
          @model-removed="ownedModelRemoved"
        />
        <label v-if="!bulkEditing && !savingPreset" class="block space-y-1">
          <span>{{ t('qualityOps.ruleName') }}</span>
          <input
            v-model.trim="form.pelican_config.rule_name"
            maxlength="100"
            class="input"
            data-testid="quality-rule-name-input"
          />
        </label>
        <p v-if="editingTemplate" class="template-hint" data-testid="quality-template-edit-hint">
          {{ t('qualityOps.templateEditHint', { count: editingTemplateRecord?.plan_ids.length ?? 0 }) }}
        </p>
        <p
          v-else-if="editing && planTemplate[editing]"
          class="template-hint"
          data-testid="quality-plan-template-hint"
        >
          {{ t('qualityOps.planFromTemplate', { id: planTemplate[editing] }) }}
        </p>
        <QualityAccountSelector
          v-if="!editing && !savingPreset"
          v-model="pickerAccountIds"
          v-model:search="search"
          v-model:group="accountGroup"
          v-model:type="accountType"
          data-testid="quality-account-picker"
          v-model:statuses="accountStatuses"
          v-model:scope="accountScope"
          :accounts="accounts"
          :groups="groups"
          :accounts-loading="accountsLoading"
          :selecting-accounts="selectingAccounts"
          :accounts-error="accountPickerError"
          :list-error="accountListError"
          :has-more="accountSearchActive && accountHasMore"
          :accounts-total="accountsTotal"
          :bulk="bulkEditing"
          :scope-locked="!!editingTemplate"
          :hide-scope="copying"
          :selection-hint="copying ? t('qualityOps.copyAccountHint') : undefined"
          :disabled-reason="accountDisabledReason"
          @search="searchAccounts"
          @load-more="loadMoreAccounts"
          @retry="retryAccounts"
          @select-page="selectCurrentPage"
          @select-all="selectMatchingAccounts"
          @clear="clearAccountSelection"
        />
        <QualityRuleFields
          :draft="draft"
          :fields="bulkEditing ? bulkFields : undefined"
          @question="selectQuestionKind"
          @channel="selectTestChannel"
        />
      </fieldset>
    </form>
    <template #footer>
      <div class="w-full">
        <p
          v-if="bulkSaveHint"
          id="quality-bulk-save-hint"
          class="mb-3 text-sm text-[var(--ritel-gold-deep)]"
          role="status"
          data-testid="quality-bulk-save-hint"
        >
          {{ bulkSaveHint }}
        </p>
        <div class="editor-footer">
          <button
            v-if="editing || bulkEditing"
            type="button"
            class="delete-rule"
            data-testid="quality-editor-delete"
            :disabled="busy || selectingAccounts || (bulkEditing && !bulkRuleIds.length)"
            @click="emit('delete', bulkEditing ? bulkRuleIds : editing ? [editing] : [])"
          >
            {{ bulkEditing ? t('qualityOps.bulkDelete') : t('qualityOps.delete') }}
          </button>
          <button
            v-else-if="editingTemplate"
            type="button"
            class="delete-rule"
            :disabled="busy"
            data-testid="quality-delete-template"
            @click="emit('delete-template', editingTemplate)"
          >
            {{ t('qualityOps.deleteTemplate') }}
          </button>
          <span class="flex-1" />
          <button class="btn btn-secondary" :disabled="busy" @click="closeForm">
            {{ t('qualityOps.cancel') }}
          </button>
          <button
            form="quality-rule-form"
            type="submit"
            class="btn btn-primary"
            :aria-describedby="bulkSaveHint ? 'quality-bulk-save-hint' : undefined"
            :disabled="saveDisabled"
          >
            {{
              busy
                ? t('qualityOps.saving')
                : savingPreset
                  ? t('qualityOps.savePreset')
                  : bulkEditing
                    ? t('qualityOps.applyToRules', { count: bulkRuleIds.length })
                    : t('qualityOps.save')
            }}
          </button>
        </div>
      </div>
    </template>
  </BaseDialog>
  <BaseDialog
    :show="discardPrompt"
    :title="t('qualityOps.unsavedTitle')"
    width="narrow"
    @close="discardPrompt = false"
  >
    <p>{{ t('qualityOps.unsavedHint') }}</p>
    <template #footer>
      <div class="flex justify-end gap-2">
        <button class="btn btn-secondary" @click="discardPrompt = false">{{ t('qualityOps.keepEditing') }}</button>
        <button class="btn btn-primary" @click="discard">
          {{ t('qualityOps.discard') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { storeToRefs } from 'pinia'
import BaseDialog from '@/components/common/BaseDialog.vue'
import QualityOwnershipReview from '@/components/admin/operations/QualityOwnershipReview.vue'
import QualityAccountSelector from '@/components/admin/operations/QualityAccountSelector.vue'
import { qualityRuleFields } from '@/utils/qualityRulePatch'
import type { ScheduledTestPlan } from '@/types'
import type { QualitySession } from './useQualitySession'
import { useQualityEditor } from './useQualityEditor'
import { ruleModels } from './qualityRules'
import QualityReusePanel from './QualityReusePanel.vue'
import QualityRuleFields from './QualityRuleFields.vue'

const props = defineProps<{ session: QualitySession; confirming: boolean }>()
const emit = defineEmits<{ open: []; delete: [ids: number[]]; 'delete-template': [id: number] }>()
const { t } = useI18n()
const store = useAccountQualityStore()
const { plans, groups, templates } = storeToRefs(store)
const { busy, error, canCopyRules, name, planTemplate } = props.session
const {
  draft,
  picker,
  reuse,
  editing,
  editingTemplate,
  editingPreset,
  savingPreset,
  presetName,
  copying,
  bulkEditing,
  bulkFields,
  bulkRuleIds,
  bulkProgress,
  ownershipBlocked,
  ownershipWorking,
  showForm,
  discardPrompt,
  newPlan,
  edit,
  editTemplate,
  editSelectedRules,
  copyRule,
  saveRuleAsPreset,
  editPreset,
  applySourceRule,
  applyPreset,
  selectQuestionKind,
  selectTestChannel,
  save,
  closeForm,
  removeDeleted,
  closeAfterDelete
} = useQualityEditor(
  props.session,
  () => emit('open'),
  () => props.confirming
)
const { form, ownedModelRemoved } = draft
const { reuseSourceLabel, reuseConfirmed, bulkSaveHint } = reuse
const {
  search,
  accountGroup,
  accountType,
  accountStatuses,
  accountScope,
  selectedAccounts,
  selectingAccounts,
  accounts,
  accountHasMore,
  accountListError,
  accountsLoading,
  accountsTotal,
  accountPickerError,
  accountSearchActive,
  accountDisabledReason,
  pickerAccountIds,
  refreshAccounts,
  searchAccounts,
  loadMoreAccounts,
  retryAccounts,
  selectCurrentPage,
  clearAccountSelection,
  selectMatchingAccounts
} = picker
const reuseEditingPlan = computed(() => plans.value.find((plan) => plan.id === editing.value))
const editingTemplateRecord = computed(() => templates.value.find((tpl) => tpl.id === editingTemplate.value))

const title = computed(() => {
  if (savingPreset.value) return t(editingPreset.value ? 'qualityOps.editPreset' : 'qualityOps.savePreset')
  if (copying.value) return t('qualityOps.copy')
  if (bulkEditing.value) return t('qualityOps.bulkEditTitle', { count: bulkRuleIds.value.length })
  if (editingTemplate.value) return t('qualityOps.editTemplate')
  return t(editing.value ? 'qualityOps.edit' : 'qualityOps.create')
})
const saveDisabled = computed(() => {
  if (busy.value || ownershipWorking.value || selectingAccounts.value || (editing.value && ownershipBlocked.value))
    return true
  if (bulkEditing.value)
    return (
      !bulkFields.value.length || !bulkRuleIds.value.length || (!!reuseSourceLabel.value && !reuseConfirmed.value)
    )
  return (
    !savingPreset.value &&
    !editing.value &&
    !editingTemplate.value &&
    accountScope.value !== 'all' &&
    !selectedAccounts.value.length
  )
})
defineExpose({
  newPlan,
  edit,
  editTemplate,
  editSelectedRules,
  copyRule,
  saveRuleAsPreset,
  refreshAccounts,
  removeDeleted,
  closeAfterDelete
})

function discard() {
  discardPrompt.value = false
  showForm.value = false
}
</script>

<style scoped>
.bulk-editor-intro {
  @apply badge-primary space-y-3 rounded-[18px] p-4 text-sm;
}
.bulk-editor-intro p {
  @apply leading-relaxed text-ink-muted;
}
.bulk-editor-intro summary {
  @apply cursor-pointer text-[var(--ritel-primary)];
}
.bulk-editor-intro ul {
  @apply mt-2 max-h-32 space-y-1 overflow-auto break-words text-xs text-ink-muted;
}
.bulk-fields {
  @apply grid gap-3 sm:grid-cols-2;
}
.bulk-fields label {
  @apply flex cursor-pointer items-center gap-2;
}
.template-hint {
  @apply badge-info rounded-[18px] p-3 text-sm leading-relaxed;
}
.editor-footer {
  @apply flex items-center gap-2;
}
.editor-error {
  @apply badge-danger mb-4 rounded-[18px] p-3 text-sm bg-surface-2;
}
.delete-rule {
  @apply text-sm text-[var(--ritel-danger)];
}
.quality-editor label,
.quality-editor legend {
  @apply text-sm;
}
.quality-editor .input {
  @apply w-full;
}
button:disabled {
  @apply cursor-not-allowed opacity-40;
}
@media (max-width: 640px) {
  .editor-footer {
    flex-wrap: wrap;
  }
}
</style>
