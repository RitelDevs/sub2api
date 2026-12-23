<template>
  <BaseDialog
    :show="!!historyPlan"
    :title="detailOperation ? t('qualityOps.roundDetail') : t('qualityOps.history')"
    placement="right"
    width="extra-wide"
    close-on-click-outside
    @close="closeDetails"
  >
    <template v-if="historyPlan">
      <div class="detail-heading">
        <span class="account-avatar">{{ detailAccountName.slice(0, 1) }}</span>
        <div>
          <AppHeading variant="subsection" as="h3">{{ detailAccountName }}</AppHeading>
          <p>
            {{ t('qualityOps.rule') }} {{ historyPlan.id }}
            <span class="mx-2">·</span>
            {{ detailOperation ? date(detailOperation.started_at) : t('qualityOps.historyHelp') }}
          </p>
        </div>
        <RouterLink class="account-management-link" to="/admin/accounts">
          {{ t('qualityOps.manageAccount') }}
          <Icon name="externalLink" size="xs" />
        </RouterLink>
      </div>
      <div v-if="detailOperation" class="round-overview">
        <div>
          <span>{{ t('qualityOps.testResult') }}</span>
          <strong
            :class="allPassed(detailOperation) ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-primary)]'"
          >
            {{ detailOperation.passed_count }} / {{ detailOperation.total_count }} {{ t('qualityOps.passed') }}
          </strong>
          <span v-if="detailOperation.skipped_count">
            {{ t('qualityOps.skippedCount', { n: detailOperation.skipped_count }) }}
          </span>
        </div>
        <div>
          <span>{{ t('qualityOps.accountAction') }}</span>
          <strong>{{ operationLabel(detailOperation) }}</strong>
        </div>
      </div>
      <QualityRecovery
        :plan-id="historyPlan.id"
        :action="detailAction"
        :bps="detailBPS"
        :result="detailOperation ?? selectedResult"
        :can-repair="canRepair"
      />
      <section v-if="detailModelResults" class="model-summary">
        <AppHeading variant="minor" as="h4">{{ t('qualityOps.roundModelAction') }}</AppHeading>
        <table data-testid="quality-model-summary">
          <thead>
            <tr>
              <th>{{ t('qualityOps.model') }}</th>
              <th>{{ t('qualityOps.testResult') }}</th>
              <th>{{ t(detailModelIsolation ? 'qualityOps.modelAction' : 'qualityOps.newCooldown') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="model in detailTestModels" :key="model">
              <td>
                <code>{{ model }}</code>
              </td>
              <td>{{ modelVerdictLabel(model) }}</td>
              <td>{{ modelCooldownLabel(model) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <dl v-if="detailOperation?.pelican_config?.quality" class="detail-policy">
        <div>
          <dt>
            {{
              t(
                detailModelCooldown
                  ? 'qualityOps.cooldownTargets'
                  : detailBPS
                    ? 'qualityOps.ruleAction'
                    : 'qualityOps.targetGroups'
              )
            }}
          </dt>
          <dd>
            {{
              detailModelCooldown
                ? detailOperation.pelican_config.quality.remove_models?.join(' / ')
                : operationGroups(detailOperation)
            }}
            <p v-if="detailModelCooldown">{{ t('qualityOps.cooldownTargetsHint') }}</p>
          </dd>
        </div>
        <div>
          <dt>{{ t(detailBPS ? 'qualityOps.bpsAutoDisableShort' : 'qualityOps.autoRestoreShort') }}</dt>
          <dd>
            {{ t(detailOperation.pelican_config.quality.auto_restore ? 'qualityOps.on' : 'qualityOps.off') }}
          </dd>
        </div>
      </dl>
      <div v-if="detailsError" class="panel-error" role="alert">
        {{ detailsError }}
        <button @click="retryDetails">{{ t('qualityOps.retry') }}</button>
      </div>
      <div v-if="detailsLoading" class="detail-loading" role="status">
        <span class="cell-skeleton" />
        <span class="cell-skeleton" />
        {{ t('qualityOps.loading') }}
      </div>
      <div v-else class="detail-grid">
        <nav class="result-navigation" :aria-label="t('qualityOps.probes')">
          <p>
            {{ t('qualityOps.probes') }}
            <span>{{ results.length }}</span>
          </p>
          <button
            v-for="(result, index) in results"
            :key="result.id"
            :class="{ selected: selectedResultId === result.id }"
            :aria-pressed="selectedResultId === result.id"
            @click="selectResult(result)"
          >
            <span>
              {{ detailOperation ? t('qualityOps.probeNumber', { n: index + 1 }) : date(result.started_at) }}
            </span>
            <code v-if="result.status && result.pelican_config?.model_id" class="text-xs break-all">
              {{ result.pelican_config.model_id }}
            </code>
            <span :class="resultTextClass(result)">{{ resultLabel(result) }}</span>
          </button>
        </nav>
        <section class="answer-detail" :aria-busy="answerLoading">
          <div v-if="answerLoading" class="detail-loading" role="status">
            <span class="cell-skeleton" />
            <span class="cell-skeleton" />
            {{ t('qualityOps.loadingAnswer') }}
          </div>
          <template v-else-if="selectedResult">
            <header class="answer-heading">
              <AppHeading variant="minor" as="h4">
                {{
                  t(isProbeResult(selectedResult) ? 'qualityOps.probeVerdictTitle' : 'qualityOps.answerAndVerdict')
                }}
              </AppHeading>
              <span class="outcome-badge" :class="resultTone(selectedResult)" data-testid="quality-result-badge">
                {{ resultLabel(selectedResult) }}
              </span>
            </header>
            <details
              v-if="selectedResult.pelican_config?.random_question"
              class="answer-reference"
              data-testid="quality-random-question-detail"
            >
              <summary>
                {{ t('qualityOps.generatedQuestion') }} · {{ selectedResult.pelican_config.random_question.id }}
              </summary>
              <pre class="whitespace-pre-wrap">{{ selectedResult.pelican_config.prompt }}</pre>
            </details>
            <div
              v-if="selectedResult.pelican_config?.question_kind === 'random_reasoning'"
              class="answer-reference"
              data-testid="quality-batch-evidence"
            >
              <template v-if="selectedResult.pelican_config.quality_batch">
                <strong>
                  {{ t('qualityOps.sharedBatch') }} · {{ selectedResult.pelican_config.quality_batch.id }}
                </strong>
                <p>{{ batchDecisionLabel(selectedResult.pelican_config.quality_batch.decision) }}</p>
                <p>
                  {{
                    t('qualityOps.batchCondition', {
                      model: selectedResult.pelican_config.model_id || '—',
                      mapped: selectedResult.pelican_config.quality_batch.mapped_model || '—',
                      effort: selectedResult.pelican_config.reasoning_effort || '—',
                      route: selectedResult.pelican_config.quality_batch.route || '—'
                    })
                  }}
                </p>
                <p>
                  {{
                    t('qualityOps.batchPeers', {
                      total: selectedResult.pelican_config.quality_batch.peer_accounts,
                      passed: selectedResult.pelican_config.quality_batch.peer_passed,
                      failed: selectedResult.pelican_config.quality_batch.peer_failed,
                      unknown: selectedResult.pelican_config.quality_batch.peer_inconclusive
                    })
                  }}
                </p>
                <p>
                  {{
                    t('qualityOps.batchWindow', {
                      from: date(selectedResult.pelican_config.quality_batch.started_at),
                      to: date(selectedResult.pelican_config.quality_batch.start_deadline)
                    })
                  }}
                </p>
              </template>
              <p v-else>{{ t('qualityOps.batchLegacy') }}</p>
            </div>
            <div v-if="selectedResult.pelican_config?.ciallo" class="answer-reference">
              <span>{{ t('qualityOps.ciallo.title') }}</span>
              <p>
                {{ selectedResult.pelican_config.ciallo.template_version }} /
                {{ selectedResult.pelican_config.ciallo.judge_version }} ·
                {{ selectedResult.pelican_config.ciallo.protocol || '—' }}
              </p>
            </div>
            <div
              v-else-if="selectedResult.status !== 'skipped' && !isProbeResult(selectedResult)"
              class="answer-reference"
            >
              <span>{{ t('qualityOps.answer') }}</span>
              <p>
                {{
                  selectedResult.pelican_config?.quality?.expected_answer ||
                  detailOperation?.pelican_config?.quality?.expected_answer ||
                  '—'
                }}
              </p>
            </div>
            <div class="response-heading">
              {{
                t(
                  selectedResult.status === 'skipped'
                    ? 'qualityOps.skipReason'
                    : isProbeResult(selectedResult)
                      ? 'qualityOps.probeDetail'
                      : 'qualityOps.actualAnswer'
                )
              }}
              <span v-if="selectedResult.latency_ms">{{ (selectedResult.latency_ms / 1000).toFixed(1) }}s</span>
            </div>
            <pre class="response-content">{{ resultContent(selectedResult) }}</pre>
            <div v-if="selectedResult.quality_judgment && !isProbeResult(selectedResult)" class="judge-reason">
              <h5>{{ t('qualityOps.judgeReason') }}</h5>
              <p>{{ judgmentReason(selectedResult) }}</p>
              <span v-if="selectedResult.quality_judgment.kind !== 'ciallo'">
                {{ selectedResult.quality_judgment.model_id || '—' }} ·
                {{
                  selectedResult.quality_judgment.kind === 'jev'
                    ? t('qualityOps.judgeJev')
                    : groupNames[selectedResult.quality_judgment.group_id || 0] ||
                      selectedResult.quality_judgment.group_id ||
                      '—'
                }}
              </span>
              <p v-if="selectedResult.quality_judgment.kind === 'jev'">
                {{ t('qualityOps.judgeJevLatency', { ms: selectedResult.quality_judgment.latency_ms ?? '—' }) }} ·
                {{ selectedResult.quality_judgment.rules_version }}
              </p>
            </div>
          </template>
          <div v-else-if="!detailsError" class="panel-empty">{{ t('qualityOps.noResults') }}</div>
        </section>
      </div>
    </template>
    <template #footer>
      <div class="detail-footer">
        <button
          class="btn btn-secondary"
          :disabled="operationIndex <= 0 || !detailOperation"
          @click="navigateOperation(-1)"
        >
          <Icon name="arrowLeft" size="sm" />
          {{ t('qualityOps.previousRound') }}
        </button>
        <span>{{ detailOperation ? `${operationIndex + 1} / ${operationCount}` : t('qualityOps.history') }}</span>
        <button
          class="btn btn-secondary"
          :disabled="!detailOperation || operationIndex < 0 || operationIndex >= operationCount - 1"
          @click="navigateOperation(1)"
        >
          {{ t('qualityOps.nextRound') }}
          <Icon name="arrowRight" size="sm" />
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { qualityUsesModelResults } from '@/utils/qualityRulePatch'
import type { ScheduledTestPlan } from '@/types'
import QualityRecovery from './QualityRecovery.vue'
import { allPassed, date } from './qualityRules'
import { useQualityPresentation } from './useQualityPresentation'
import type { QualityHistory } from './useQualityHistory'

const props = defineProps<{
  history: QualityHistory
  operationCount: number
  canRepair: boolean
  name: (plan: ScheduledTestPlan) => string
}>()
const { t } = useI18n()
const {
  groupNames,
  operationLabel,
  operationGroups,
  resultLabel,
  resultContent,
  resultTone,
  resultTextClass,
  isProbeResult,
  batchDecisionLabel,
  judgmentReason
} = useQualityPresentation()
const {
  historyPlan,
  detailOperation,
  results,
  selectedResultId,
  selectedResult,
  detailsLoading,
  answerLoading,
  detailsError,
  operationIndex,
  closeDetails,
  retryDetails,
  navigateOperation,
  selectResult,
  hasAnswer
} = props.history
const detailAccountName = computed(
  () => detailOperation.value?.account_name || (historyPlan.value ? props.name(historyPlan.value) : '')
)
const detailAction = computed(() => detailOperation.value?.quality_action || selectedResult.value?.quality_action)
const detailBPS = computed(
  () => (detailOperation.value ?? selectedResult.value)?.pelican_config?.quality?.action === 'enable_bps'
)
const detailModelIsolation = computed(
  () => detailOperation.value?.pelican_config?.quality?.action === 'isolate_models'
)
const detailModelResults = computed(() =>
  qualityUsesModelResults(detailOperation.value?.pelican_config?.quality?.action)
)
const detailModelCooldown = computed(
  () => detailOperation.value?.pelican_config?.quality?.action === 'remove_models'
)
const detailTestModels = computed(() => {
  const cfg = detailOperation.value?.pelican_config
  return cfg?.model_ids?.length ? cfg.model_ids : cfg?.model_id ? [cfg.model_id] : []
})
function modelVerdictLabel(model: string) {
  const verdict = detailOperation.value?.pelican_config?.quality_model_outcomes?.[model]
  if (verdict)
    return t(
      {
        passed: 'qualityOps.passed',
        failed: 'qualityOps.roundNotPassed',
        inconclusive: 'qualityOps.judgeUnknown',
        skipped: 'qualityOps.skipped'
      }[verdict]
    )
  const samples = results.value.filter((result) => result.status && result.pelican_config?.model_id === model)
  if (!samples.length || samples.some((result) => !hasAnswer(result.id))) return t('qualityOps.notLoaded')
  return samples.every((result) => result.status === 'success')
    ? t('qualityOps.passed')
    : resultLabel(samples.find((result) => result.status !== 'success')!)
}
function modelCooldownLabel(model: string) {
  if (detailAction.value === 'action_error') return t('qualityOps.cooldownUnconfirmed')
  const actions = detailOperation.value?.pelican_config?.quality_model_actions
  const action = actions?.[model] ?? ''
  if (detailModelIsolation.value && actions) {
    if (['models_cooled', 'model_cooldown_refreshed'].includes(action)) return t('qualityOps.modelIsolated')
    if (['restored', 'models_partially_restored'].includes(action)) return t('qualityOps.modelRestored')
    return t('qualityOps.modelUnchanged')
  }
  if (action === 'models_cooled' || action === 'model_cooldown_refreshed') return t('qualityOps.cooldownApplied')
  if (
    actions ||
    [
      'action_conflict',
      'restore_conflict',
      'stale_run',
      'account_deleted',
      'passed',
      'inconclusive',
      'no_change'
    ].includes(detailAction.value || '')
  )
    return t('qualityOps.noNewCooldown')
  return t('qualityOps.cooldownNotRecorded')
}
</script>

<style scoped>
.detail-footer .btn {
  @apply inline-flex items-center gap-2;
}
.account-avatar {
  @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px] bg-surface-3 text-xs font-semibold text-ink-muted;
}
.outcome-badge {
  @apply inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium;
}
.tone-success {
  @apply badge-success;
}
.tone-neutral {
  @apply bg-surface-3 text-ink-muted;
}
.tone-danger {
  @apply badge-primary;
}
.cell-skeleton {
  @apply block h-3 rounded bg-surface-3;
  animation: quality-pulse 1.7s ease-in-out infinite;
}
.detail-heading {
  @apply mb-5 flex items-center gap-3;
}
.detail-heading p {
  @apply mt-1 text-xs text-ink-muted;
}
.account-management-link {
  @apply ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-[var(--ritel-primary)];
}
.round-overview {
  @apply mb-5 grid grid-cols-2 divide-x rounded-[14px] bg-surface-2;
}
.round-overview > div {
  @apply p-4;
}
.round-overview span {
  @apply block text-xs text-ink-muted;
}
.round-overview strong {
  @apply mt-2 block text-sm font-semibold;
}
.detail-policy {
  @apply mb-5 space-y-2 text-xs;
}
.detail-policy > div {
  @apply flex justify-between gap-4;
}
.detail-policy dt {
  @apply shrink-0 text-ink-muted;
}
.detail-policy dd {
  @apply min-w-0 break-words text-right text-ink-muted;
}
.detail-policy dd p {
  @apply mt-1 text-ink-muted;
}
.model-summary {
  @apply mb-5 min-w-0;
}
.model-summary h4 {
  @apply mb-2;
}
.model-summary table {
  @apply w-full table-fixed text-left text-xs;
}
.model-summary th {
  @apply py-2 font-normal text-ink-muted;
}
.model-summary td {
  @apply break-words border-t py-3 pr-3;
}
.model-summary th:first-child {
  width: 42%;
}
.model-summary code {
  @apply break-all;
}
.detail-grid {
  display: grid;
  grid-template-columns: 145px minmax(0, 1fr);
  @apply gap-4;
}
.result-navigation {
  @apply max-h-[55dvh] space-y-2 overflow-y-auto;
}
.result-navigation > p {
  @apply mb-3 flex justify-between text-xs text-ink-muted;
}
.result-navigation button {
  @apply block w-full rounded-[18px] p-2.5 text-left text-xs hover:bg-surface-3 bg-surface-2;
}
.result-navigation button.selected {
  @apply badge-primary;
}
.result-navigation button span {
  @apply block;
}
.result-navigation button span + span {
  @apply mt-1.5 text-xs;
}
.answer-detail {
  @apply min-w-0 rounded-[18px] p-4 bg-surface-2;
}
.answer-heading {
  @apply mb-4 flex items-center justify-between gap-2;
}
.answer-reference {
  @apply badge-success rounded-[18px] p-3;
}
.answer-reference span {
  @apply text-xs text-[var(--ritel-leaf-deep)];
}
.answer-reference p {
  @apply mt-1 whitespace-pre-wrap break-words text-sm;
}
.response-heading {
  @apply mb-2 mt-4 flex justify-between text-ink-muted;
}
.response-content {
  @apply max-h-[40dvh] overflow-auto whitespace-pre-wrap break-words rounded-[18px] bg-surface-2 p-4 font-sans text-sm leading-7 text-ink;
}
.judge-reason {
  @apply mt-4 border-t pt-4;
}
.judge-reason p {
  @apply mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink-muted;
}
.judge-reason > span {
  @apply mt-3 block text-xs text-ink-muted;
}
.detail-loading {
  @apply space-y-4 py-8 text-xs text-ink-muted;
}
.detail-footer {
  @apply flex items-center justify-between gap-2 text-xs text-ink-muted;
}
@keyframes quality-pulse {
  50% {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cell-skeleton {
    animation: none;
  }
}
.detail-heading > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.answer-detail {
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .result-navigation {
    display: flex;
    gap: 8px;
    overflow-x: auto;
  }
  .result-navigation > p {
    display: none;
  }
  .result-navigation button {
    min-width: 100px;
  }
  .account-management-link {
    font-size: 13px;
  }
  .detail-footer .btn {
    font-size: 13px;
    padding: 8px;
  }
}
</style>
<style scoped src="./qualityPanels.css"></style>
