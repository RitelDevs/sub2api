<template>
  <StatusBadge v-if="blocked" :status="blocked.tone" :label="blocked.label" />
  <UsageRows
    v-else
    :bars="summary?.bars ?? []"
    :compact="compact"
    :loading="loading"
    :error="error"
    :retry="retry"
    :show-empty="!usage"
  />
  <template v-if="!loading && !error && !blocked">
    <div v-if="summary?.balance?.prepaid || summary?.balance?.usedLimit" class="flex flex-wrap items-center gap-1.5 tabular-nums">
      <StatusBadge
        v-if="summary.balance.prepaid"
        status="success"
        :title="t('admin.accounts.usageWindow.grokPrepaid')"
        :label="`${t('admin.accounts.usageWindow.grokPrepaid')} $${summary.balance.prepaid}`"
      />
      <span v-if="summary.balance.usedLimit" class="text-ink-muted" :title="t('admin.accounts.usageWindow.grokMonthlyLimit')">
        {{ t('admin.accounts.usageWindow.grokUsed') }} <strong class="font-medium text-ink">{{ summary.balance.usedLimit }}</strong>
      </span>
    </div>
    <div v-if="summary?.unknownKey" class="text-ink-muted">{{ t(summary.unknownKey) }}</div>
    <div v-if="usage?.error" class="text-[var(--ritel-gold-deep)]" :title="usage.error">{{ t(usageErrorKey(usage.error_code)) }}</div>
    <div v-if="summary?.retryAfter" class="text-[var(--ritel-gold-deep)]">
      {{ t('admin.accounts.usageWindow.grokRetryAfter', { time: summary.retryAfter }) }}
    </div>
    <GrokQuotaProbeCell :account="account" compact @probed="emit('probed')" />
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import GrokQuotaProbeCell from '../GrokQuotaProbeCell.vue'
import { grokUsage } from './grokUsage'
import { usageErrorKey, type RemoteUsageProps } from './usageWindows'
import UsageRows from './UsageRows.vue'

const props = defineProps<RemoteUsageProps>()
const emit = defineEmits<{ probed: [] }>()
const { t } = useI18n()
const summary = computed(() => props.usage && grokUsage(props.usage, t))
const blocked = computed(() => {
  if (props.loading || props.error) return null
  if (props.usage?.needs_reauth) return { tone: 'warning', label: t('admin.accounts.needsReauth') }
  if (props.usage?.is_forbidden) return { tone: 'danger', label: props.usage.grok_entitlement_status || t('admin.accounts.forbidden') }
  return null
})
</script>
