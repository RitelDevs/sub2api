<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { getAvailableModels, probeOpenAICodexState, type OpenAICodexStateProbeResult } from '@/api/admin/accounts'
import type { Account, AccountListItem, PelicanTestConfig, ScheduledTestResult } from '@/types'
import { questionPrompt, questionContract, stateProbeVerdict, STATE_PROBE_QUESTION, type IntelligenceQuestion } from '@/utils/intelligenceTest'
import { currentPelicanQuestionRound, preparePelicanQuestionRound } from '@/utils/pelicanQuestionRound'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { Icon } from '@/components/icons'
import Input from '@/components/common/Input.vue'
import TextArea from '@/components/common/TextArea.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AccountTestDialog from '@/features/admin-accounts/testing/AccountTestDialog.vue'
import StateProbeResults from '@/features/admin-accounts/testing/StateProbeResults.vue'
import IntelligenceTestResults from '@/features/admin-accounts/testing/IntelligenceTestResults.vue'
import IntelligenceTestStatus from '@/features/admin-accounts/testing/IntelligenceTestStatus.vue'
import { useAccountTestSession } from '@/features/admin-accounts/testing/useAccountTestSession'
import { useIntelligenceModels } from '@/features/admin-accounts/testing/useIntelligenceModels'
import { scheduledRun, useIntelligenceRuns, type TestRecord } from '@/features/admin-accounts/testing/useIntelligenceRuns'
import PelicanPromptMode from './PelicanPromptMode.vue'
import PelicanQuestionSnapshot from './PelicanQuestionSnapshot.vue'
import ScheduledTestsPanel from './ScheduledTestsPanel.vue'
import PelicanRecordsDashboard from './PelicanRecordsDashboard.vue'
import TestModelSelect from './TestModelSelect.vue'
import CialloPanel from './CialloPanel.vue'
import PersistentProbePanel from './PersistentProbePanel.vue'
import ModelTracePanel from './ModelTracePanel.vue'

const props = defineProps<{ show: boolean; account: Account | null; accounts?: AccountListItem[] }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const questionField = useId()
const { session, running, models, loadingModels, run, close } = useAccountTestSession(props, getAvailableModels)
const { defaultModel, modelId, modelOptions, reasoningLevels, reasoningEffort, reasoningOptions } =
  useIntelligenceModels(props, session, models, loadingModels)
const { runs, records, readRecords, runRound, hasDownloadable, downloadAll } = useIntelligenceRuns()

const modeLabels = {
  question: 'admin.accounts.pelicanTest.modeQuestion',
  probe: 'admin.accounts.pelicanTest.modeProbe',
  persistent: 'admin.accounts.pelicanTest.persistent.tab',
  modeltrace: 'modelTrace.tab'
}
type TestMode = keyof typeof modeLabels
const testMode = ref<TestMode>('question')
const probeSupported = computed(() => props.account?.platform === 'openai' &&
  (props.account.type === 'oauth' || props.account.type === 'setup-token'))
const probeResults = ref<OpenAICodexStateProbeResult[]>([])
const probeError = ref('')

const questionKind = ref<IntelligenceQuestion | 'ciallo'>('candy')
const prompt = ref(questionPrompt('candy'))
const promptMode = ref<'custom' | 'random'>('custom')
const questionSnapshot = ref<PelicanTestConfig | null>(null)
const questionError = ref('')
const preparingQuestion = ref(false)
const parallelCount = ref<string | number>(1)
const activeTab = ref<'results' | 'history' | 'schedule'>('results')
const viewingScheduled = ref(false)
const recordsView = ref<'account' | 'all' | null>(null)
const scheduledRecords = ref<ScheduledTestResult[]>([])
const manualQuestion = computed(() => testMode.value === 'question' && questionKind.value !== 'ciallo')
const deliveryContract = computed(() => questionKind.value === 'ciallo' ? '' : questionContract(questionKind.value))
const questionOptions = computed(() => ['candy', 'pelican', 'ciallo'].map(value => ({
  value, label: value === 'ciallo' ? t('qualityOps.ciallo.title') : t(`admin.accounts.pelicanTest.${value}Question`)
})))
const canStart = computed(() => {
  if (!session.value || preparingQuestion.value || !modelId.value.trim()) return false
  if (promptMode.value !== 'random') return Boolean(prompt.value.trim())
  const snapshot = questionSnapshot.value
  return Boolean(snapshot?.actual_prompt && snapshot.pelican_question?.round_id.startsWith('manual:'))
})
const action = computed(() => {
  if (testMode.value === 'probe') {
    return {
      testId: 'probe-start', disabled: !session.value || !probeSupported.value,
      label: t(running.value ? 'admin.accounts.pelicanTest.probe.probing' : 'admin.accounts.pelicanTest.probe.start')
    }
  }
  if (!manualQuestion.value || activeTab.value === 'schedule') return undefined
  return {
    disabled: !canStart.value,
    label: t(running.value ? 'admin.accounts.pelicanTest.generating' : 'admin.accounts.pelicanTest.start')
  }
})

watch(session, current => {
  recordsView.value = null
  preparingQuestion.value = false
  if (!current) return
  readRecords(current.accountId)
  activeTab.value = 'results'
  viewingScheduled.value = false
  scheduledRecords.value = []
  questionKind.value = 'candy'
  promptMode.value = 'custom'
  questionSnapshot.value = null
  questionError.value = ''
  prompt.value = questionPrompt('candy')
  parallelCount.value = 1
  testMode.value = 'question'
  probeResults.value = []
  probeError.value = ''
}, { immediate: true })

function handleClose() {
  close()
  emit('close')
}
function selectMode(mode: TestMode) {
  if (!running.value) testMode.value = mode
}
function selectQuestion(value: string) {
  if (running.value || (value !== 'candy' && value !== 'pelican' && value !== 'ciallo')) return
  questionKind.value = value
  promptMode.value = 'custom'
  prompt.value = value === 'ciallo' ? value : questionPrompt(value)
}
function selectPromptMode(mode: 'custom' | 'random') {
  promptMode.value = mode
  if (mode !== 'random') return
  questionSnapshot.value = currentPelicanQuestionRound(auth.user?.id ?? null)
  if (!questionSnapshot.value) void prepareQuestion()
}
async function prepareQuestion() {
  const current = session.value
  if (!current || running.value || preparingQuestion.value) return
  preparingQuestion.value = true
  questionError.value = ''
  try {
    const snapshot = await preparePelicanQuestionRound(auth.user?.id ?? null, current.signal)
    if (!current.signal.aborted) questionSnapshot.value = snapshot
  } catch {
    if (!current.signal.aborted) questionError.value = t('pelicanTests.questionBank.error')
  } finally {
    if (!current.signal.aborted) preparingQuestion.value = false
  }
}

function startTest() {
  if (!canStart.value || questionKind.value === 'ciallo') return
  const kind = questionKind.value
  return run(current => {
    viewingScheduled.value = false
    activeTab.value = 'results'
    const snapshot = promptMode.value === 'random' ? questionSnapshot.value : null
    const question = snapshot?.pelican_question
    const value = Number(parallelCount.value)
    const count = Number.isFinite(value) ? Math.min(8, Math.max(1, Math.floor(value))) : 1
    parallelCount.value = count
    return runRound(current, {
      questionKind: kind, modelId: modelId.value.trim(), reasoningEffort: reasoningEffort.value,
      prompt: question?.prompt || prompt.value.trim(),
      actualPrompt: snapshot?.actual_prompt || `${prompt.value.trim()}\n\n${deliveryContract.value}`,
      pelicanQuestion: question ? JSON.parse(JSON.stringify(question)) : undefined
    }, count)
  })
}

function startProbe() {
  if (!probeSupported.value) return
  return run(async ({ accountId, signal }) => {
    probeError.value = ''
    try {
      const result = await probeOpenAICodexState(accountId, modelId.value, { signal })
      if (!signal.aborted) probeResults.value = [result, ...probeResults.value].slice(0, 5)
    } catch (error) {
      if (signal.aborted) return
      const message = (error as { message?: unknown } | null)?.message
      probeError.value = typeof message === 'string' && message ? message : t('admin.accounts.pelicanTest.failed')
    }
  })
}

function openManualResults() {
  if (running.value) return
  viewingScheduled.value = false
  runs.value = []
  activeTab.value = 'results'
}

function previewScheduled(result: ScheduledTestResult) {
  if (running.value) return
  const config = result.pelican_config
  if (config) {
    modelId.value = config.model_id || modelId.value
    // A server-generated question must not replace the editable manual prompt.
    const kind = config.question_kind
    if (kind !== STATE_PROBE_QUESTION && kind !== 'random_reasoning' && kind !== 'ciallo') {
      questionKind.value = kind || 'pelican'
      prompt.value = config.prompt
      promptMode.value = config.prompt_mode || 'custom'
      questionSnapshot.value = config.pelican_question ? JSON.parse(JSON.stringify(config)) : null
      reasoningEffort.value = config.reasoning_effort
      parallelCount.value = config.parallel_count
    }
  }
  runs.value = [scheduledRun(result)]
  viewingScheduled.value = true
  activeTab.value = 'results'
}

function loadRecord(record: TestRecord) {
  if (running.value) return
  questionKind.value = record.questionKind || 'pelican'
  prompt.value = record.prompt
  promptMode.value = record.pelicanQuestion ? 'random' : 'custom'
  questionSnapshot.value = record.pelicanQuestion ? {
    prompt: record.prompt, reasoning_effort: record.reasoningEffort, parallel_count: record.runs.length,
    pelican_question: record.pelicanQuestion, actual_prompt: record.actualPrompt
  } : null
  modelId.value = record.modelId
  reasoningEffort.value = record.reasoningEffort || 'medium'
  runs.value = record.runs.map(item => ({
    ...item, questionKind: item.questionKind || record.questionKind || 'pelican',
    modelId: item.modelId || record.modelId, reasoningEffort: item.reasoningEffort || record.reasoningEffort
  }))
  viewingScheduled.value = false
  activeTab.value = 'results'
}
</script>

<template>
  <PelicanRecordsDashboard v-if="recordsView" :key="recordsView" :accounts="accounts || []" :account="account"
    :manual-record="records[0] || null" :account-only="recordsView === 'account'"
    @show-all="recordsView = 'all'" @close="recordsView = null" />
  <AccountTestDialog
    :show="show" :title="t('admin.accounts.pelicanTest.title')" :account="account" icon="brain" width="full"
    :fullscreen="viewingScheduled && testMode === 'question'" :running="running" :close-disabled="running"
    :action="action" @close="handleClose" @start="testMode === 'probe' ? startProbe() : startTest()"
  >
    <template #subtitle>{{ account?.platform }} · {{ t('admin.accounts.pelicanTest.subtitle') }}</template>
    <template #badge>
      <StatusBadge v-if="manualQuestion" status="no-scoring" tone="warning" :label="t('admin.accounts.pelicanTest.noScoring')" />
    </template>
    <template #secondary>
      <button v-if="manualQuestion" type="button" class="btn btn-secondary mr-auto" :disabled="running || !hasDownloadable" @click="downloadAll">
        <Icon name="download" size="sm" /> {{ t('admin.accounts.pelicanTest.downloadAll') }}
      </button>
    </template>

    <!-- The dismissible notice is a separate button, never nested in a mode button. -->
    <div class="flex flex-wrap items-center gap-1" role="group" :aria-label="t('admin.accounts.pelicanTest.title')">
      <div v-for="(label, mode) in modeLabels" :key="mode" class="tabs flex-auto items-center">
        <button type="button" :data-testid="`mode-${mode}`" :aria-pressed="testMode === mode" :disabled="running"
          class="tab disabled:opacity-50" :class="{ 'tab-active': testMode === mode }" @click="selectMode(mode)">
          {{ t(label) }}
        </button>
        <NewFeatureBadge v-if="mode === 'persistent'" :notice-id="NEW_FEATURE_NOTICES.persistentProbe" :user-id="auth.user?.id" />
      </div>
    </div>

    <div v-if="testMode === 'probe'" class="space-y-4" data-testid="probe-panel">
      <p class="text-sm text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.intro') }}</p>
      <p class="text-sm text-ink-muted" data-testid="probe-schedule-hint">{{ t('admin.accounts.pelicanTest.probe.scheduleHint') }}</p>
      <div v-if="!probeSupported" class="badge-warning rounded-[18px] px-3 py-2 text-sm" data-testid="probe-unsupported">
        {{ t('admin.accounts.pelicanTest.probe.unsupported') }}
      </div>
      <div class="max-w-sm">
        <TestModelSelect id="probe-model" v-model="modelId" :label="t('admin.accounts.pelicanTest.probe.model')"
          :options="modelOptions" :disabled="running" :hint="t('admin.accounts.pelicanTest.probe.modelHint')" />
      </div>
    </div>
    <template v-else-if="testMode === 'persistent'">
      <PersistentProbePanel v-if="show && account" :key="account.id" v-model:model-id="modelId" :model-options="modelOptions"
        :account-id="account.id" :supported="probeSupported" @running="running = $event" />
    </template>
    <template v-else-if="testMode === 'modeltrace'">
      <ModelTracePanel v-if="show && account" :key="account.id" v-model:model-id="modelId" :account="account"
        :model-options="modelOptions" :reasoning-levels="reasoningLevels" @running="running = $event" />
    </template>
    <template v-else>
      <div>
        <div class="mb-1.5 flex items-center gap-2">
          <label :for="questionField" class="input-label">{{ t('admin.accounts.pelicanTest.question') }}</label>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.ciallo" :user-id="auth.user?.id" />
        </div>
        <select :id="questionField" class="input" data-testid="question-select" :value="questionKind" :disabled="running"
          @change="selectQuestion(($event.target as HTMLSelectElement).value)">
          <option v-for="item in questionOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <p v-if="questionKind === 'candy'" class="input-hint mt-2">{{ t('admin.accounts.pelicanTest.candyHint') }}</p>
      </div>
      <template v-if="questionKind === 'ciallo'">
        <CialloPanel v-if="show && account" :key="account.id" v-model:model-id="modelId" :account="account"
          :model-options="modelOptions" :reasoning-levels="reasoningLevels" @running="running = $event" />
      </template>
      <template v-else>
        <template v-if="questionKind === 'pelican'">
          <PelicanPromptMode :model-value="promptMode" :disabled="running || preparingQuestion" @update:model-value="selectPromptMode" />
          <template v-if="promptMode === 'random'">
            <button type="button" class="btn btn-secondary" data-testid="pelican-next-round" :disabled="running || preparingQuestion" @click="prepareQuestion">
              {{ t('pelicanTests.questionBank.next') }}
            </button>
            <p v-if="questionError" role="alert">{{ questionError }}</p>
            <PelicanQuestionSnapshot v-if="questionSnapshot" :question="questionSnapshot.pelican_question" :actual-prompt="questionSnapshot.actual_prompt" />
          </template>
        </template>
        <div class="grid grid-cols-1 gap-4" :class="{ 'lg:grid-cols-[minmax(0,1fr)_280px]': promptMode !== 'random' }">
          <TextArea v-if="promptMode !== 'random'" v-model="prompt" :label="t('admin.accounts.pelicanTest.promptLabel')"
            :disabled="running" :rows="5" :hint="t('admin.accounts.pelicanTest.promptHint')" />
          <div class="space-y-3">
            <TestModelSelect id="question-model" :key="account?.id" v-model="modelId" :label="t('admin.accounts.pelicanTest.model')"
              :options="modelOptions" :disabled="running" :hint="t('admin.accounts.pelicanTest.modelHint', { model: defaultModel })" />
            <label class="input-label block">{{ t('admin.accounts.pelicanTest.reasoning') }}
              <select v-model="reasoningEffort" class="input mt-1.5" :disabled="running || !reasoningOptions.length">
                <option v-for="item in reasoningOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </label>
            <Input v-model="parallelCount" type="number" :label="t('admin.accounts.pelicanTest.parallel')"
              :disabled="running" :hint="t('admin.accounts.pelicanTest.parallelHint')" />
          </div>
        </div>
        <div class="flex items-start gap-2 rounded-[18px] bg-surface-2 px-3 py-2 text-sm text-ink-muted">
          <Icon name="shield" size="sm" class="mt-0.5 shrink-0 text-[var(--ritel-leaf-deep)]" />
          <span>{{ deliveryContract }}</span>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="tabs flex-wrap">
            <button type="button" class="tab" :class="{ 'tab-active': activeTab === 'results' }" :disabled="running" @click="openManualResults">
              {{ t(viewingScheduled ? 'admin.accounts.pelicanTest.scheduledPreview' : 'admin.accounts.pelicanTest.results') }}
            </button>
            <button type="button" class="tab" data-testid="open-records" @click="recordsView = 'account'">
              {{ t('admin.accounts.pelicanTest.history') }}<span v-if="records.length">({{ records.length }})</span>
            </button>
            <button type="button" class="tab" :class="{ 'tab-active': activeTab === 'schedule' }" @click="activeTab = 'schedule'">
              {{ t('admin.accounts.pelicanTest.schedule') }}
            </button>
          </div>
          <span v-if="running" role="status" class="flex items-center gap-1.5 text-sm text-[var(--ritel-primary)]">
            <Icon name="refresh" size="sm" class="animate-spin" />
            {{ t('admin.accounts.pelicanTest.running', { count: runs.length }) }}
          </span>
        </div>
        <ScheduledTestsPanel v-if="show && account && activeTab === 'schedule'" :key="account.id" show embedded
          :account-id="account.id" :default-model="modelId" :model-options="[{ value: modelId, label: modelId }]"
          :pelican-config="{ question_kind: questionKind, prompt_mode: promptMode, prompt, reasoning_effort: reasoningEffort, parallel_count: Number(parallelCount) }"
          :disabled="running" @preview="previewScheduled" @history="scheduledRecords = $event" />
        <div v-else-if="activeTab === 'history'" class="space-y-2">
          <button v-for="result in scheduledRecords" :key="`scheduled-${result.id}`" type="button"
            class="flex w-full flex-wrap items-center justify-between rounded-[18px] bg-surface-2 px-3 py-2 text-left hover:bg-surface-3"
            @click="previewScheduled(result)">
            <span class="min-w-0">
              <span class="block text-sm font-medium text-ink">
                {{ t('admin.accounts.pelicanTest.sourceScheduled') }} · {{ result.pelican_config?.model_id || modelId }} / {{ result.pelican_config?.reasoning_effort || reasoningEffort }}
              </span>
              <span class="mt-0.5 block text-sm text-ink-muted">
                {{ formatTimestamp(result.started_at) }} · {{ t('admin.accounts.pelicanTest.duration') }} {{ (result.latency_ms / 1000).toFixed(1) }} s
              </span>
            </span>
            <IntelligenceTestStatus :verdict="stateProbeVerdict(result)" :status="result.status" />
          </button>
          <button v-for="record in records" :key="record.id" type="button" class="block w-full rounded-[18px] bg-surface-2 px-3 py-2 text-left" @click="loadRecord(record)">
            <span class="block text-sm font-medium text-ink">{{ t('admin.accounts.pelicanTest.sourceManual') }} · {{ record.modelId }} / {{ record.reasoningEffort }}</span>
            <span class="mt-0.5 block text-sm text-ink-muted">{{ formatTimestamp(record.createdAt) }} · {{ record.runs.length }} {{ t('admin.accounts.pelicanTest.outputs') }}</span>
          </button>
          <div v-if="!scheduledRecords.length && !records.length" class="rounded-[18px] bg-surface-2 py-10 text-center text-sm text-ink-muted">
            {{ t('admin.accounts.pelicanTest.noHistory') }}
          </div>
        </div>
      </template>
    </template>
    <template v-if="testMode === 'probe'" #results>
      <StateProbeResults :results="probeResults" :running="running" :error="probeError" />
    </template>
    <template v-else-if="manualQuestion && activeTab === 'results'" #results>
      <IntelligenceTestResults :runs="runs" />
    </template>
  </AccountTestDialog>
</template>
