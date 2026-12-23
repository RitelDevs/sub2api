<template>
  <component :is="embedded ? 'section' : AppLayout">
    <div class="redeem">
      <form class="redeem-form" :data-embedded="embedded || undefined" @submit.prevent="handleRedeem">
        <span class="redeem-shape" aria-hidden="true" />
        <p v-if="!embedded" class="redeem-balance"><span>{{ t('redeem.currentBalance') }}</span><strong class="ritel-number-display">${{ formatDisplayAmount(user?.balance, 2) || '0.00' }}</strong></p>
        <label for="code">{{ t('redeem.redeemCodeLabel') }}</label>
        <div class="redeem-field">
          <input id="code" v-model="redeemCode" type="text" required autocomplete="off" autocapitalize="off" spellcheck="false" :placeholder="t('redeem.redeemCodePlaceholder')" :disabled="submitting" />
          <button type="submit" :disabled="!redeemCode.trim() || submitting" :aria-busy="submitting" class="btn btn-lg" :class="embedded ? 'btn-tonal' : 'btn-primary'">{{ submitting ? t('redeem.redeeming') : t('redeem.redeemButton') }}</button>
        </div>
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
        <p class="text-sm">{{ t('redeem.codeRule1') }} {{ t('redeem.codeRule2') }}<template v-if="contactInfo"> {{ t('redeem.codeRule3') }} {{ contactInfo }}</template></p>
      </form>

      <UserAutoCredit v-if="user" :key="user.id" show-history />
      <LotteryRechargeNotice source="redeem" />

      <section class="card card-body redeem-history" aria-labelledby="redeem-history">
        <h2 id="redeem-history">{{ t('redeem.recentActivity') }}</h2>
        <p v-if="historyError" class="redeem-result is-error" role="alert">{{ t('redeem.historyLoadFailed') }}<button type="button" class="btn btn-sm btn-secondary" :disabled="loadingHistory" @click="retryHistory()">{{ t('common.tryAgain') }}</button></p>
        <div v-if="loadingHistory" class="segmented" role="status" :aria-label="t('common.loading')"><i v-for="n in 4" :key="n" class="skeleton h-16" /></div>
        <DocumentRows v-else-if="history.length > 0" :items="history" item-key="id" :estimate-height="76" item-class="redeem-row">
          <template #default="{ item }">
            <div class="segmented-row">
              <BrandShape :shape="isBalanceType(item.type) ? 'cookie9' : isSubscriptionType(item.type) ? 'clover' : 'gem'" :tone="isBalanceType(item.type) ? 'leaf' : isSubscriptionType(item.type) ? 'violet' : 'blue'" :size="42">
                <Icon :name="isBalanceType(item.type) ? 'dollar' : isSubscriptionType(item.type) ? 'badge' : 'bolt'" size="sm" />
              </BrandShape>
              <div class="min-w-0 flex-1">
                <p class="font-semibold">{{ getHistoryItemTitle(item) }}</p>
                <p class="text-sm text-ink-muted">{{ formatDateTime(item.used_at) }}</p>
                <p v-if="item.notes" class="truncate text-sm text-ink-muted" :title="item.notes">{{ item.notes }}</p>
              </div>
              <div class="text-right">
                <p class="font-bold tabular-nums">{{ formatHistoryValue(item) }}</p>
                <p class="text-sm text-ink-muted">{{ isAdminAdjustment(item.type) ? t('redeem.adminAdjustment') : `${item.code.slice(0, 8)}...` }}</p>
              </div>
            </div>
          </template>
        </DocumentRows>
        <p v-else-if="!historyError" class="py-10 text-center text-ink-muted">{{ t('redeem.historyWillAppear') }}</p>
        <InfiniteListSentinel :loading="loadingHistory || loadingMoreHistory || refreshingHistory || submitting" :error="historyError" :has-more="hasMoreHistory" @load-more="loadMoreHistory" @retry="retryHistory" />
      </section>
    </div>
  </component>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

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
import LotteryRechargeNotice from '@/components/lottery/LotteryRechargeNotice.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime } from '@/utils/format'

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
    // 订阅类型显示有效天数和分组名称
    const days = item.validity_days || Math.round(item.value)
    const groupName = item.group?.name || ''
    return groupName ? `${days}${t('redeem.days')} - ${groupName}` : `${days}${t('redeem.days')}`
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
.redeem { display: grid; gap: var(--ritel-gap); }
.redeem > * { min-width: 0; }
.redeem-form { position: relative; display: grid; gap: 14px; overflow: hidden; padding: 30px 32px; border-radius: 40px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); isolation: isolate; }
.redeem-shape { position: absolute; z-index: -1; top: -90px; right: -60px; width: 280px; height: 280px; background: var(--ritel-orange-mid); clip-path: var(--ritel-shape-clover8); opacity: .5; }
.redeem-balance { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 14px; margin-bottom: 14px; }
.redeem-balance span, .redeem-form label { font-weight: 600; }
.redeem-balance strong { flex-basis: 100%; font-size: clamp(2.75rem, 5vw, 4.25rem); line-height: 1.15; }
.redeem-field { display: flex; gap: 8px; padding: 8px; border-radius: 38px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.redeem-field input { width: 100%; min-width: 0; flex: 1; padding: 0 22px; border: 0; border-radius: 30px; background: transparent; font-size: 1.25rem; font-weight: 600; letter-spacing: .02em; }
.redeem-field input::placeholder { color: var(--ritel-muted); font-weight: 400; letter-spacing: 0; }
.redeem-result { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 14px 18px; border-radius: 26px; background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); overflow-wrap: anywhere; }
.redeem-result.is-error { background: rgb(var(--ritel-red-100)); color: rgb(var(--ritel-red-800)); }
.redeem-history { display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; gap: 18px; }
.redeem-history h2 { font-size: 1.375rem; font-weight: 700; }
.redeem-history :deep(.redeem-row) { padding-bottom: 4px; }
.redeem-history .segmented-row { border-radius: 14px; background: var(--ritel-surface-2); }
@media (max-width: 639px) {
  .redeem-form { padding: 24px 20px; border-radius: 32px; }
  .redeem-field { flex-direction: column; border-radius: 28px; }
  .redeem-field input { min-height: 52px; padding-inline: 14px; }
  .redeem-history .segmented-row { padding-inline: 14px; flex-wrap: wrap; gap: 8px; }
  .redeem-history .segmented-row > div:first-of-type { flex-basis: 120px; }
  .redeem-history .text-right { margin-left: auto; }
}
</style>
