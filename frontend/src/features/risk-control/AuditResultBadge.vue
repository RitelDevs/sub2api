<template>
  <StatusBadge :status="row.action" :label="t(`admin.riskControl.${result.key}`)" :tone="result.tone"
    class="rounded-md" :class="{ 'bg-[var(--ritel-rose-container)]': result.tone === 'danger' }" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import type { ContentModerationLog } from '@/api/admin/riskControl'

const { t } = useI18n()
const props = defineProps<{ row: ContentModerationLog }>()
const result = computed<{ key: string; tone: BadgeTone }>(() => {
  const { action, error, flagged } = props.row
  // An upstream image rejection may include error text but counts as a log-only hit.
  switch (action) {
    case 'image_safety': return { key: 'action.imageSafety', tone: 'danger' }
    case 'cyber_policy': return { key: 'action.cyberPolicy', tone: 'danger' }
    case 'keyword_block': return { key: 'action.keywordBlock', tone: 'danger' }
    case 'block': return { key: 'action.block', tone: 'danger' }
  }
  if (action === 'error' || error) return { key: 'action.error', tone: 'warning' }
  return flagged ? { key: 'result.hit', tone: 'danger' } : { key: 'result.pass', tone: 'success' }
})
</script>
