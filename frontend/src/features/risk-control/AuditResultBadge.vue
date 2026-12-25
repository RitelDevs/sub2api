<template>
  <StatusBadge :status="row.action" :label="t(`admin.riskControl.${result.key}`)" :tone="result.tone" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import type { ContentModerationLog } from '@/api/admin/riskControl'
import { policyResults } from './riskControlPresentation'

const { t } = useI18n()
const props = defineProps<{ row: ContentModerationLog }>()
const result = computed<{ key: string; tone: BadgeTone }>(() => {
  const { action, error, flagged } = props.row
  const policy = policyResults.get(action)
  if (policy) return policy
  if (action === 'block') return { key: 'action.block', tone: 'danger' }
  if (action === 'error' || error) return { key: 'action.error', tone: 'warning' }
  return flagged ? { key: 'result.hit', tone: 'primary' } : { key: 'result.pass', tone: 'success' }
})
</script>
