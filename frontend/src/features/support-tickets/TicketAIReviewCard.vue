<template>
  <section class="card card-body grid grid-cols-1 gap-4 [overflow-wrap:anywhere]" data-testid="ticket-ai-review">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <AppHeading variant="subsection" as="h2" class="flex items-center gap-2">
        {{ t('supportTickets.aiReview.title') }}
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supportTicketAIReview" :user-id="authStore.user?.id" />
      </AppHeading>
      <button
        type="button" class="btn btn-secondary btn-md" :disabled="busy || review?.status === 'pending'"
        data-testid="ticket-ai-rereview" @click="$emit('reReview')"
      >
        {{ review ? t('supportTickets.aiReview.reReview') : t('supportTickets.aiReview.reviewNow') }}
      </button>
    </div>
    <p v-if="!review" class="text-ink-muted">{{ t('supportTickets.aiReview.empty') }}</p>
    <p v-else-if="review.status === 'pending'" class="flex items-center gap-2 text-ink-muted" role="status">
      <LoadingSpinner size="sm" />{{ t('supportTickets.aiReview.pending') }}
    </p>
    <div v-else-if="review.status === 'failed'" role="alert">
      <p class="text-[var(--ritel-danger)]">{{ t('supportTickets.aiReview.failed') }}</p>
      <p v-if="review.error" class="mt-1 text-sm text-ink-muted">{{ review.error }}</p>
    </div>
    <template v-else>
      <p v-if="review.summary" class="whitespace-pre-wrap leading-relaxed" data-testid="ticket-ai-summary">{{ review.summary }}</p>
      <div v-if="scores.length" class="grid gap-3">
        <div v-for="score in scores" :key="score.key" class="grid gap-1 text-sm">
          <div class="flex justify-between gap-2">
            <span class="text-ink-muted">{{ score.label }}</span>
            <strong class="tabular-nums">{{ score.value }}</strong>
          </div>
          <QuotaBar :value="score.value" :label="score.label" :tone="score.tone" />
        </div>
      </div>
      <dl class="grid gap-2 text-sm">
        <div v-if="review.injection_risk" class="flex flex-wrap items-center justify-between gap-2" data-testid="ticket-ai-risk">
          <dt class="text-ink-muted">{{ t('supportTickets.aiReview.risk') }}</dt>
          <dd><StatusBadge :status="review.injection_risk" :tone="riskTones[review.injection_risk]" :label="t(`supportTickets.aiReview.risks.${review.injection_risk}`)" /></dd>
        </div>
        <div v-if="review.suggested_category" class="flex flex-wrap justify-between gap-2">
          <dt class="text-ink-muted">{{ t('supportTickets.aiReview.suggestedCategory') }}</dt>
          <dd>{{ review.suggested_category }}</dd>
        </div>
        <div v-if="review.suggested_priority" class="flex flex-wrap justify-between gap-2">
          <dt class="text-ink-muted">{{ t('supportTickets.aiReview.suggestedPriority') }}</dt>
          <dd>{{ t(`supportTickets.aiReview.priorities.${review.suggested_priority}`) }}</dd>
        </div>
      </dl>
      <p class="text-sm tabular-nums text-ink-muted">
        {{ t('supportTickets.aiReview.meta', { model: review.model || '—', time: formatTimestamp(review.updated_at) }) }}
      </p>
    </template>
    <p v-if="review" class="text-sm leading-relaxed text-ink-muted">{{ t('supportTickets.aiReview.adminOnlyHint') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketAIReview, SupportTicketAIReviewRisk } from '@/api/supportTickets'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { ticketScoreTone } from './supportTickets'

const props = defineProps<{ review?: SupportTicketAIReview; busy?: boolean }>()
defineEmits<{ reReview: [] }>()
const { t } = useI18n()
const authStore = useAuthStore()
const riskTones: Record<SupportTicketAIReviewRisk, BadgeTone> = {
  none: 'neutral', low: 'info', medium: 'warning', high: 'danger',
}
const scores = computed(() => {
  const review = props.review
  if (review?.status !== 'success') return []
  return (['urgency', 'authenticity', 'relevance'] as const).flatMap(key => {
    const value = review[`${key}_score`]
    return value == null ? [] : [{ key, value, label: t(`supportTickets.aiReview.scores.${key}`), tone: ticketScoreTone(value, key === 'urgency') }]
  })
})
</script>
