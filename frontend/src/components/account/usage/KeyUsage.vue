<template>
  <StatusBadge v-if="mode === 'vertex'" status="vertex" tone="info" label="vertex" />
  <OllamaCloudUsageCell
    v-else-if="provider === 'ollama'"
    :account="account"
    @updated="emit('account-updated', { ...account, ollama_cloud_usage: $event })"
  />
  <OpenCodeGoUsageCell
    v-else-if="provider === 'opencode'"
    :account="account"
    @updated="emit('account-updated', { ...account, opencode_go_usage: $event })"
  />
  <template v-else-if="provider === 'cn'">
    <NewFeatureBadge
      v-if="account.platform === 'mistral' && hasEndpoint && noticeUserId != null"
      :notice-id="NEW_FEATURE_NOTICES.mistralBudgetUsage"
      :user-id="noticeUserId"
    />
    <div v-if="!hasEndpoint" class="text-xs text-ink-muted" :title="t('admin.accounts.cnProviders.noBalanceEndpoint')">-</div>
    <CNProviderQuotaCell :account="account" @probed="acceptBalance" />
  </template>
  <CNProviderBalanceCell
    v-if="provider === 'cn' || provider === 'deepseek'"
    :account="account"
    :probed-balance="balance"
  />

  <UsageRows v-if="mode !== 'provider'" :bars="bars" :compact="compact" :show-empty="empty" />
</template>

<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import type { CNProviderBalanceResult, CNProviderQuotaProbeResult } from '@/api/admin/cnProviders'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { cnBalanceCellVisible, cnQuotaCellVisible } from '../credentialsBuilder'
import CNProviderBalanceCell from '../CNProviderBalanceCell.vue'
import CNProviderQuotaCell from '../CNProviderQuotaCell.vue'
import OllamaCloudUsageCell from '../OllamaCloudUsageCell.vue'
import OpenCodeGoUsageCell from '../OpenCodeGoUsageCell.vue'
import UsageRows from './UsageRows.vue'
import { localQuotas } from './usageWindows'

const props = defineProps<{
  account: Account
  mode: 'local' | 'provider' | 'vertex'
  compact: boolean
  noticeUserId: number | null
  hasToday: boolean
}>()
const emit = defineEmits<{ 'account-updated': [account: Account] }>()
const { t } = useI18n()

// Hosted providers own their probes exclusively. Native Ollama also reports why
// it is ineligible, while a CN host must fall back to its own quota/balance cells.
const provider = computed(() => {
  const { account, mode } = props
  if (mode === 'vertex') return null
  const ollama = account.ollama_cloud_usage
  if (ollama && (mode === 'local' || ollama.eligible)) return 'ollama'
  if (account.opencode_go_usage?.eligible) return 'opencode'
  if (mode === 'provider') return 'cn'
  if (account.platform === 'deepseek' && cnBalanceCellVisible(account)) return 'deepseek'
  return null
})
const hasEndpoint = computed(() => cnQuotaCellVisible(props.account) || cnBalanceCellVisible(props.account))
const bars = computed(() => localQuotas(props.account))
const empty = computed(() => props.mode === 'vertex' ? props.compact : !props.hasToday && !provider.value)

const balance = shallowRef<CNProviderBalanceResult | null>(null)
function acceptBalance(result: CNProviderQuotaProbeResult) {
  if (result.balance?.success) balance.value = result.balance
}
</script>
