<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PlatformTypeBadge from '@/components/common/PlatformTypeBadge.vue'
import { formatDateTime } from '@/utils/format'
import type { Account } from '@/types'
import { getAccountPlanType, getOpenAIAuthMode } from './accountPlan'

const props = defineProps<{ row: Account }>()
const { t } = useI18n()
const privacyMode = computed(() => {
  const value = props.row.extra?.privacy_mode
  return typeof value === 'string' && value ? value : props.row.parent_privacy_mode
})
const expires = computed(() => {
  const value = props.row.credentials?.subscription_expires_at
  return typeof value === 'string' && value ? value : props.row.parent_subscription_expires_at
})
// Antigravity 订阅等级辅助函数
function getAntigravityTierFromRow(row: Account): string | null {
  if (row.platform !== 'antigravity') return null
  const extra = row.extra as Record<string, unknown> | undefined
  if (!extra) return null
  const lca = extra.load_code_assist as Record<string, unknown> | undefined
  if (!lca) return null
  const paid = lca.paidTier as Record<string, unknown> | undefined
  if (paid && typeof paid.id === 'string') return paid.id
  const current = lca.currentTier as Record<string, unknown> | undefined
  if (current && typeof current.id === 'string') return current.id
  return null
}

type OpenAICompactBadgeState = 'active' | 'blocked' | 'auto'

function getOpenAICompactState(row: Account): OpenAICompactBadgeState | null {
  if (row.platform !== 'openai' || (row.type !== 'oauth' && row.type !== 'apikey')) return null
  const extra = row.extra as Record<string, unknown> | undefined
  const mode = typeof extra?.openai_compact_mode === 'string' ? extra.openai_compact_mode : 'auto'
  if (mode === 'force_on') return 'active'
  if (mode === 'force_off') return 'blocked'
  if (typeof extra?.openai_compact_supported === 'boolean') {
    return extra.openai_compact_supported ? 'active' : 'blocked'
  }
  return 'auto'
}


const tier = computed(() => {
  switch (getAntigravityTierFromRow(props.row)) {
    case 'free-tier': return { tone: 'bg-surface-3 text-ink-muted', label: t('admin.accounts.tier.free') }
    case 'g1-pro-tier': return { tone: 'badge-info', label: t('admin.accounts.tier.pro') }
    case 'g1-ultra-tier': return { tone: 'badge-purple', label: t('admin.accounts.tier.ultra') }
    default: return null
  }
})
const compact = computed(() => {
  const state = getOpenAICompactState(props.row)
  if (!state || state === 'auto') return null
  const label = t(state === 'active' ? 'admin.accounts.openai.compactSupported' : 'admin.accounts.openai.compactUnsupported')
  const checked = props.row.extra?.openai_compact_checked_at
  const title = checked ? `${label} | ${t('admin.accounts.openai.compactLastChecked')}: ${formatDateTime(new Date(checked))}` : label
  return { label, title, tone: state === 'active' ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-primary)]' }
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1">
    <div class="flex flex-wrap items-center gap-1">
      <PlatformTypeBadge compact :platform="row.platform" :type="row.type" :auth-mode="getOpenAIAuthMode(row)"
        :plan-type="getAccountPlanType(row)" :privacy-mode="privacyMode" :subscription-expires-at="expires" />
      <span v-if="tier" class="badge" :class="tier.tone">{{ tier.label }}</span>
    </div>
    <span v-if="compact" class="inline-flex items-center gap-1.5 text-xs font-medium" :class="compact.tone" :title="compact.title">
      <span class="h-1.5 w-1.5 rounded-full bg-current" />{{ compact.label }}
    </span>
  </div>
</template>
