<template>
  <p class="text-sm text-ink-muted [overflow-wrap:anywhere]" data-test="audit-engine-meta">
    {{ t('admin.riskControl.auditSource') }} · {{ source }}
    <template v-if="meta?.skipped_images"> · {{ t('admin.riskControl.skippedImages', { count: meta.skipped_images }) }}</template>
  </p>
  <div v-if="scores.length" class="space-y-3" data-test="audit-score-snapshot">
    <p class="text-sm font-semibold">{{ t('admin.riskControl.categorySnapshot') }}</p>
    <div v-for="score in scores" :key="score.category" :data-test="`audit-score-${score.category}`" class="space-y-1">
      <div class="flex flex-wrap justify-between gap-x-2 text-sm">
        <span>{{ score.category }} · {{ t(!score.enabled ? 'admin.riskControl.categoryDisabled' : score.hit ? 'admin.riskControl.categoryHit' : 'admin.riskControl.categoryNoHit') }}</span>
        <span class="font-mono">{{ percent(score.score) }} / {{ percent(score.threshold) }}</span>
      </div>
      <QuotaBar v-if="'thresholds' in entry" :value="score.score * 100" :label="score.category" :tone="score.hit ? 'danger' : 'primary'" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationLog, ContentModerationTestAuditResult, ModerationEngine } from '@/api/admin/riskControl'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import { moderationScoreRows } from '@/utils/contentModerationCategories'
import { engineDefaults } from './riskControlRules'
import { percent, policyResults } from './riskControlPresentation'

const props = defineProps<{ entry: ContentModerationLog | ContentModerationTestAuditResult; engine?: ModerationEngine }>()
const { t } = useI18n()
const meta = computed(() => props.entry.engine_meta)
const source = computed(() => {
  const saved = meta.value
  if (saved) return `${engineDefaults[saved.engine].label} · ${saved.model || '-'} · ${saved.rules_version || '-'}`
  if (props.engine) return engineDefaults[props.engine].label
  if ('action' in props.entry && (policyResults.has(props.entry.action) || props.entry.action === 'hash_block')) return '-'
  return t('admin.riskControl.legacyAuditSource')
})
const scores = computed(() => {
  const entry = props.entry
  const thresholds = 'action' in entry ? entry.threshold_snapshot : entry.thresholds
  const settings = 'action' in entry ? meta.value?.category_settings : entry.category_settings ?? meta.value?.category_settings
  return moderationScoreRows(entry.category_scores ?? {}, thresholds ?? {}, meta.value?.engine ?? props.engine ?? 'openai', settings)
})
</script>
