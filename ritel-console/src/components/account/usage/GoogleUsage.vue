<template>
  <div v-if="tier" class="flex flex-wrap items-center gap-1">
    <StatusBadge :status="mode" :tone="tier.tone" :label="tier.label" />
    <HelpTooltip v-if="plan || assist?.warning" trigger="click" class="!ml-0" width-class="w-80">
      <template #trigger>
        <button
          type="button"
          class="inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-3 md:size-6"
          :aria-label="t(plan ? 'admin.accounts.gemini.quotaPolicy.title' : 'admin.accounts.ineligibleWarning')"
        >
          <Icon v-if="plan" name="questionCircle" size="sm" class="text-ink-muted" />
          <Icon v-else name="exclamationCircle" size="sm" class="text-[var(--ritel-danger)]" />
        </button>
      </template>
      <div v-if="plan" class="space-y-2">
        <strong>{{ t('admin.accounts.gemini.quotaPolicy.title') }}</strong>
        <p>{{ t('admin.accounts.gemini.quotaPolicy.note') }}</p>
        <p><strong>{{ t(plan.channelKey) }}</strong> · {{ t(plan.limitsKey) }}</p>
        <a :href="plan.docs" target="_blank" rel="noopener noreferrer" class="underline">
          {{ t('admin.accounts.gemini.quotaPolicy.columns.docs') }}
        </a>
      </div>
      <template v-else>{{ t('admin.accounts.ineligibleWarning') }}</template>
    </HelpTooltip>
  </div>

  <template v-if="status">
    <StatusBadge :status="status.tone" :label="t(status.label)" />
    <VerificationLink v-if="usage?.is_forbidden && usage.validation_url" :key="usage.validation_url" :url="usage.validation_url" />
  </template>
  <template v-else>
    <UsageRows
      :bars="bars"
      :compact="compact"
      :loading="initialLoad"
      :error="error"
      :retry="plan ? retry : undefined"
      :show-empty="!plan && !credits"
    >
      <template v-if="plan && !daily?.simulated" #default>
        <div class="text-ink-muted">{{ t('admin.accounts.gemini.rateLimit.unlimited') }}</div>
      </template>
    </UsageRows>
    <p v-if="daily?.simulated && !error" class="leading-snug text-ink-muted">{{ t('admin.accounts.gemini.quotaPolicy.simulatedNote') }}</p>
    <div v-if="credits && !initialLoad && !error" class="flex flex-wrap gap-x-1.5 text-ink-muted">
      {{ t('admin.accounts.aiCreditsBalance') }} <strong class="font-medium tabular-nums text-ink">{{ credits }}</strong>
    </div>
  </template>
  <div v-if="mode === 'antigravity' && !loading" class="flex flex-wrap items-center gap-1">
    <UsageQueryButton data-testid="antigravity-active-query" :busy="busy" @click="emit('query')" />
    <NewFeatureBadge v-if="noticeUserId != null" :notice-id="NEW_FEATURE_NOTICES.antigravityUsageQuery" :user-id="noticeUserId" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { antigravityPlan, antigravityWindows, geminiPlan, geminiWindows } from './googleUsage'
import { usageErrorKey, type RemoteUsageProps } from './usageWindows'
import UsageRows from './UsageRows.vue'
import UsageQueryButton from './UsageQueryButton.vue'
import VerificationLink from './VerificationLink.vue'

const props = defineProps<RemoteUsageProps & {
  mode: 'gemini' | 'antigravity'
  noticeUserId: number | null
  busy: boolean
}>()
const emit = defineEmits<{ query: [] }>()
const { t } = useI18n()
const plan = computed(() => props.mode === 'gemini' ? geminiPlan(props.account) : null)
const assist = computed(() => props.mode === 'antigravity' ? antigravityPlan(props.account) : null)
const tier = computed(() => assist.value ? { label: t(assist.value.labelKey), tone: assist.value.tone } : plan.value)
const daily = computed(() => plan.value && geminiWindows(props.usage, plan.value.shared))
const bars = computed(() => daily.value?.bars ?? antigravityWindows(props.usage, t))
const initialLoad = computed(() => props.loading && (!plan.value || !props.usage))
const credits = computed(() => {
  if (plan.value) return null
  const total = props.usage?.ai_credits?.reduce((sum, credit) => sum + (credit.amount ?? 0), 0) ?? 0
  return total > 0 ? total.toFixed(0) : null
})
const status = computed(() => {
  const usage = props.usage
  if (plan.value || !usage) return null
  if (usage.is_forbidden) {
    if (usage.forbidden_type === 'validation') return { tone: 'warning', label: 'admin.accounts.forbiddenValidation' }
    return { tone: 'danger', label: usage.forbidden_type === 'violation' ? 'admin.accounts.forbiddenViolation' : 'admin.accounts.forbidden' }
  }
  if (usage.needs_reauth) return { tone: 'warning', label: 'admin.accounts.needsReauth' }
  if (usage.error) return { tone: 'warning', label: usageErrorKey(usage.error_code) }
  return null
})
</script>
