<template>
  <AppLayout>
    <template #actions><button type="button" class="btn btn-primary" @click="renewSubscription()">{{ t('payment.subscribeNow') }}</button></template>
    <div class="open-page">
      <LoadingSpinner v-if="loading" class="mx-auto my-24" />
      <EmptyState v-else-if="failed" shape="gem" icon="refresh" :title="t('userSubscriptions.failedToLoad')">
        <template #action><button type="button" class="btn btn-secondary" @click="loadSubscriptions">{{ t('common.tryAgain') }}</button></template>
      </EmptyState>
      <EmptyState v-else-if="subscriptions.length === 0" icon="creditCard" shape="clover" tone="violet" :title="t('userSubscriptions.noActiveSubscriptions')" />
      <div v-else class="subscriptions">
        <article v-for="subscription in subscriptions" :key="subscription.id" class="card card-body" :data-inactive="subscription.status !== 'active' || undefined">
          <header>
            <BrandShape v-bind="markFor(String(subscription.group_id))" :size="56"><PlatformIcon :platform="subscription.group?.platform" size="lg" /></BrandShape>
            <div class="min-w-0 flex-1">
              <h2>{{ platformLabel(subscription.group?.platform || '') }}</h2>
              <p class="text-ink-muted">{{ t('consoleFields.subscription', { id: subscription.id }) }}</p>
            </div>
            <button v-if="subscription.status === 'active'" type="button" class="btn btn-tonal" @click="renewSubscription(subscription.group_id)">{{ t('payment.renewNow') }}</button>
            <span v-else class="badge" :class="subscription.status === 'expired' ? 'badge-gray' : 'badge-danger'">{{ subscriptionStatusText(subscription.status) }}</span>
          </header>
          <p v-if="subscription.group?.description" class="text-ink-muted">{{ subscription.group.description }}</p>
          <ul v-if="quotas(subscription).length">
            <li v-for="quota in quotas(subscription)" :key="quota.label">
              <p><strong>{{ quota.label }}</strong><span class="tabular-nums">${{ formatDisplayAmount(quota.used, 2) }} / ${{ formatDisplayAmount(quota.limit, 2) }}</span></p>
              <QuotaBar :value="quota.percent" :label="quota.label" :tone="quota.percent >= 90 ? 'danger' : quota.percent >= 70 ? 'orange' : 'primary'" />
              <small v-if="quota.reset">{{ quota.reset }}</small>
            </li>
          </ul>
          <p v-else class="text-lg font-semibold">{{ t('userSubscriptions.unlimitedDesc') }}</p>
          <p class="subscription-expiry" :data-soon="expiresSoon(subscription) || undefined">
            <span>{{ t('userSubscriptions.expires') }}</span>
            <strong>{{ subscription.expires_at ? formatExpirationDate(subscription.expires_at) : t('userSubscriptions.noExpiration') }}</strong>
          </p>
        </article>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import subscriptionsAPI from '@/api/subscriptions'
import { paymentAPI } from '@/api/payment'
import type { UserSubscription } from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { platformLabel } from '@/utils/platformColors'
import {
  getExpirationDateRelation,
  getRemainingDurationParts,
  isOneTimeDailyQuota,
  type RemainingDurationParts
} from '@/utils/subscriptionQuota'

const { t, te } = useI18n()
const subscriptionStatusText = (status: string) => {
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
  } catch (error) {
    console.error('Failed to load subscriptions:', error)
    failed.value = true
  } finally {
    loading.value = false
  }
}

/** 只列出真正设了上限的周期。 */
function quotas(subscription: UserSubscription) {
  const group = subscription.group
  return [
    { label: t('userSubscriptions.daily'), used: subscription.daily_usage_usd, limit: group?.daily_limit_usd, reset: subscription.daily_window_start && formatDailyUsageWindow(subscription) },
    { label: t('userSubscriptions.weekly'), used: subscription.weekly_usage_usd, limit: group?.weekly_limit_usd, reset: subscription.weekly_window_start && resetText(subscription.weekly_window_start, 168) },
    { label: t('userSubscriptions.monthly'), used: subscription.monthly_usage_usd, limit: group?.monthly_limit_usd, reset: subscription.monthly_window_start && resetText(subscription.monthly_window_start, 720) },
  ].flatMap(row => row.limit ? [{ ...row, used: row.used || 0, limit: row.limit, percent: (row.used || 0) / row.limit * 100 }] : [])
}
const resetText = (start: string | null, hours: number) => t('userSubscriptions.resetIn', { time: formatResetTime(start, hours) })
function expiresSoon(subscription: UserSubscription) {
  const left = subscription.expires_at ? new Date(subscription.expires_at).getTime() - Date.now() : Infinity
  return subscription.status === 'active' && left <= 7 * 86_400_000
}

function formatExpirationDate(expiresAt: string): string {
  const now = new Date()
  const expires = new Date(expiresAt)
  const diff = expires.getTime() - now.getTime()
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24))
  const relation = getExpirationDateRelation(expires, now)

  if (relation === null) return ''

  if (relation === 'expired') {
    return t('userSubscriptions.status.expired')
  }

  const dateStr = formatDateTimeToMinute(expires)

  if (relation === 'today') {
    return `${dateStr} (${t('common.today')})`
  }
  if (relation === 'tomorrow') {
    return `${dateStr} (${t('common.tomorrow')})`
  }

  return t('userSubscriptions.daysRemaining', { days }) + ` (${dateStr})`
}

function formatDurationParts(parts: RemainingDurationParts): string {
  if (parts.days > 0) {
    return `${parts.days}d ${parts.hours}h`
  }

  if (parts.hours > 0) {
    return `${parts.hours}h ${parts.minutes}m`
  }

  return `${parts.minutes}m`
}

function formatDailyUsageWindow(subscription: UserSubscription): string {
  if (isOneTimeDailyQuota(subscription) && subscription.expires_at) {
    const parts = getRemainingDurationParts(subscription.expires_at)
    if (!parts) return t('userSubscriptions.windowNotActive')
    return t('userSubscriptions.quotaEndsIn', { time: formatDurationParts(parts) })
  }

  return resetText(subscription.daily_window_start, 24)
}

function formatResetTime(windowStart: string | null, windowHours: number): string {
  if (!windowStart) return t('userSubscriptions.windowNotActive')

  const start = new Date(windowStart)
  const end = new Date(start.getTime() + windowHours * 60 * 60 * 1000)
  const parts = getRemainingDurationParts(end)

  return parts ? formatDurationParts(parts) : t('userSubscriptions.windowNotActive')
}

onMounted(() => {
  loadSubscriptions()
})
</script>

<style scoped>
.subscriptions { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 440px), 1fr)); gap: var(--ritel-gap); }
.subscriptions article { display: flex; flex-direction: column; gap: 22px; }
.subscriptions [data-inactive] :is(header .brand-shape, ul) { opacity: .55; }
.subscriptions header { display: flex; align-items: center; gap: 16px; }
.subscriptions h2 { font-size: 1.375rem; font-weight: 700; line-height: 1.3; }
.subscriptions ul { display: grid; gap: 18px; }
.subscriptions li { display: grid; gap: 8px; }
.subscriptions li p { display: flex; justify-content: space-between; gap: 12px; }
.subscriptions small { color: var(--ritel-muted); font-size: .875rem; }
.subscription-expiry { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; margin-top: auto; }
.subscription-expiry span { color: var(--ritel-muted); }
.subscription-expiry[data-soon] strong { color: var(--ritel-orange-deep); }
</style>
