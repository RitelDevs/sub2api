<template>
  <BaseDialog :show="!!row" :title="t('admin.riskControl.inputDetailTitle')" width="wide" @close="row = null">
    <div v-if="row" class="space-y-5 [overflow-wrap:anywhere]">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <AuditResultBadge :row="row" />
        <span>{{ row.user_email || '-' }}</span>
        <span>{{ formatDateTime(row.created_at) || '-' }}</span>
        <span>{{ t('admin.riskControl.table.highest') }} · {{ row.highest_category || '-' }} / {{ percent(row.highest_score) }}</span>
      </div>
      <p v-if="row.matched_keyword" class="font-medium text-[var(--ritel-rose-deep)]">
        {{ t('admin.riskControl.matchedKeyword') }} · {{ row.matched_keyword }}
      </p>
      <div class="space-y-3 rounded-[22px] bg-surface-2 p-4 text-sm">
        <p class="font-semibold">{{ t(cyber ? 'admin.riskControl.evidence.input' : 'admin.riskControl.inputDetailContent') }}</p>
        <p class="text-ink-muted">{{ row.group_name }} {{ row.endpoint || '-' }} · {{ row.provider || '-' }} / {{ row.model || '-' }}</p>
        <pre class="max-h-[420px] overflow-auto whitespace-pre-wrap">{{ inputSummary(row, t) }}</pre>
        <template v-if="row.error">
          <p class="font-semibold">{{ t(cyber ? 'admin.riskControl.evidence.reason' : 'admin.riskControl.errorDetail') }}</p>
          <pre class="max-h-40 overflow-auto whitespace-pre-wrap">{{ row.error }}</pre>
        </template>
      </div>
      <CyberEvidencePanel v-if="cyber" :key="row.id" :log-id="row.id" />
      <AuditSnapshot :entry="row" />
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="row = null">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationLog } from '@/api/admin/riskControl'
import CyberEvidencePanel from '@/components/admin/CyberEvidencePanel.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { formatDateTime } from '@/utils/format'
import { inputSummary, percent } from './riskControlPresentation'
import AuditResultBadge from './AuditResultBadge.vue'
import AuditSnapshot from './AuditSnapshot.vue'

const { t } = useI18n()
const row = defineModel<ContentModerationLog | null>({ required: true })
const cyber = computed(() => row.value?.action === 'cyber_policy')
</script>
