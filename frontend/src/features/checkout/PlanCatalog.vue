<template>
  <EmptyState v-if="!plans.length" icon="gift" :title="t('payment.noPlans')" />
  <div v-else class="plans">
    <SubscriptionPlanCard v-for="plan in plans" :key="plan.id" :plan="plan" :active-subscriptions="subscriptions" @select="emit('select', $event)" />
  </div>
  <details v-if="subscriptions.length" class="card px-6 py-2">
    <summary class="font-semibold">{{ t('payment.activeSubscription') }} ({{ subscriptions.length }})</summary>
    <ul class="segmented mb-3 mt-2">
      <li v-for="sub in subscriptions" :key="sub.id" :data-subscription-id="sub.id">
        <span class="segmented-row flex-wrap justify-between">
          <strong class="min-w-0 break-words">{{ platformLabel(sub.group?.platform || '') }} · {{ t('consoleFields.subscription', { id: sub.id }) }}</strong>
          <span class="text-ink-muted">{{ sub.expires_at ? t('userSubscriptions.daysRemaining', { days: daysRemaining(sub.expires_at) }) : t('userSubscriptions.noExpiration') }}</span>
        </span>
      </li>
    </ul>
  </details>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { UserSubscription } from '@/types'
import type { SubscriptionPlan } from '@/types/payment'
import { platformLabel } from '@/utils/platformColors'
import EmptyState from '@/components/common/EmptyState.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'

defineProps<{ plans: SubscriptionPlan[]; subscriptions: UserSubscription[] }>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan] }>()
const { t } = useI18n()
function daysRemaining(expiresAt: string) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000))
}
</script>

<style scoped>
.plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: var(--ritel-gap); }
</style>
