<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account, AccountSchedulerGroupScore } from '@/types'
const props = defineProps<{ row: Account }>()
const { t } = useI18n()
const formatSchedulerScore = (value: unknown): string => {
  const num = Number(value)
  if (!Number.isFinite(num)) return '-'
  return num.toFixed(6).replace(/\.?0+$/, '')
}

const formatStickySchedulerScore = (score: AccountSchedulerGroupScore): string => {
  if (!score) return '-'
  if (score.sticky_score_infinity) return '+∞'
  return formatSchedulerScore(score.sticky_score)
}

const getSchedulerScoreRows = (account: Account): AccountSchedulerGroupScore[] => {
  const groupRows = Array.isArray(account.scheduler_scores)
    ? account.scheduler_scores.filter(score => score.group_id != null)
    : []
  if (groupRows.length) return groupRows
  // 未分组账号没有分组维度分数，回退展示后端返回的基础分
  if (account.scheduler_score) {
    return [{ group_id: null, ...account.scheduler_score }]
  }
  return []
}

const formatSchedulerScoreGroup = (score: AccountSchedulerGroupScore): string => {
  if ('group_name' in score && score.group_name) return score.group_name
  if ('group_id' in score && score.group_id != null) return `#${score.group_id}`
  return t('admin.accounts.schedulerScore.ungrouped')
}

const scores = computed(() => getSchedulerScoreRows(props.row))
</script>

<template>
  <div v-if="scores.length" class="flex min-w-0 flex-col gap-0.5 font-mono text-xs leading-4">
    <div
      v-for="score in scores"
      :key="String(score.group_id)"
      class="flex items-center gap-1 flex-wrap text-ink"
      :title="`${formatSchedulerScoreGroup(score)} / ${formatSchedulerScore(score.base_score)} / ${formatStickySchedulerScore(score)}`"
    >
      <span class="max-w-[4.75rem] truncate text-ink-muted">{{ formatSchedulerScoreGroup(score) }}</span>
      <span class="text-ink-muted">/</span>
      <span>{{ formatSchedulerScore(score.base_score) }}</span>
      <span class="text-ink-muted">/</span>
      <span class="text-[var(--ritel-primary)]">{{ formatStickySchedulerScore(score) }}</span>
    </div>
  </div>
  <span v-else class="text-sm text-ink-muted">-</span>
</template>
