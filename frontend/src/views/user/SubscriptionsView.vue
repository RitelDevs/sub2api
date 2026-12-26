<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-primary" @click="renewSubscription()">{{ t('payment.subscribeNow') }}</button>
      <RefreshButton :spinning="loading" :disabled="loading" @click="loadSubscriptions" />
    </template>
    <div class="open-page">
      <LoadingSpinner v-if="loading" class="mx-auto my-24" />
      <EmptyState v-else-if="failed" shape="gem" icon="refresh" :title="t('userSubscriptions.failedToLoad')">
        <template #action><button type="button" class="btn btn-secondary" @click="loadSubscriptions">{{ t('common.tryAgain') }}</button></template>
      </EmptyState>
      <template v-else>
        <EmptyState v-if="!active.length" icon="creditCard" shape="clover" tone="violet" :title="t('userSubscriptions.noActiveSubscriptions')" />
        <div v-else class="subscriptions">
          <article v-for="{ sub, periods, binding } in active" :key="sub.id" class="card card-body subscription">
            <header class="flex items-center gap-3">
              <BrandShape v-bind="markFor(String(sub.group_id))" :size="52"><PlatformIcon :platform="sub.group?.platform" size="lg" /></BrandShape>
              <div class="min-w-0 flex-1">
                <AppHeading variant="subsection" as="h2">{{ nameOf(sub) }}</AppHeading>
                <p class="text-sm text-ink-muted">{{ subtitle(sub) }}</p>
              </div>
              <button type="button" class="btn btn-tonal btn-sm" @click="renewSubscription(sub.group_id)">{{ t('payment.renewNow') }}</button>
            </header>
            <div class="quota" :data-low="binding && binding.percent >= 90 || undefined">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3">
                <span class="font-medium">{{ copy('available') }}</span>
                <span v-if="binding" class="text-sm text-ink-muted">{{ copy('limitedBy', { period: binding.label, limit: formatMoney(binding.limit) }) }}</span>
              </div>
              <strong v-if="binding" class="ritel-number-display" data-testid="available-quota">{{ formatMoney(binding.remaining) }}</strong>
              <strong v-else class="text-2xl">{{ sub.group ? t('userSubscriptions.unlimited') : copy('missingQuota') }}</strong>
              <template v-if="binding">
                <QuotaBar :value="100 - binding.percent" :label="copy('available')" :tone="binding.percent >= 90 ? 'danger' : 'primary'" />
                <p class="text-sm text-ink-muted">{{ binding.reset }}</p>
              </template>
            </div>
            <p class="expiry flex flex-wrap justify-between gap-x-2" :data-soon="expiresSoon(sub) || undefined">
              <span class="text-ink-muted">{{ t('userSubscriptions.expires') }}</span>
              <strong>{{ sub.expires_at ? formatExpirationDate(sub.expires_at) : t('userSubscriptions.noExpiration') }}</strong>
            </p>
            <details>
              <summary class="font-semibold">{{ copy(periods.length ? 'usageDetails' : 'subscriptionDetails') }}</summary>
              <div class="grid gap-4 pb-2 pt-1 text-sm">
                <div v-for="period in periods" :key="period.label" class="grid gap-1">
                  <p class="flex flex-wrap justify-between gap-x-2"><strong>{{ period.label }}</strong><strong class="tabular-nums">{{ formatMoney(period.remaining) }}</strong></p>
                  <QuotaBar :value="100 - period.percent" :label="`${period.label} · ${copy('remaining')}`" :tone="period.percent >= 90 ? 'danger' : 'primary'" />
                  <p class="flex flex-wrap justify-between gap-x-2 text-ink-muted">
                    <span>{{ usageText(period) }}</span><span>{{ period.reset }}</span>
                  </p>
                </div>
                <p v-if="sub.starts_at" class="text-ink-muted">{{ copy('starts') }} {{ formatTimestamp(sub.starts_at) }}</p>
                <p v-if="sub.group?.description">{{ sub.group.description }}</p>
              </div>
            </details>
          </article>
        </div>
        <div v-if="inactive.length" class="segmented">
          <details v-for="{ sub, periods } in inactive" :key="sub.id" class="past-subscription">
            <summary class="segmented-row">
              <PlatformIcon :platform="sub.group?.platform" size="lg" />
              <strong class="flex-1">{{ nameOf(sub) }}</strong>
              <StatusBadge :status="sub.status" :tone="sub.status === 'expired' ? 'neutral' : 'danger'" :label="subscriptionStatusText(sub.status)" />
            </summary>
            <div class="grid gap-2 px-5 pb-5 text-sm text-ink-muted">
              <p>{{ subtitle(sub) }}</p>
              <p v-if="sub.expires_at">{{ t('userSubscriptions.expires') }} {{ formatTimestamp(sub.expires_at) }}</p>
              <p v-if="sub.group?.description">{{ sub.group.description }}</p>
              <p v-for="period in periods" :key="period.label">{{ period.label }} · {{ usageText(period) }}</p>
            </div>
          </details>
        </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { usePurchaseCopy } from './purchases/messages'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import subscriptionsAPI from '@/api/subscriptions'
import { paymentAPI } from '@/api/payment'
import type { UserSubscription } from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import { platformLabel } from '@/utils/platformColors'
import {
  getExpirationDateRelation,
  getRemainingDurationParts,
  isOneTimeDailyQuota,
  type RemainingDurationParts
} from '@/utils/subscriptionQuota'

const { t, te } = useI18n()
const copy = usePurchaseCopy()
const subscriptionStatusText = (status: string) => {
  if (status === 'suspended') return copy('suspended')
  const key = `userSubscriptions.status.${status}`
  return typeof te === 'function' && !te(key) ? status : t(key)
}
const router = useRouter()
const appStore = useAppStore()

const subscriptions = ref<UserSubscription[]>([])
const loading = ref(true)
const failed = ref(false)

async function renewSubscription(groupId?: number) {
  try {
    await appStore.fetchPublicSettings(true)
  } catch {
    appStore.showError(t('billing.checkoutError'))
    return
  }
  if (appStore.cachedPublicSettings?.payment_enabled === false) {
    // The public flag cannot authorize the private merchant pilot.
    try {
      const { data } = await paymentAPI.getConfig()
      if (data.enabled !== true || data.merchant_test_access !== true) {
        appStore.showInfo(t('purchase.notEnabledDesc'))
        return
      }
    } catch {
      appStore.showInfo(t('purchase.notEnabledDesc'))
      return
    }
  }
  await router.push({ path: '/purchase', query: groupId ? { tab: 'subscription', group: String(groupId) } : { tab: 'subscription' } })
}

async function loadSubscriptions() {
  try {
    loading.value = true
    failed.value = false
    subscriptions.value = await subscriptionsAPI.getMySubscriptions()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function nameOf(sub: UserSubscription) {
  return sub.group?.name || platformLabel(sub.group?.platform || '') || t('payment.groupFallback', { id: sub.group_id })
}

function subtitle(sub: UserSubscription) {
  const platform = sub.group?.platform && platformLabel(sub.group.platform)
  return platform && platform !== nameOf(sub) ? `${platform} · #${sub.id}` : t('consoleFields.subscription', { id: sub.id })
}

// Every metered period applies to the same request. Never add these balances together.
const summaries = computed(() => subscriptions.value.map(sub => {
  const periods = (['daily', 'weekly', 'monthly'] as const).flatMap(period => {
    const limit = sub.group?.[`${period}_limit_usd`]
    if (limit == null || limit <= 0) return []
    const used = sub[`${period}_usage_usd`] ?? 0
    const reset = resetTime(sub, period)
    return [{ label: t(`userSubscriptions.${period}`), used, limit, reset,
      remaining: Math.max(0, limit - used), percent: used / limit * 100 }]
  })
  const [binding] = [...periods].sort((a, b) => a.remaining - b.remaining)
  return { sub, periods, binding }
}))
const active = computed(() => summaries.value.filter(({ sub }) => sub.status === 'active'))
const inactive = computed(() => summaries.value.filter(({ sub }) => sub.status !== 'active'))

function usageText(period: { used: number; limit: number }) {
  return t('userSubscriptions.usageOf', { used: formatMoney(period.used), limit: formatMoney(period.limit) })
}

function expiresSoon(subscription: UserSubscription) {
  return subscription.expires_at && Date.parse(subscription.expires_at) - Date.now() <= 7 * 86_400_000
}

function formatExpirationDate(expiresAt: string): string {
  const relation = getExpirationDateRelation(expiresAt)
  const date = formatTimestamp(expiresAt)
  if (!relation) return '—'
  if (relation === 'expired') return t('userSubscriptions.status.expired')
  const days = Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000)
  const relative = relation === 'later' ? t('userSubscriptions.daysRemaining', { days }) : t(`common.${relation}`)
  return `${relative} · ${date}`
}

function formatDurationParts({ days, hours, minutes }: RemainingDurationParts) {
  if (days > 0) return copy('daysHours', { days, hours })
  return hours > 0 ? copy('hoursMinutes', { hours, minutes }) : copy('minutes', { minutes })
}

function resetTime(sub: UserSubscription, period: 'daily' | 'weekly' | 'monthly') {
  const start = sub[`${period}_window_start`]
  const expiry = sub.expires_at ? Date.parse(sub.expires_at) : Infinity
  const oneTime = period === 'daily' && isOneTimeDailyQuota(sub)
  if (!start && !oneTime) return t('userSubscriptions.windowNotActive')
  const hours = { daily: 24, weekly: 168, monthly: 720 }[period]
  const reset = start && !oneTime ? Date.parse(start) + hours * 3_600_000 : expiry
  const parts = getRemainingDurationParts(new Date(Math.min(reset, expiry)))
  if (!parts) return t('userSubscriptions.windowNotActive')
  return t(reset >= expiry ? 'userSubscriptions.quotaEndsIn' : 'userSubscriptions.resetIn', { time: formatDurationParts(parts) })
}

onMounted(loadSubscriptions)
</script>

<style scoped>
.subscriptions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); align-items: start; gap: var(--ritel-gap); }
.subscription { display: grid; gap: 16px; min-width: 0; overflow-wrap: anywhere; }
.quota { display: grid; gap: 8px; padding-block: 6px; }
.quota .ritel-number-display { font-size: clamp(2.5rem, 5vw, 3.5rem); line-height: 1.1; color: var(--ritel-primary); }
.quota[data-low] strong { color: var(--ritel-danger); }
.expiry[data-soon] strong { color: var(--ritel-orange-deep); }
.subscription details { margin-bottom: -8px; }
.past-subscription { overflow-wrap: anywhere; }
@media (max-width: 639px) {
  .subscription { padding: 20px; gap: 12px; }
  .expiry { font-size: .875rem; }
}
</style>
