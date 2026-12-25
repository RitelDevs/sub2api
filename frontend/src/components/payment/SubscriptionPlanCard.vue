<template>
  <article class="plan">
    <header>
      <BrandShape v-bind="markFor(plan.name)" :size="52"><PlatformIcon :platform="platform as GroupPlatform" size="lg" /></BrandShape>
      <span v-if="discountText" class="badge plan-discount">{{ discountText }}</span>
    </header>
    <h3 :title="plan.name">{{ plan.name }}</h3>
    <div class="plan-price">
      <span class="text-lg font-semibold">{{ planCurrencySymbol }}</span>
      <span class="ritel-number-display">{{ plan.price }}</span>
      <span v-if="plan.currency" class="font-semibold">{{ plan.currency }}</span>
      <span class="plan-term"><span>{{ pLabel }}</span> <span>/ {{ validitySuffix }}</span></span>
      <s v-if="plan.original_price">{{ planCurrencySymbol }}{{ plan.original_price }}<template v-if="plan.currency"> {{ plan.currency }}</template></s>
    </div>
    <p v-if="plan.description" class="text-ink-muted">{{ plan.description }}</p>
    <dl>
      <div v-for="row in limits" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
      <div v-if="modelScopeLabels.length"><dt>{{ t('payment.planCard.models') }}</dt><dd>{{ modelScopeLabels.join(' · ') }}</dd></div>
    </dl>
    <ul v-if="displayFeatures.length">
      <li v-for="feature in displayFeatures" :key="feature"><Icon name="check" size="sm" :stroke-width="2.5" />{{ feature }}</li>
    </ul>
    <button type="button" class="btn btn-tonal" :disabled="!availableForSale" @click="availableForSale && emit('select', plan)">
      {{ isRenewal ? t('payment.renewNow') : t('payment.subscribeNow') }}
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
import { hasPositivePlanLimit, planCustomFeatures } from './planGroupTerms'
import { platformLabel } from '@/utils/platformColors'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'

const props = defineProps<{ plan: SubscriptionPlan; activeSubscriptions?: UserSubscription[] }>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan] }>()
const { t } = useI18n()

const platform = computed(() => props.plan.group_platform || '')
const displayFeatures = computed(() => planCustomFeatures(props.plan.features))
const availableForSale = computed(() => props.plan.for_sale !== false && (!props.plan.group_status || props.plan.group_status === 'active'))
const isRenewal = computed(() =>
  props.activeSubscriptions?.some(s => s.group_id === props.plan.group_id && s.status === 'active') ?? false
)

const pLabel = computed(() => platformLabel(platform.value))

const discountText = computed(() => {
  if (!props.plan.original_price || props.plan.original_price <= 0) return ''
  const pct = Math.round((1 - props.plan.price / props.plan.original_price) * 100)
  return pct > 0 ? `-${pct}%` : ''
})

const planCurrencySymbol = computed(() => currencySymbol(props.plan.currency || 'USD'))

const MODEL_SCOPE_LABELS: Record<string, string> = {
  claude: 'Claude',
  gemini_text: 'Gemini',
  gemini_image: 'Imagen',
}

const modelScopeLabels = computed(() => {
  if (platform.value !== 'antigravity') return []
  const scopes = props.plan.supported_model_scopes
  if (!scopes || scopes.length === 0) return []
  return scopes.map(s => MODEL_SCOPE_LABELS[s] || s)
})

const limits = computed(() => {
  const rows = ([['dailyLimit', props.plan.daily_limit_usd], ['weeklyLimit', props.plan.weekly_limit_usd], ['monthlyLimit', props.plan.monthly_limit_usd]] as const)
    .filter(([, value]) => hasPositivePlanLimit(value))
    .map(([key, value]) => ({ label: t(`payment.planCard.${key}`), value: `$${value}` }))
  return rows.length ? rows : [{ label: t('payment.planCard.quota'), value: t('payment.planCard.unlimited') }]
})

const validitySuffix = computed(() => planValiditySuffix(props.plan, t))
</script>

<style scoped>
.plan { display: flex; min-width: 0; flex-direction: column; gap: 14px; padding: 26px; border-radius: 36px; background: var(--ritel-surface-1); }
.plan header { display: flex; align-items: center; justify-content: space-between; }
.plan-discount { background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.plan h3 { font-size: 1.25rem; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; }
.plan-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 5px; }
.plan-price .ritel-number-display { font-size: 2.75rem; line-height: 1.1; }
.plan-term, .plan-price s { color: var(--ritel-muted); font-size: .9375rem; }
.plan-term { flex-basis: 100%; }
.plan-price s { order: 1; }
.plan dl { display: grid; gap: 8px; }
.plan dl div { display: flex; justify-content: space-between; gap: 16px; }
.plan dt { flex: none; color: var(--ritel-muted); }
.plan dd { font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.plan ul { display: grid; gap: 6px; font-size: .9375rem; }
.plan li { display: flex; align-items: baseline; gap: 10px; }
.plan li :deep(svg) { position: relative; top: 3px; flex: none; color: var(--ritel-primary); }
.plan .btn { margin-top: auto; }
</style>
