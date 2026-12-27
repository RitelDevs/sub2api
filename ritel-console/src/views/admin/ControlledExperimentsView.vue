<template>
  <AppLayout :title="t('controlledExperiments.title')">
    <template #actions>
      <RefreshButton :label="t('controlledExperiments.refresh')" :disabled="loading || busy" @click="refresh" />
    </template>
    <div class="open-page">
      <p v-if="error" role="alert" class="rounded-2xl bg-surface-2 p-3 text-sm text-[var(--ritel-danger)]">{{ error }}</p>

      <details class="card min-w-0" :open="!report">
        <summary class="p-5 font-semibold">{{ t('controlledExperiments.newRun') }}</summary>
        <form class="space-y-5 p-5" @submit.prevent="create">
          <div class="grid gap-4 md:grid-cols-3">
            <label class="experiment-field">{{ t('controlledExperiments.name') }}<input v-model="form.name" required maxlength="100" class="input" /></label>
            <label class="experiment-field">{{ t('controlledExperiments.model') }}<input v-model="form.model" required maxlength="100" class="input font-mono" /></label>
            <label class="experiment-field">{{ t('controlledExperiments.effort') }}<select v-model="form.reasoning_effort" class="input"><option v-for="effort in efforts" :key="effort">{{ effort }}</option></select></label>
            <label class="experiment-field">{{ t('controlledExperiments.split') }}<select v-model="form.split" class="input" data-testid="experiment-split"><option value="screen">{{ t('controlledExperiments.screen') }}</option><option value="confirm">{{ t('controlledExperiments.confirm') }}</option></select></label>
            <label class="experiment-field">{{ t('controlledExperiments.repetitions') }}<input v-model.number="form.repetitions" type="number" min="1" max="3" required class="input" /></label>
            <label class="experiment-field">{{ t('controlledExperiments.timeout') }}<input v-model.number="form.timeout_seconds" type="number" min="30" max="720" required class="input" /></label>
          </div>
          <fieldset class="space-y-3">
            <legend class="mb-2 text-sm font-semibold">{{ t('controlledExperiments.routes') }}</legend>
            <div v-for="(route, index) in form.routes" :key="index" class="flex flex-wrap items-center gap-3">
              <span class="w-6 text-sm text-muted">{{ index + 1 }}</span>
              <label class="block min-w-0 min-w-48 flex-1">
                <span class="mb-1 block text-xs text-ink">{{ t('controlledExperiments.account') }}</span>
                <select v-model.number="route.account_id" class="input min-w-48 flex-1" required :aria-label="t('controlledExperiments.account')" data-testid="experiment-account">
                <option :value="0" disabled>{{ t('controlledExperiments.account') }}</option>
                <option v-for="account in accounts" :key="account.id" :value="account.id">#{{ account.id }} · {{ account.name }}</option>
              </select>
              </label>
              <label class="block min-w-0 min-w-48 flex-1">
                <span class="mb-1 block text-xs text-ink">{{ t('controlledExperiments.channel') }}</span>
                <select v-model="route.channel" class="input min-w-48 flex-1" :aria-label="t('controlledExperiments.channel')"><option v-for="channel in channels" :key="channel" :value="channel">{{ channelLabel(channel) }}</option></select>
              </label>
              <button type="button" class="btn btn-secondary" :disabled="form.routes.length === 1" @click="form.routes.splice(index, 1)">{{ t('controlledExperiments.remove') }}</button>
            </div>
            <button type="button" class="btn btn-secondary" :disabled="form.routes.length >= 4" @click="form.routes.push({ account_id: 0, channel: 'native_http' })">{{ t('controlledExperiments.addRoute') }}</button>
            <p class="text-xs leading-5 text-muted">{{ t('controlledExperiments.channelHint') }}</p>
            <p v-if="form.routes.some(route => route.channel === 'native_ws')" class="rounded-2xl bg-[var(--ritel-orange-container)] p-3 text-sm leading-6 text-[var(--ritel-orange-deep)]" data-testid="experiment-ws-prerequisite">{{ t('controlledExperiments.wsPrerequisiteHint') }}</p>
          </fieldset>
          <fieldset>
            <legend class="mb-3 text-sm font-semibold">{{ t('controlledExperiments.tasks') }} · {{ t('controlledExperiments.selected', { count: selectedTasks.length }) }}</legend>
            <div class="mb-3 flex gap-3 text-sm"><button type="button" class="text-[var(--ritel-primary)]" @click="selectAll">{{ t('controlledExperiments.selectAll') }}</button><button type="button" class="text-muted" @click="form.task_ids = []">{{ t('controlledExperiments.selectNone') }}</button></div>
            <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              <div v-for="task in splitTasks" :key="task.id" class="min-w-0 rounded-2xl bg-surface-2 p-4">
                <label class="flex items-center gap-2 text-sm"><input v-model="form.task_ids" type="checkbox" :value="task.id" /><span class="font-medium">{{ task.id }}</span><span class="ml-auto text-xs text-muted">{{ t(`controlledExperiments.${task.category}`) }}</span></label>
                <details class="mt-2 text-xs text-muted"><summary>{{ task.family }} · {{ t('controlledExperiments.turns', { count: task.max_turns }) }}</summary><pre class="experiment-content mt-2 max-h-52">{{ task.prompt }}</pre></details>
              </div>
            </div>
          </fieldset>
          <div class="min-w-0 rounded-2xl bg-surface-2 p-4">
            <label class="experiment-field max-w-xs">{{ t('controlledExperiments.maxCalls') }}<input v-model.number="form.max_calls" type="number" min="1" max="300" required class="input" data-testid="experiment-budget" /></label>
            <p class="mt-3 text-sm" data-testid="experiment-planned">{{ t('controlledExperiments.planned', { count: plannedCalls }) }}</p>
            <p v-if="form.max_calls < plannedCalls" class="mt-2 text-sm text-[var(--ritel-orange-deep)]">{{ t('controlledExperiments.limited') }}</p>
            <p class="mt-2 text-xs leading-5 text-muted">{{ t('controlledExperiments.budgetHint') }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-4"><button type="submit" class="btn btn-primary" :disabled="busy || loading || !validForm" data-testid="experiment-create">{{ t('controlledExperiments.save') }}</button><p class="text-xs text-muted">{{ t('controlledExperiments.draftHint') }}</p></div>
        </form>
      </details>

      <div class="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside class="min-w-0 rounded-2xl bg-surface-2 p-4">
          <AppHeading variant="section" as="h2" class="mb-4">{{ t('controlledExperiments.history') }}</AppHeading>
          <p v-if="!runs.length" class="py-6 text-sm text-muted">{{ loading ? t('controlledExperiments.loading') : t('controlledExperiments.empty') }}</p>
          <DocumentRows :items="runs" item-key="id" :estimate-height="112" item-class="pb-2"><template #default="{ item: run }"><button class="w-full rounded-2xl p-3 text-left text-sm" :aria-pressed="selectedId === run.id" :class="selectedId === run.id ? 'bg-brand-selected' : 'bg-surface-2'" @click="selectRun(run.id)">
            <strong class="block truncate">#{{ run.id }} · {{ run.name }}</strong><span class="mt-1 block text-xs text-muted">{{ stateLabel(run.status) }} · {{ run.reserved_calls }}/{{ run.max_calls }}</span><time class="mt-1 block text-xs text-muted">{{ date(run.created_at) }}</time>
          </button></template></DocumentRows>
          <InfiniteListSentinel :loading="loading || runList.loading.value || runList.loadingMore.value || runList.refreshing.value" :error="runList.error.value" :has-more="runList.hasMore.value" @load-more="runList.loadMore" @retry="runList.retry" />
        </aside>
        <section v-if="report" class="min-w-0 space-y-5" aria-live="polite">
          <div class="card min-w-0 p-5 [overflow-wrap:anywhere]">
            <div class="flex flex-wrap items-center justify-between gap-3"><div><AppHeading variant="section" as="h2">#{{ report.run.id }} · {{ report.run.name }}</AppHeading><p class="mt-1 text-sm text-muted">{{ stateLabel(report.run.status) }} · {{ t('controlledExperiments.budget', { used: report.run.reserved_calls, limit: report.run.max_calls }) }}</p></div><button class="btn btn-secondary" @click="exportReport">{{ t('controlledExperiments.export') }}</button></div>
            <p class="mt-4 break-words text-sm"><span class="text-muted">{{ t('controlledExperiments.configuration') }}</span> · <code>{{ report.run.spec.model }}</code> · {{ report.run.spec.reasoning_effort }} · {{ report.run.spec.suite_version }} · {{ t('controlledExperiments.repetitions') }} {{ report.run.spec.repetitions }}</p>
            <p v-if="report.run.stop_reason" class="mt-2 text-xs text-muted">{{ report.run.stop_reason }}</p>
            <div class="mt-4 flex flex-wrap gap-3">
              <button v-if="report.run.status === 'draft'" class="btn btn-primary" :disabled="busy" data-testid="experiment-start" @click="start">{{ t('controlledExperiments.start', { count: report.run.max_calls }) }}</button>
              <button v-if="report.run.status === 'running' || report.run.status === 'draft'" class="btn btn-secondary" :disabled="busy" @click="stop">{{ t('controlledExperiments.stop') }}</button>
            </div>
          </div>
          <div class="grid gap-4 xl:grid-cols-2">
            <article v-for="summary in report.routes" :key="summary.route_index" class="card min-w-0 p-5 [overflow-wrap:anywhere]">
              <AppHeading variant="subsection" as="h3">{{ routeLabel(summary.route_index) }}</AppHeading>
              <p class="mt-2 break-words text-xs text-muted" data-testid="experiment-frozen-route">{{ t('controlledExperiments.mappedModel') }}: {{ report.run.spec.routes[summary.route_index].mapped_model }} · {{ t('controlledExperiments.parentAccount') }}: {{ report.run.spec.routes[summary.route_index].parent_account_id ?? '—' }} · {{ t('controlledExperiments.proxy') }}: {{ report.run.spec.routes[summary.route_index].proxy_id ?? '—' }}</p>
              <p class="mt-1 text-sm text-muted">{{ t('controlledExperiments.eligibility') }} · {{ stateLabel(summary.eligibility) }}</p>
              <p v-if="preflightFor(summary.route_index)" class="mt-2 break-words text-xs text-muted">{{ t('controlledExperiments.preflight') }}: {{ preflightLabel(preflightFor(summary.route_index)?.reason || '') }} · {{ t('controlledExperiments.catalog') }}: {{ preflightFor(summary.route_index)?.catalog }}</p>
              <div v-if="preflightFor(summary.route_index)?.available === false" class="mt-3 rounded-2xl bg-[var(--ritel-orange-container)] p-3 text-sm leading-6 text-[var(--ritel-orange-deep)]" data-testid="experiment-route-blocked">
                <p class="font-medium">{{ t('controlledExperiments.routeNotExecuted') }}</p>
                <p v-if="preflightFor(summary.route_index)?.reason === 'websocket_not_enabled'">{{ t('controlledExperiments.wsPrerequisiteHint') }}</p>
              </div>
              <dl class="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div><dt class="text-muted">{{ t('controlledExperiments.completed') }}</dt><dd class="mt-1 text-lg font-semibold">{{ summary.completed_calls }} / {{ summary.calls }}</dd></div>
                <div><dt class="text-muted">{{ t('controlledExperiments.score') }}</dt><dd class="mt-1 text-lg font-semibold" data-testid="experiment-score">{{ percentage(summary.mean_score) }}</dd></div>
                <div><dt class="text-muted">{{ t('controlledExperiments.protocol') }}</dt><dd>{{ summary.protocol_failures }}</dd></div>
                <div><dt class="text-muted">{{ t('controlledExperiments.unknown') }}</dt><dd>{{ summary.unknown_calls }}</dd></div>
                <div><dt class="text-muted">{{ t('controlledExperiments.passed') }}</dt><dd>{{ summary.passed_tasks }} / {{ summary.graded_tasks }}</dd></div>
                <div><dt class="text-muted">{{ t('controlledExperiments.cost') }}</dt><dd>${{ formatDisplayAmount(summary.cost_usd, 2) }} <span v-if="summary.cost_incomplete" class="text-xs text-[var(--ritel-orange-deep)]">{{ t('controlledExperiments.incompleteCost') }}</span></dd></div>
              </dl>
              <p class="mt-4 text-xs text-muted">{{ t('controlledExperiments.coverage', { done: summary.graded_tasks, total: (report.run.spec.tasks?.length || 0) * report.run.spec.repetitions }) }}</p>
            </article>
          </div>
          <article v-if="report.comparisons.length" class="card min-w-0 p-5 [overflow-wrap:anywhere]">
            <AppHeading variant="subsection" as="h3">{{ t('controlledExperiments.comparisons') }}</AppHeading><p class="mb-4 mt-2 text-xs leading-5 text-muted">{{ t('controlledExperiments.comparisonHint') }}</p>
            <div class="overflow-x-auto"><table class="ops-rows experiment-table"><thead><tr><th>{{ t('controlledExperiments.pair') }}</th><th>{{ t('controlledExperiments.paired') }}</th><th>{{ t('controlledExperiments.excluded') }}</th><th>{{ t('controlledExperiments.leftScore') }}</th><th>{{ t('controlledExperiments.rightScore') }}</th><th>{{ t('controlledExperiments.difference') }}</th></tr></thead><tbody><tr v-for="pair in report.comparisons" :key="`${pair.left}/${pair.right}`"><td :data-label="t('controlledExperiments.pair')">{{ pair.left + 1 }} ↔ {{ pair.right + 1 }}</td><td :data-label="t('controlledExperiments.paired')">{{ pair.paired_tasks }}</td><td :data-label="t('controlledExperiments.excluded')">{{ pair.excluded_tasks }}</td><td :data-label="t('controlledExperiments.leftScore')">{{ percentage(pair.left_mean) }}</td><td :data-label="t('controlledExperiments.rightScore')">{{ percentage(pair.right_mean) }}</td><td :data-label="t('controlledExperiments.difference')">{{ percentage(pair.mean_difference) }}</td></tr></tbody></table></div>
          </article>
          <article class="card min-w-0 p-5 [overflow-wrap:anywhere]">
            <AppHeading variant="subsection" as="h3" class="mb-4">{{ t('controlledExperiments.submissions') }}</AppHeading>
            <div class="overflow-x-auto overflow-y-hidden"><table class="ops-rows experiment-table"><thead><tr><th>{{ t('controlledExperiments.sequence') }}</th><th>{{ t('controlledExperiments.task') }}</th><th>{{ t('controlledExperiments.actual') }}</th><th>{{ t('controlledExperiments.result') }}</th><th>{{ t('controlledExperiments.score') }}</th><th>{{ t('controlledExperiments.evidence') }}</th></tr></thead><DocumentRows as="tbody" :items="report.attempts" item-key="sequence" :colspan="6" :estimate-height="100" :item-attrs="() => ({ 'data-testid': 'experiment-attempt' })">
              <template #default="{ item: attempt }">
                <td :data-label="t('controlledExperiments.sequence')">{{ attempt.sequence }}</td><td :data-label="t('controlledExperiments.task')"><div>{{ attempt.phase === 'eligibility' ? t('controlledExperiments.eligibilityProbe') : attempt.task_id }}</div><div class="text-xs text-muted">{{ attempt.repetition }} / {{ attempt.turn }}</div></td>
                <td :data-label="t('controlledExperiments.actual')"><div>{{ attempt.route_index + 1 }} · {{ attempt.diagnostic.actual_channel ? channelLabel(attempt.diagnostic.actual_channel) : '—' }}</div><code class="text-xs">{{ attempt.diagnostic.response_model || '—' }}</code></td>
                <td :data-label="t('controlledExperiments.result')"><span :class="attempt.status === 'completed' ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-orange-deep)]'">{{ stateLabel(attempt.status) }}</span><div class="mt-1 text-xs text-muted">{{ t('controlledExperiments.duration', { seconds: (attempt.diagnostic.duration_ms / 1000).toFixed(1) }) }}</div></td>
                <td :data-label="t('controlledExperiments.score')">{{ attempt.phase === 'task' && attempt.grade ? percentage(attempt.grade.score) : t('controlledExperiments.noScore') }}<div v-if="attempt.grade" class="mt-1 max-w-44 break-words text-xs text-muted">{{ attempt.grade.reason }}</div></td>
                <td :data-label="t('controlledExperiments.evidence')"><details><summary class="text-xs">{{ attempt.diagnostic.code || attempt.status }}</summary><div class="min-w-0 space-y-3 py-3 sm:min-w-60"><pre class="experiment-content max-h-80">{{ JSON.stringify(attempt.diagnostic, null, 2) }}</pre><details v-if="promptFor(attempt.task_id)"><summary>{{ t('controlledExperiments.prompt') }}</summary><pre class="experiment-content mt-2 max-h-60">{{ promptFor(attempt.task_id) }}</pre></details><strong class="block text-xs">{{ t('controlledExperiments.answer') }}</strong><pre class="experiment-content max-h-60">{{ attempt.answer || '—' }}</pre><template v-if="attempt.tool_trace?.length"><strong class="block text-xs">{{ t('controlledExperiments.localTools') }}</strong><pre class="experiment-content max-h-60">{{ JSON.stringify(attempt.tool_trace, null, 2) }}</pre></template></div></details></td>
              </template>
            </DocumentRows></table></div>
          </article>
        </section>
        <div v-else class="open-section text-sm text-muted">{{ t('controlledExperiments.selectRun') }}</div>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import DocumentRows from '@/components/common/DocumentRows.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { list as listAccounts } from '@/api/admin/accounts'
import { controlledExperimentsAPI, type ExperimentChannel, type ExperimentInput, type ExperimentReport, type ExperimentRun, type ExperimentTask } from '@/api/admin/controlledExperiments'

const { t, te } = useI18n()
const channels: ExperimentChannel[] = ['native_http', 'native_ws', 'prism', 'bps']
const efforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
const accounts = ref<{ id: number; name: string }[]>([]), tasks = ref<ExperimentTask[]>([])
const report = ref<ExperimentReport | null>(null), selectedId = ref<number | null>(null)
const loading = ref(false), busy = ref(false), error = ref('')
const runCursors = new Map<number, number>()
const runList = useInfiniteList<ExperimentRun>({
  pageSize: 30, keyOf: run => run.id,
  fetchPage: async (page, signal) => {
    if (page === 1) runCursors.clear()
    const data = await controlledExperimentsAPI.list(runCursors.get(page) ?? 0)
    if (!signal.aborted && data.length) runCursors.set(page + 1, data[data.length - 1].id)
    return { items: data }
  }
})
const { items: runs } = runList

const configurationReady = ref(false)
const form = reactive<ExperimentInput>({ name: t('controlledExperiments.newRun'), model: 'gpt-6.1-sol', reasoning_effort: 'high', split: 'screen', repetitions: 1, max_calls: 50, timeout_seconds: 720, task_ids: [], routes: [{ account_id: 0, channel: 'native_http' }] })
const splitTasks = computed(() => tasks.value.filter(task => task.split === form.split))
const selectedTasks = computed(() => splitTasks.value.filter(task => form.task_ids.includes(task.id)))
const plannedCalls = computed(() => form.routes.length * (1 + selectedTasks.value.reduce((sum, task) => sum + task.max_turns, 0) * form.repetitions))
const validForm = computed(() => configurationReady.value && selectedTasks.value.length > 0 && form.routes.every(route => route.account_id > 0) && form.max_calls >= 1 && form.max_calls <= 300 && form.repetitions >= 1 && form.repetitions <= 3)
const active = computed(() => report.value && ['running', 'stop_requested'].includes(report.value.run.status))
let timer: ReturnType<typeof setTimeout> | undefined, disposed = false

function selectAll() { form.task_ids = splitTasks.value.map(task => task.id) }
watch(() => form.split, selectAll)
function stateLabel(state: string) { const key = `controlledExperiments.state.${state}`; return te(key) ? t(key) : state }
function channelLabel(channel: string) { const key = `controlledExperiments.${channel}`; return te(key) ? t(key) : channel }
function preflightLabel(reason: string) { const key = `controlledExperiments.preflightReason.${reason}`; return te(key) ? t(key) : reason }
function percentage(value: number | null | undefined) { return value == null ? '—' : `${(value * 100).toFixed(1)}%` }
function date(value: string) { return formatDisplayTimestamp(value) }
function routeLabel(index: number) { const route = report.value?.run.spec.routes[index]; return route ? `${index + 1} · #${route.account_id} ${route.account_name} · ${channelLabel(route.channel)}` : String(index + 1) }
function preflightFor(index: number) { return report.value?.preflight.find(item => item.route_index === index) }
function promptFor(id: string) { return report.value?.run.spec.tasks?.find(task => task.id === id)?.prompt }
function showError(err: unknown) {
  const e = err as { message?: string; response?: { data?: { message?: string } } }
  error.value = e.response?.data?.message || e.message || t('controlledExperiments.failure')
}
function schedulePoll() {
  clearTimeout(timer)
  if (!disposed && active.value) timer = setTimeout(async () => {
    try { await loadReport() } catch (err) { showError(err) } finally { schedulePoll() }
  }, 3000)
}
async function loadReport() {
  const id = selectedId.value
  if (!id) return
  const data = await controlledExperimentsAPI.report(id)
  if (disposed || selectedId.value !== id) return
  report.value = data
  const index = runs.value.findIndex(run => run.id === id)
  if (index >= 0) runs.value[index] = data.run
}
async function selectRun(id: number) {
  clearTimeout(timer); selectedId.value = id; report.value = null; error.value = ''
  try { await loadReport() } catch (err) { showError(err) } finally { schedulePoll() }
}
async function refresh() {
  if (loading.value) return
  loading.value = true; error.value = ''
  try {
    await loadConfiguration()
    await runList.refresh()
    const data = runs.value
    if (selectedId.value) await loadReport()
    else if (data.length) await selectRun(data[0].id)
  } catch (err) { showError(err) } finally { loading.value = false; schedulePoll() }
}
async function create() {
  if (!validForm.value || busy.value) return
  busy.value = true; error.value = ''
  try {
    const run = await controlledExperimentsAPI.create({ ...form, task_ids: [...form.task_ids], routes: form.routes.map(route => ({ ...route })) })
    await selectRun(run.id); await runList.refresh()
  } catch (err) { showError(err) } finally { busy.value = false }
}
async function start() {
  if (!report.value || report.value.run.status !== 'draft' || busy.value) return
  busy.value = true; error.value = ''
  try { await controlledExperimentsAPI.start(report.value.run.id); await loadReport() } catch (err) { showError(err) } finally { busy.value = false; schedulePoll() }
}
async function stop() {
  if (!report.value || busy.value) return
  busy.value = true
  try { await controlledExperimentsAPI.stop(report.value.run.id); await loadReport() } catch (err) { showError(err) } finally { busy.value = false; schedulePoll() }
}
function exportReport() {
  if (!report.value) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(report.value, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a'); link.href = url; link.download = `controlled-experiment-${report.value.run.id}.json`; link.click(); URL.revokeObjectURL(url)
}
async function loadConfiguration() {
  if (configurationReady.value) return
  const results = await Promise.allSettled([controlledExperimentsAPI.catalog(), listAccounts(1, 100, { platform: 'openai', lite: 'true' })])
  if (results[0].status === 'fulfilled' && !tasks.value.length) { tasks.value = results[0].value.tasks; selectAll() }
  if (results[1].status === 'fulfilled') {
    accounts.value = results[1].value.items.map(({ id, name }) => ({ id, name }))
    for (let page = 2; accounts.value.length < results[1].value.total; page++) {
      const data = await listAccounts(page, 100, { platform: 'openai', lite: 'true' })
      if (!data.items.length) throw new Error(t('controlledExperiments.incompleteAccounts'))
      accounts.value.push(...data.items.map(({ id, name }) => ({ id, name })))
    }
  }
  if (results[0].status === 'rejected') throw results[0].reason
  if (results[1].status === 'rejected') throw results[1].reason
  configurationReady.value = true
}
onMounted(refresh)
onUnmounted(() => { disposed = true; clearTimeout(timer) })
</script>

<style scoped>
.experiment-field { @apply flex flex-col gap-2 text-sm text-ink; }
.experiment-content { @apply overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-surface-2 p-3 text-xs leading-5 text-ink; overflow-wrap: anywhere; }
.experiment-table { @apply w-full text-left text-sm; }
.experiment-table th { @apply whitespace-nowrap pb-3 pr-4 text-xs font-medium text-muted; }
.experiment-table td { @apply py-3 pr-4 align-top; }
@media (max-width: 760px) {
  .ops-rows, .ops-rows :deep(tbody) { display: block; }
  .ops-rows thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ops-rows :deep(tr) { display: grid; gap: 8px; padding: 16px; }
  .ops-rows :deep(tr:nth-child(even)) { border-radius: 20px; background: var(--ritel-surface-2); }
  .ops-rows td[data-label] { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 4px 10px; padding: 0; overflow-wrap: anywhere; }
  .ops-rows td::before { content: attr(data-label); color: var(--ritel-muted); }
  .ops-rows td > * { grid-column: 2; }
  .ops-rows td:has(details[open]) { display: block; }
  .ops-rows summary { min-height: 44px; }
}
</style>
