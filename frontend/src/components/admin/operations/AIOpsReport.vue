<template>
  <div :key="run.id" class="space-y-5" data-testid="ai-ops-report">
    <template v-if="run.result">
      <section class="card card-tone-primary space-y-3 p-5">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <AppHeading as="h2" variant="section" class="font-semibold text-ink">{{ t('aiOps.summary') }}</AppHeading>
          <time class="text-xs text-muted" :datetime="run.finished_at || run.created_at">{{ formatTime(run.finished_at || run.created_at) }}</time>
        </div>
        <p class="whitespace-pre-wrap break-words text-sm leading-7" data-testid="ai-ops-summary">{{ run.result.summary }}</p>
      </section>

      <aside
        v-if="run.result.limitations.length || incompleteEvidenceCount || !run.evidence.length"
        class="space-y-2 rounded-2xl bg-[var(--ritel-orange-container)] p-4 text-sm text-[var(--ritel-orange-deep)]"
        data-testid="ai-ops-report-limitations"
      >
        <p v-if="run.result.limitations.length" class="font-medium">{{ t('aiOps.limitationsCount', { count: run.result.limitations.length }) }}</p>
        <p v-if="incompleteEvidenceCount" class="font-medium" data-testid="ai-ops-incomplete-evidence">{{ t('aiOps.evidenceIncomplete', { count: incompleteEvidenceCount }) }}</p>
        <p v-if="!run.evidence.length" class="font-medium">{{ t('aiOps.evidenceEmpty') }}</p>
        <p class="leading-6">{{ t('aiOps.limitationsHint') }}</p>
        <details v-if="run.result.limitations.length" data-testid="ai-ops-limitations-details">
          <summary class="font-medium">{{ t('aiOps.limitations') }}</summary>
          <ul class="mt-3 list-disc space-y-2 pl-5 leading-6">
            <li v-for="(limitation, index) in run.result.limitations" :key="index" class="whitespace-pre-wrap break-words">{{ limitation }}</li>
          </ul>
        </details>
      </aside>

      <section class="card space-y-4 p-5">
        <AppHeading as="h2" variant="section" class="font-semibold text-ink">{{ t('aiOps.proposals') }}</AppHeading>
        <p v-if="!run.result.proposals.length" class="text-sm text-muted">{{ t('aiOps.noProposals') }}</p>
        <article
          v-for="(proposal, index) in run.result.proposals"
          :key="index"
          class="space-y-3 rounded-2xl p-4 bg-surface-2"
          data-testid="ai-ops-proposal"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-semibold">{{ t(`aiOps.action.${proposal.action}`) }}</h3>
            <span class="rounded-full bg-surface-2 px-2 py-1 text-xs text-ink">{{ t('aiOps.notExecuted') }}</span>
          </div>
          <p v-if="proposal.account_id != null" class="text-sm text-ink">
            {{ t('aiOps.account', { id: proposal.account_id }) }}<span v-if="proposal.proposed_value != null"> · {{ t('aiOps.proposedValue', { value: proposal.proposed_value }) }}</span>
          </p>
          <p class="whitespace-pre-wrap break-words text-sm leading-6">{{ proposal.reason }}</p>
          <details class="text-xs text-muted">
            <summary>{{ t('aiOps.proposalEvidence') }}</summary>
            <p class="mt-2 break-words">{{ t('aiOps.evidenceRefs') }}: {{ proposal.evidence_ids.join(', ') || '—' }}</p>
          </details>
        </article>
      </section>

      <section class="card space-y-4 p-5">
        <div class="flex items-center gap-2">
          <AppHeading as="h2" variant="section" class="font-semibold text-ink">{{ t('aiOps.findings') }}</AppHeading>
          <span class="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink">{{ run.result.findings.length }}</span>
        </div>
        <p v-if="!run.result.findings.length" class="text-sm leading-6 text-muted">{{ t('aiOps.noFindings') }}</p>
        <article
          v-for="(finding, index) in run.result.findings"
          :key="index"
          class="space-y-3 rounded-2xl p-4"
          :class="findingClass(finding.severity)"
          data-testid="ai-ops-finding"
        >
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="rounded-full px-2 py-1" :class="severityClass(finding.severity)">{{ t(`aiOps.severity.${finding.severity}`) }}</span>
            <span class="text-ink">{{ t(`aiOps.category.${finding.category}`) }}</span>
          </div>
          <p class="whitespace-pre-wrap break-words text-sm leading-6">{{ finding.description }}</p>
          <p class="whitespace-pre-wrap break-words text-sm leading-6"><strong>{{ t('aiOps.recommendation') }}: </strong>{{ finding.recommendation }}</p>
          <details class="text-xs text-muted">
            <summary>{{ t('aiOps.findingDetails') }}</summary>
            <p v-if="finding.account_ids.length" class="mt-2 break-words">{{ t('aiOps.accounts') }}: {{ finding.account_ids.map(id => `#${id}`).join(', ') }}</p>
            <p class="mt-2 break-words">{{ t('aiOps.evidenceRefs') }}: {{ finding.evidence_ids.join(', ') || '—' }}</p>
          </details>
        </article>
      </section>
    </template>

    <details class="card p-5" data-testid="ai-ops-report-details">
      <summary class="font-semibold text-ink">{{ t('aiOps.reportDetails') }}</summary>
      <div class="mt-5 space-y-5">
        <dl class="grid gap-4 text-sm sm:grid-cols-2">
          <div class="min-w-0"><dt class="text-xs text-muted">{{ t('aiOps.runId') }}</dt><dd class="mt-1 break-all font-mono text-xs">{{ run.id }}</dd></div>
          <div><dt class="text-xs text-muted">{{ t('aiOps.startedAt') }}</dt><dd class="mt-1">{{ formatTime(run.created_at) }}</dd></div>
          <div v-if="run.finished_at"><dt class="text-xs text-muted">{{ t('aiOps.finishedAt') }}</dt><dd class="mt-1">{{ formatTime(run.finished_at) }}</dd></div>
          <div class="sm:col-span-2"><dt class="text-xs text-muted">{{ t('aiOps.observedWindow') }}</dt><dd class="mt-1 break-words">{{ formatTime(run.window.start) }} → {{ formatTime(run.window.end) }}</dd></div>
        </dl>
        <div class="space-y-3 pt-4">
          <h3 class="text-sm font-semibold">{{ t('aiOps.evidence') }}</h3>
          <p v-if="!run.evidence.length" class="text-sm text-muted">{{ t('aiOps.evidenceEmpty') }}</p>
          <details
            v-for="evidence in run.evidence"
            :key="evidence.id"
            class="rounded-2xl p-3 bg-surface-2"
            data-testid="ai-ops-evidence"
          >
            <summary class="break-words text-sm">
              <span class="mr-2 rounded px-1.5 py-0.5 text-xs" :class="evidence.status === 'ok' ? 'bg-surface-2 text-ink' : 'bg-[var(--ritel-orange-container)] text-[var(--ritel-on-orange-container)]'">{{ t(`aiOps.evidenceStatus.${evidence.status}`) }}</span>
              <span class="font-mono">{{ evidence.id }}</span> · {{ evidence.source }}
            </summary>
            <p class="mt-3 text-xs text-muted">{{ t('aiOps.collectedAt', { time: formatTime(evidence.collected_at) }) }}</p>
            <pre class="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-2xl bg-surface-2 p-3 text-xs">{{ JSON.stringify(evidence.metrics, null, 2) }}</pre>
          </details>
        </div>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AIOpsRun } from '@/api/admin/aiOps'

const props = defineProps<{ run: AIOpsRun }>()
const { t } = useI18n()
const incompleteEvidenceCount = computed(() => props.run.evidence.filter(evidence => evidence.status !== 'ok').length)

function formatTime(value: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : formatTimestamp(date)
}

function findingClass(severity: string): string {
  if (severity === 'critical') return 'bg-[var(--ritel-rose-container)]'
  if (severity === 'warning') return 'bg-[var(--ritel-orange-container)]'
  return 'bg-surface-2'
}

function severityClass(severity: string): string {
  if (severity === 'critical') return 'bg-[var(--ritel-rose-container)] text-[var(--ritel-on-rose-container)]'
  if (severity === 'warning') return 'bg-[var(--ritel-orange-container)] text-[var(--ritel-on-orange-container)]'
  return 'bg-[var(--ritel-blue-container)] text-[var(--ritel-on-blue-container)]'
}
</script>
