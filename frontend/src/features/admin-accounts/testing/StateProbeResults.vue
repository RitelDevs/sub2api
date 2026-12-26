<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import type { OpenAICodexStateProbeResult } from '@/api/admin/accounts'
import { formatTimestamp as formatDate } from '@/utils/consoleDisplay'
import IntelligenceTestStatus from './IntelligenceTestStatus.vue'

defineProps<{ results: OpenAICodexStateProbeResult[]; running: boolean; error: string }>()
const { t } = useI18n()
const failureKinds = new Set([
  'unsupported', 'account_error', 'rate_limited', 'model_unsupported', 'upstream_error',
  'network_error', 'stream_error', 'no_ticket', 'cancelled'
])

function failureLabel(failure: string) {
  return failureKinds.has(failure) ? t(`admin.accounts.pelicanTest.probe.failures.${failure}`) : failure
}

function httpStatusLabel(status: number) {
  return status > 0 ? `HTTP ${status}` : '—'
}

function ticketLengthLabel(result: OpenAICodexStateProbeResult) {
  if (!result.ticket_length) return '—'
  return result.continue_ticket_length ? `${result.ticket_length} → ${result.continue_ticket_length}` : `${result.ticket_length}`
}

function newTicketLabel(result: OpenAICodexStateProbeResult) {
  if (result.verdict === 'inconclusive') return '—'
  return t(result.new_ticket ? 'admin.accounts.pelicanTest.probe.yes' : 'admin.accounts.pelicanTest.probe.no')
}
</script>

<template>
  <div v-if="error" role="alert" class="badge-danger rounded-[18px] px-3 py-2 text-sm" data-testid="probe-error">
    {{ t('admin.accounts.pelicanTest.probe.requestFailed') }}：{{ error }}
  </div>
  <div v-if="running" role="status" class="badge-primary flex items-center gap-2 rounded-[18px] p-3 text-sm">
    <Icon name="refresh" size="sm" class="animate-spin" />
    {{ t('admin.accounts.pelicanTest.probe.running') }}
  </div>
  <div v-else-if="!results.length && !error" class="rounded-[18px] bg-surface-2 py-10 text-center text-sm text-ink-muted">
    {{ t('admin.accounts.pelicanTest.probe.empty') }}
  </div>

  <article v-for="(result, index) in results" :key="`${result.started_at}-${index}`"
    data-testid="probe-result" class="rounded-[18px] bg-surface-2 p-4">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <IntelligenceTestStatus data-testid="probe-verdict" :verdict="result.verdict" />
        <span v-if="result.failure" data-testid="probe-failure" class="text-sm text-ink-muted">{{ failureLabel(result.failure) }}</span>
      </div>
      <span class="text-sm text-ink-muted">
        {{ t('admin.accounts.pelicanTest.probe.finishedAt') }}：{{ formatDate(result.finished_at) }} ·
        {{ t('admin.accounts.pelicanTest.probe.latency') }} {{ (result.latency_ms / 1000).toFixed(1) }} s
      </span>
    </header>
    <p class="mt-3 text-sm text-ink" data-testid="probe-reason">{{ result.reason }}</p>
    <pre v-if="result.detail" class="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-[18px] bg-surface-3 p-2 text-sm text-ink-muted" data-testid="probe-detail">{{ t('admin.accounts.pelicanTest.probe.detail') }}：{{ result.detail }}</pre>
    <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.mintStatus') }}</dt>
        <dd class="font-medium text-ink">{{ httpStatusLabel(result.mint_status) }}</dd>
      </div>
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.continueStatus') }}</dt>
        <dd class="font-medium text-ink">{{ httpStatusLabel(result.continue_status) }}</dd>
      </div>
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.ticketLength') }}</dt>
        <dd class="font-medium text-ink">{{ ticketLengthLabel(result) }}</dd>
      </div>
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.newTicket') }}</dt>
        <dd class="font-medium text-ink" data-testid="probe-new-ticket">{{ newTicketLabel(result) }}</dd>
      </div>
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.model') }}</dt>
        <dd class="break-all font-medium text-ink">{{ result.model || '—' }}</dd>
      </div>
      <div>
        <dt class="text-ink-muted">{{ t('admin.accounts.pelicanTest.probe.reportedModel') }}</dt>
        <dd class="break-all font-medium text-ink">{{ result.reported_model || '—' }}</dd>
      </div>
    </dl>
  </article>
  <div class="flex items-start gap-2 rounded-[18px] bg-surface-2 px-3 py-2 text-sm text-ink-muted">
    <Icon name="shield" size="sm" class="mt-0.5 shrink-0 text-[var(--ritel-leaf-deep)]" />
    <span>{{ t('admin.accounts.pelicanTest.probe.limitation') }}</span>
  </div>
</template>
