<template>
  <component :is="embedded ? 'section' : AppLayout">
    <div class="open-page">
      <CheckoutBalance v-if="!embedded" :balance="user?.balance" />
      <div class="redeem">
        <div class="open-page">
          <form class="card card-body redeem-form" @submit.prevent="handleRedeem">
            <AppHeading as="h2" variant="subsection"><label for="code">{{ t('redeem.redeemCodeLabel') }}</label></AppHeading>
            <input
              id="code" v-model="redeemCode" class="input" type="text" required autocomplete="off" autocapitalize="off" spellcheck="false"
              :placeholder="t('redeem.redeemCodePlaceholder')" :disabled="submitting" aria-describedby="code-hint"
            />
            <p id="code-hint" class="text-sm text-ink-muted">{{ t('billing.codeHint') }}</p>
            <button type="submit" :disabled="!redeemCode.trim() || submitting" :aria-busy="submitting" class="btn btn-primary">
              {{ submitting ? t('redeem.redeeming') : t('redeem.redeemButton') }}
            </button>
            <p v-if="errorMessage" class="redeem-result is-error" role="alert">{{ errorMessage }}</p>
            <div v-if="redeemResult" class="redeem-result" role="status">
              <BrandShape shape="burst" tone="leaf" :size="48"><Icon name="check" size="md" :stroke-width="2.5" /></BrandShape>
              <div class="min-w-0 flex-1">
                <strong>{{ redeemResult.message }}</strong>
                <p v-if="redeemResult.type === 'balance'">{{ t('redeem.added') }}: ${{ redeemResult.value.toFixed(2) }}</p>
                <p v-else-if="redeemResult.type === 'concurrency'">{{ t('redeem.added') }}: {{ redeemResult.value }} {{ t('redeem.concurrentRequests') }}</p>
                <p v-else-if="redeemResult.type === 'subscription'">{{ t('redeem.subscriptionAssigned') }}<template v-if="redeemResult.group_name"> - {{ redeemResult.group_name }}</template><template v-if="redeemResult.validity_days"> ({{ t('redeem.subscriptionDays', { days: redeemResult.validity_days }) }})</template></p>
                <p v-if="redeemResult.new_balance !== undefined">{{ t('redeem.newBalance') }}: ${{ formatDisplayAmount(redeemResult.new_balance, 2) }}</p>
                <p v-if="redeemResult.new_concurrency !== undefined">{{ t('redeem.newConcurrency') }}: {{ redeemResult.new_concurrency }} {{ t('redeem.requests') }}</p>
              </div>
              <router-link v-if="lottery.enabled && redeemResult.type === 'balance' && redeemResult.value > 0" to="/lottery" class="btn btn-sm btn-secondary">{{ t('lottery.goLottery') }}</router-link>
            </div>
            <details>
              <summary class="font-semibold">{{ t('redeem.aboutCodes') }}</summary>
              <p>{{ t('redeem.codeRule2') }}</p>
              <p v-if="contactInfo">{{ t('redeem.codeRule3') }} {{ contactInfo }}</p>
            </details>
          </form>
          <UserAutoCredit v-if="user" :key="user.id" show-history />
          <CheckoutRewards source="redeem" />
        </div>
        <section class="card card-body redeem-history" aria-labelledby="redeem-history">
          <AppHeading id="redeem-history" as="h2" variant="subsection">{{ t('redeem.recentActivity') }}</AppHeading>
          <p v-if="historyError" class="redeem-result is-error" role="alert">{{ t('redeem.historyLoadFailed') }}</p>
          <div v-if="loadingHistory" class="segmented" role="status" :aria-label="t('common.loading')"><i v-for="n in 4" :key="n" class="skeleton h-16" /></div>
          <DocumentRows v-else-if="history.length > 0" :items="history" item-key="id" :estimate-height="76" item-class="redeem-row">
            <template #default="{ item }">
              <div class="segmented-row">
                <BrandShape :shape="isBalanceType(item.type) ? 'cookie9' : isSubscriptionType(item.type) ? 'clover' : 'gem'" :tone="isBalanceType(item.type) ? 'leaf' : isSubscriptionType(item.type) ? 'violet' : 'blue'" :size="42">
                  <Icon :name="isBalanceType(item.type) ? 'dollar' : isSubscriptionType(item.type) ? 'badge' : 'bolt'" size="sm" />
                </BrandShape>
                <div class="min-w-0 flex-1">
                  <p class="font-semibold">{{ getHistoryItemTitle(item) }}</p>
                  <p class="text-sm text-ink-muted">{{ formatTimestamp(item.used_at) }}</p>
                  <p v-if="item.notes" class="truncate text-sm text-ink-muted" :title="item.notes">{{ item.notes }}</p>
                </div>
                <div class="min-w-0 text-right">
                  <p class="font-bold tabular-nums">{{ formatHistoryValue(item) }}</p>
                  <p class="text-sm text-ink-muted">{{ isAdminAdjustment(item.type) ? t('redeem.adminAdjustment') : `${item.code.slice(0, 8)}...` }}</p>
                </div>
              </div>
            </template>
          </DocumentRows>
          <EmptyState v-else-if="!historyError" icon="gift" :title="t('billing.noActivity')" />
          <InfiniteListSentinel :loading="loadingHistory || loadingMoreHistory || refreshingHistory || submitting" :error="historyError" :has-more="hasMoreHistory" @load-more="loadMoreHistory" @retry="retryHistory" />
        </section>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount, formatTimestamp } from '@/utils/consoleDisplay'

import DocumentRows from '@/components/common/DocumentRows.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useLotteryStore } from '@/stores/lottery'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { redeemAPI, authAPI, type RedeemHistoryItem } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import UserAutoCredit from '@/components/user/UserAutoCredit.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import CheckoutBalance from '@/features/checkout/CheckoutBalance.vue'
import CheckoutRewards from '@/features/checkout/CheckoutRewards.vue'
import Icon from '@/components/icons/Icon.vue'

withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const lottery = useLotteryStore()
const subscriptionStore = useSubscriptionStore()

const user = computed(() => authStore.user)

const redeemCode = ref('')
const submitting = ref(false)
const redeemResult = ref<{
  message: string
  type: string
  value: number
  new_balance?: number
  new_concurrency?: number
  group_name?: string
  validity_days?: number
} | null>(null)
const errorMessage = ref('')

const contactInfo = ref('')

// Helper functions for history display
const isBalanceType = (type: string) => {
  return type === 'balance' || type === 'admin_balance'
}

const isSubscriptionType = (type: string) => {
  return type === 'subscription'
}

const isAdminAdjustment = (type: string) => {
  return type === 'admin_balance' || type === 'admin_concurrency'
}

const getHistoryItemTitle = (item: RedeemHistoryItem) => {
  if (item.type === 'balance') {
    return t('redeem.balanceAddedRedeem')
  } else if (item.type === 'admin_balance') {
    return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
  } else if (item.type === 'concurrency') {
    return t('redeem.concurrencyAddedRedeem')
  } else if (item.type === 'admin_concurrency') {
    return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
  } else if (item.type === 'subscription') {
    return t('redeem.subscriptionAssigned')
  }
  return t('common.unknown')
}

const formatHistoryValue = (item: RedeemHistoryItem) => {
  if (isBalanceType(item.type)) {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}$${item.value.toFixed(2)}`
  } else if (isSubscriptionType(item.type)) {
    const term = t('redeem.subscriptionDays', { days: item.validity_days || Math.round(item.value) })
    return item.group?.name ? `${term} · ${item.group.name}` : term
  } else {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}${item.value} ${t('redeem.requests')}`
  }
}

const {
  items: history, loading: loadingHistory, loadingMore: loadingMoreHistory, refreshing: refreshingHistory,
  error: historyError, hasMore: hasMoreHistory, refresh: fetchHistory, loadMore: loadMoreHistory, retry: retryHistory,
} = useInfiniteList<RedeemHistoryItem>({
  pageSize: 50,
  keyOf: item => item.id,
  fetchPage: page => redeemAPI.getHistory(page, 50),
})
watch(historyError, error => { if (error) appStore.showError(t('redeem.historyLoadFailed')) })

const handleRedeem = async () => {
  if (submitting.value) return
  if (!redeemCode.value.trim()) {
    appStore.showError(t('redeem.pleaseEnterCode'))
    return
  }

  submitting.value = true
  errorMessage.value = ''
  redeemResult.value = null

  try {
    const result = await redeemAPI.redeem(redeemCode.value.trim())

    redeemResult.value = result
    if (result.type === 'balance') void lottery.refresh(true)

    // Refresh user data to get updated balance/concurrency
    try {
      await authStore.refreshUser()
    } catch (error) {
      console.error('Failed to refresh user after redeem:', error)
      appStore.showWarning(t('redeem.userRefreshFailed'))
    }

    // If subscription type, immediately refresh subscription status
    if (result.type === 'subscription') {
      try {
        await subscriptionStore.fetchActiveSubscriptions(true, { afterWrite: true }) // force refresh
      } catch (error) {
        console.error('Failed to refresh subscriptions after redeem:', error)
        appStore.showWarning(t('redeem.subscriptionRefreshFailed'))
      }
    }

    // Clear the input
    redeemCode.value = ''

    // Refresh history
    await fetchHistory()

    // Show success toast
    appStore.showSuccess(t('redeem.codeRedeemSuccess'))
  } catch (error: any) {
    errorMessage.value = error.response?.data?.detail || t('redeem.failedToRedeem')

    appStore.showError(t('redeem.redeemFailed'))
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  fetchHistory()
  try {
    const settings = await authAPI.getPublicSettings()
    contactInfo.value = settings.contact_info || ''
  } catch (error) {
    console.error('Failed to load contact info:', error)
  }
})
</script>

<style scoped>
.redeem { display: grid; align-items: start; gap: var(--ritel-gap); grid-template-columns: minmax(300px, 2fr) minmax(0, 3fr); }
.redeem-form { display: grid; gap: 12px; overflow-wrap: anywhere; }
.redeem-form .input { min-height: 56px; }
.redeem-form details { color: var(--ritel-muted); font-size: .9375rem; }
.redeem-form details:not([open]) { margin-bottom: -10px; }
.redeem-result { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 14px 18px; border-radius: 26px; background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); overflow-wrap: anywhere; }
.redeem-result.is-error { background: rgb(var(--ritel-red-100)); color: rgb(var(--ritel-red-800)); }
.redeem-history { display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; gap: 18px; }
.redeem-history :deep(.redeem-row) { padding-bottom: 4px; }
.redeem-history .segmented-row { border-radius: 14px; background: var(--ritel-surface-2); }
@media (max-width: 760px) {
  .redeem { grid-template-columns: minmax(0, 1fr); }
  .redeem-form, .redeem-history { padding: 20px; }
  .redeem-history .segmented-row { padding-inline: 14px; flex-wrap: wrap; gap: 8px; }
  .redeem-history .segmented-row > div:first-of-type { flex-basis: 120px; }
  .redeem-history .text-right { margin-left: auto; }
}
</style>
