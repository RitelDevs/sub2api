<template>
  <article class="plan">
    <header>
      <BrandShape v-bind="markFor(plan.name)" :size="52"><PlatformIcon :platform="platform as GroupPlatform" size="lg" /></BrandShape>
      <AppHeading as="h3" variant="minor" class="min-w-0 flex-1" :title="plan.name">{{ plan.name }}</AppHeading>
      <StatusBadge v-if="discountText" status="discount" tone="orange" :label="discountText" />
    </header>
    <div class="plan-price">
      <span class="text-lg font-semibold">{{ planCurrencySymbol }}</span>
      <span class="ritel-number-display">{{ plan.price }}</span>
      <span v-if="plan.currency" class="font-semibold">{{ plan.currency }}</span>
      <span class="plan-term"><span>{{ pLabel }}</span> <span>/ {{ validitySuffix }}</span></span>
      <s v-if="plan.original_price">{{ planCurrencySymbol }}{{ plan.original_price }}<template v-if="plan.currency"> {{ plan.currency }}</template></s>
    </div>
    <PlanTerms :plan="plan" />
    <button type="button" class="btn btn-tonal" :disabled="!availableForSale" :aria-label="`${selectLabel} · ${plan.name}`" @click="availableForSale && emit('select', plan)">
      {{ selectLabel }}
    </button>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionPlan } from '@/types/payment'
import type { GroupPlatform, UserSubscription } from '@/types'
import { planValiditySuffix } from './validity'
import { currencySymbol } from '@/components/payment/currency'
import { planAvailable } from '@/features/checkout/pricing'
import PlanTerms from '@/features/checkout/PlanTerms.vue'
import { platformLabel } from '@/utils/platformColors'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'

const props = defineProps<{ plan: SubscriptionPlan; activeSubscriptions?: UserSubscription[] }>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan] }>()
const { t } = useI18n()

const platform = computed(() => props.plan.group_platform || '')
const availableForSale = computed(() => planAvailable(props.plan))
const isRenewal = computed(() =>
  props.activeSubscriptions?.some(s => s.group_id === props.plan.group_id && s.status === 'active') ?? false
)

const selectLabel = computed(() => t(isRenewal.value ? 'billing.chooseRenewal' : 'billing.choosePlan'))
const pLabel = computed(() => platformLabel(platform.value))

const discountText = computed(() => {
  if (!props.plan.original_price || props.plan.original_price <= 0) return ''
  const pct = Math.round((1 - props.plan.price / props.plan.original_price) * 100)
  return pct > 0 ? `-${pct}%` : ''
})

const planCurrencySymbol = computed(() => currencySymbol(props.plan.currency || 'USD'))

const validitySuffix = computed(() => planValiditySuffix(props.plan, t))
</script>

<style scoped>
.plan { display: flex; min-width: 0; flex-direction: column; gap: 14px; padding: 24px; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); overflow-wrap: anywhere; }
.plan header { display: flex; align-items: center; gap: 12px; }
.plan-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 5px; }
.plan-price .ritel-number-display { font-size: 2.75rem; line-height: 1.1; }
.plan-term, .plan-price s { color: var(--ritel-muted); font-size: .9375rem; }
.plan-term { flex-basis: 100%; }
.plan-price s { order: 1; }
.plan .btn { margin-top: auto; white-space: normal; }
</style>
