<template>
  <dl class="limits">
    <div v-for="row in limits" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
    <div v-if="models.length" class="models"><dt>{{ t('payment.planCard.models') }}</dt><dd>{{ models.join(' · ') }}</dd></div>
  </dl>
  <p v-if="plan.description" class="text-ink-muted">{{ plan.description }}</p>
  <ul v-if="features.length" class="benefits">
    <li v-for="feature in features" :key="feature"><Icon name="check" size="sm" :stroke-width="2.5" />{{ feature }}</li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { hasPositivePlanLimit, planCustomFeatures } from '@/components/payment/planGroupTerms'
import type { SubscriptionPlan } from '@/types/payment'

const props = defineProps<{ plan: SubscriptionPlan }>()
const { t } = useI18n()
const features = computed(() => planCustomFeatures(props.plan.features))
const scopeNames: Record<string, string> = { claude: 'Claude', gemini_text: 'Gemini', gemini_image: 'Imagen' }
const models = computed(() => props.plan.group_platform === 'antigravity'
  ? (props.plan.supported_model_scopes ?? []).map(scope => scopeNames[scope] || scope) : [])
const limits = computed(() => {
  const plan = props.plan
  const rows = ([['dailyLimit', plan.daily_limit_usd], ['weeklyLimit', plan.weekly_limit_usd], ['monthlyLimit', plan.monthly_limit_usd]] as const)
    .filter(([, value]) => hasPositivePlanLimit(value))
    .map(([key, value]) => ({ label: t(`payment.planCard.${key}`), value: `$${value}` }))
  return rows.length ? rows : [{ label: t('payment.planCard.quota'), value: t('payment.planCard.unlimited') }]
})
</script>

<style scoped>
.limits { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.limits div { flex: 1 1 4.5rem; }
.limits .models { flex-basis: 100%; }
.limits dt { color: var(--ritel-muted); font-size: .875rem; }
.limits dd { font-weight: 700; font-variant-numeric: tabular-nums; }
.benefits { display: grid; gap: 6px; font-size: .9375rem; }
.benefits li { display: flex; align-items: baseline; gap: 10px; }
.benefits li :deep(svg) { position: relative; top: 3px; flex: none; color: var(--ritel-primary); }
</style>
