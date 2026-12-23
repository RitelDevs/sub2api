<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { downloadRun, type TestRun } from './useIntelligenceRuns'
import IntelligenceTestStatus from './IntelligenceTestStatus.vue'

defineProps<{ runs: TestRun[] }>()
const { t } = useI18n()
</script>

<template>
  <div v-if="!runs.length" class="rounded-[18px] bg-surface-2 py-10 text-center text-sm text-ink-muted">
    {{ t('admin.accounts.pelicanTest.emptyResults') }}
  </div>
  <div v-else class="grid grid-cols-1 gap-4 xl:grid-cols-2">
    <article v-for="(run, index) in runs" :key="run.id" class="min-w-0 rounded-[18px] bg-surface-2">
      <header class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span class="text-sm font-medium text-ink">{{ t('admin.accounts.pelicanTest.output') }} {{ index + 1 }}</span>
        <div class="flex items-center gap-1">
          <IntelligenceTestStatus :data-testid="run.verdict ? 'run-verdict' : undefined" :verdict="run.verdict" :status="run.status" />
          <button v-if="run.output" type="button" class="btn btn-ghost btn-icon btn-sm"
            :title="t('admin.accounts.pelicanTest.download')" :aria-label="t('admin.accounts.pelicanTest.download')" @click="downloadRun(run)">
            <Icon name="download" size="sm" />
          </button>
        </div>
      </header>
      <div class="space-y-1 px-3 py-2 text-sm text-ink-muted" data-testid="run-metadata">
        <div>{{ t(run.source === 'scheduled' ? 'admin.accounts.pelicanTest.sourceScheduled' : 'admin.accounts.pelicanTest.sourceManual') }} · {{ run.modelId || '—' }} / {{ run.reasoningEffort || '—' }}</div>
        <div>{{ t('admin.accounts.pelicanTest.generatedAt') }}：{{ run.startedAt ? formatTimestamp(run.startedAt) : '—' }}</div>
        <div>{{ t('admin.accounts.pelicanTest.duration') }}：{{ run.durationMs == null ? '—' : `${(run.durationMs / 1000).toFixed(1)} s` }}</div>
      </div>
      <div v-if="run.html" class="aspect-[4/3]">
        <iframe :srcdoc="run.html" class="h-full w-full border-0" sandbox="allow-scripts" referrerpolicy="no-referrer"
          :title="`${t('admin.accounts.pelicanTest.output')} ${index + 1}`"></iframe>
      </div>
      <p v-if="run.error" role="alert" class="px-3 py-2 text-sm text-[var(--ritel-danger)]">{{ run.error }}</p>
      <pre v-if="run.output || !run.error" class="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[18px] bg-surface-3 p-3 text-sm leading-relaxed text-ink">{{ run.output || t('admin.accounts.pelicanTest.waiting') }}</pre>
    </article>
  </div>
</template>
