<template>
  <EmptyState v-if="!plans.length" icon="gift" :title="t('payment.noPlans')" />
  <div v-else class="plans">
    <SubscriptionPlanCard v-for="plan in plans" :key="plan.id" :plan="plan" :active-subscriptions="subscriptions" @select="emit('select', $event)" />
  </div>
  <section v-if="subscriptions.length" class="card card-body grid gap-4">
    <h2 class="text-xl font-bold">{{ t('payment.activeSubscription') }}</h2>
    <ul class="segmented">
      <li v-for="sub in subscriptions" :key="sub.id" :data-subscription-id="sub.id">
        <span class="segmented-row flex-wrap justify-between">
          <strong class="min-w-0 break-words">{{ platformLabel(sub.group?.platform || '') }} · {{ t('consoleFields.subscription', { id: sub.id }) }}</strong>
          <span class="text-ink-muted">{{ sub.expires_at ? t('userSubscriptions.daysRemaining', { days: daysRemaining(sub.expires_at) }) : t('userSubscriptions.noExpiration') }}</span>
        </span>
      </li>
    </ul>
  </section>
  <BaseDialog v-if="renewals.length" :show="true" :title="t('payment.selectPlan')" width="wide" :close-on-click-outside="true" @close="emit('dismiss')">
    <div class="plans">
      <SubscriptionPlanCard v-for="plan in renewals" :key="plan.id" :plan="plan" :active-subscriptions="subscriptions" @select="emit('select', $event)" />
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserSubscription } from '@/types'
import type { SubscriptionPlan } from '@/types/payment'
import { platformLabel } from '@/utils/platformColors'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'

const props = defineProps<{ plans: SubscriptionPlan[]; subscriptions: UserSubscription[]; groupId?: number }>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan]; dismiss: [] }>()
const { t } = useI18n()
const renewals = computed(() => props.groupId ? props.plans.filter(plan => plan.group_id === props.groupId) : [])
function daysRemaining(expiresAt: string) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000))
}
</script>

<style scoped>
.plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: var(--ritel-gap); }
</style>
