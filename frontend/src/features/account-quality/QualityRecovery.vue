<template>
  <aside v-if="action === 'restore_conflict'" class="conflict-explanation" role="note">
    <Icon name="exclamationTriangle" size="md" />
    <div v-if="detailRestoreDiagnostic" data-testid="quality-restore-diagnostic">
      <AppHeading variant="minor" as="h4">{{ t('qualityOps.restoreDiagnosticTitle') }}</AppHeading>
      <p>{{ restoreDiagnosticReason }}</p>
      <p v-if="detailRestoreDiagnostic.disposition === 'external_membership_present'">
        {{ t('qualityOps.externalMembershipHelp') }}
      </p>
      <p v-if="detailRestoreDiagnostic.scope === 'isolate_models'">
        {{ t('qualityOps.isolationRestoreRolledBack') }}
      </p>
      <details class="conflict-causes">
        <summary>{{ t('qualityOps.restoreDiagnosticEvidence') }}</summary>
        <pre class="whitespace-pre-wrap break-words text-xs">{{
          JSON.stringify(detailRestoreDiagnostic, null, 2)
        }}</pre>
      </details>
      <strong>{{ t('qualityOps.restoreDiagnosticNextStep') }}</strong>
      <QualityOwnershipReview :plan-id="planId" :disabled="!canRepair" @reconciled="store.refreshRules(true)" />
    </div>
    <div v-else>
      <AppHeading variant="minor" as="h4">{{ t('qualityOps.conflictTitle') }}</AppHeading>
      <p>{{ t(bps ? 'qualityOps.bpsConflictExplanation' : 'qualityOps.conflictExplanation') }}</p>
      <details class="conflict-causes">
        <summary>{{ t('qualityOps.conflictChecks') }}</summary>
        <ul>
          <li v-for="check in conflictChecks" :key="check">{{ t(check) }}</li>
        </ul>
      </details>
      <p class="conflict-limit">{{ t('qualityOps.conflictUnknown') }}</p>
      <strong>{{ t(bps ? 'qualityOps.bpsConflictNextStep' : 'qualityOps.conflictNextStep') }}</strong>
    </div>
  </aside>
  <div v-else-if="action" class="action-explanation">
    <Icon name="infoCircle" size="sm" />
    <p>{{ actionExplanation(action, bps) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import QualityOwnershipReview from '@/components/admin/operations/QualityOwnershipReview.vue'
import type { ScheduledTestResult } from '@/types'
import { useQualityPresentation } from './useQualityPresentation'

const props = defineProps<{
  planId: number
  action?: string
  bps: boolean
  canRepair: boolean
  result?: ScheduledTestResult | null
}>()
const { t, te } = useI18n()
const store = useAccountQualityStore()
const { actionExplanation } = useQualityPresentation()
const conflictChecks = computed(() =>
  props.bps
    ? ['qualityOps.bpsConflictOptions', 'qualityOps.bpsConflict403', 'qualityOps.bpsConflictAvailability']
    : ['qualityOps.conflictAccount', 'qualityOps.conflictMembership', 'qualityOps.conflictAvailability']
)
const detailRestoreDiagnostic = computed(() => props.result?.pelican_config?.quality_restore_diagnostic)
const restoreDiagnosticReason = computed(() => {
  const key = `qualityOps.restoreReasons.${detailRestoreDiagnostic.value?.reason}`
  return te(key) ? t(key) : t('qualityOps.restoreReasonUnknown')
})
</script>

<style scoped>
.conflict-explanation {
  @apply badge-warning mb-5 flex items-start gap-3 rounded-[18px] p-4;
}
.conflict-explanation > svg {
  @apply mt-0.5 shrink-0;
}
.conflict-explanation h4 {
  @apply mb-2;
}
.conflict-explanation p,
.conflict-explanation li,
.conflict-explanation strong {
  @apply text-xs leading-6;
}
.conflict-causes summary {
  @apply cursor-pointer text-xs font-medium leading-7;
}
.conflict-explanation ul {
  @apply my-2 list-disc pl-4;
}
.conflict-limit {
  @apply mb-2 text-[var(--ritel-gold-deep)];
}
.action-explanation {
  @apply mb-4 flex gap-2 rounded-[18px] bg-surface-2 p-3 text-xs leading-relaxed text-ink-muted;
}
.action-explanation svg {
  @apply shrink-0;
}
.conflict-explanation > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
