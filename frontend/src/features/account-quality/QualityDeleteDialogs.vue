<template>
  <BaseDialog
    :show="!!deleteTargets.length"
    :title="t('qualityOps.deleteRulesTitle', { count: deleteTargets.length })"
    width="normal"
    :close-on-escape="!deleting"
    :show-close-button="!deleting"
    @close="!deleting && (deleteTargets = [])"
  >
    <p class="text-sm text-ink-muted">
      {{
        deleteTargets.length > 1
          ? t('qualityOps.bulkDeleteConfirm', { count: deleteTargets.length })
          : t('qualityOps.deleteConfirm')
      }}
    </p>
    <ul class="mt-3 max-h-48 space-y-1 overflow-auto break-words text-sm" data-testid="quality-delete-targets">
      <li v-for="plan in deleteTargets" :key="plan.id">
        {{ name(plan) }} · {{ t('qualityOps.rule') }} #{{ plan.id }}
      </li>
    </ul>
    <div v-for="plan in deleteReviewTargets" :key="plan.id" class="mt-3" :data-delete-review="plan.id">
      <AppHeading variant="minor" as="h4">{{ t('qualityOps.rule') }} #{{ plan.id }}</AppHeading>
      <QualityOwnershipReview
        :plan-id="plan.id"
        deleting
        :disabled="deleting || !canRepair"
        @deletable="deleteReady[plan.id] = $event"
        @deletion-fence="deleteFences[plan.id] = $event"
        @reconciled="store.refreshRules(true)"
      />
    </div>
    <p v-if="deleteProgress" class="mt-3 text-sm" role="status">{{ deleteProgress }}</p>
    <p v-if="deleteError" class="editor-error mt-3" role="alert" data-testid="quality-delete-error">
      {{ deleteError }}
    </p>
    <template #footer>
      <div class="flex justify-end gap-2">
        <button
          class="btn btn-secondary"
          :disabled="deleting"
          data-testid="quality-cancel-delete"
          @click="deleteTargets = []"
        >
          {{ t('qualityOps.cancel') }}
        </button>
        <button
          class="bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)] btn hover:brightness-110"
          :disabled="deleting || reviewPending"
          data-testid="quality-confirm-delete"
          @click="confirmDelete"
        >
          {{ deleting ? t('qualityOps.deleting') : t('qualityOps.delete') }}
        </button>
      </div>
    </template>
  </BaseDialog>
  <BaseDialog
    :show="!!templateDeleteTarget"
    :title="t('qualityOps.deleteTemplate')"
    width="narrow"
    :close-on-escape="!templateDeleting"
    @close="!templateDeleting && (templateDeleteTarget = null)"
  >
    <p class="text-sm text-ink-muted">{{ t('qualityOps.deleteTemplateConfirm') }}</p>
    <p class="mt-3 font-medium">{{ templateDeleteTarget ? templateFilterSummary(templateDeleteTarget) : '' }}</p>
    <template v-if="templateDeleteTarget?.plan_ids.length">
      <label class="mt-4 flex items-start gap-2 text-sm">
        <input
          v-model="deletePlansWithTemplate"
          type="checkbox"
          class="mt-0.5"
          data-testid="quality-delete-template-plans"
        />
        {{ t('qualityOps.deleteTemplatePlans', { count: templateDeleteTarget.plan_ids.length }) }}
      </label>
      <p v-if="deletePlansWithTemplate" class="mt-2 text-xs text-[var(--ritel-gold-deep)]">
        {{ t('qualityOps.deleteTemplatePlansWarning') }}
      </p>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2">
        <button class="btn btn-secondary" :disabled="templateDeleting" @click="templateDeleteTarget = null">
          {{ t('qualityOps.cancel') }}
        </button>
        <button
          class="bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)] btn hover:brightness-110"
          :disabled="templateDeleting"
          data-testid="quality-confirm-delete-template"
          @click="confirmTemplateDelete"
        >
          {{ t('qualityOps.delete') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import QualityOwnershipReview from '@/components/admin/operations/QualityOwnershipReview.vue'
import { useQualityPresentation } from './useQualityPresentation'
import type { QualityDeletion } from './useQualityDeletion'
import type { ScheduledTestPlan } from '@/types'

const props = defineProps<{
  deletion: QualityDeletion
  name: (plan: ScheduledTestPlan) => string
  canRepair: boolean
}>()
const { t } = useI18n()
const store = useAccountQualityStore()
const { templateFilterSummary } = useQualityPresentation()
const {
  deleting,
  deleteTargets,
  deleteReviewTargets,
  reviewPending,
  deleteReady,
  deleteFences,
  deleteError,
  deleteProgress,
  templateDeleteTarget,
  templateDeleting,
  deletePlansWithTemplate,
  confirmDelete,
  confirmTemplateDelete
} = props.deletion
</script>

<style scoped>
.editor-error {
  @apply badge-danger mb-4 rounded-[18px] p-3 text-sm bg-surface-2;
}
button:disabled {
  @apply cursor-not-allowed opacity-40;
}
</style>
