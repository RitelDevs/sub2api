<template>
  <div v-if="isOwner && (failed || !subscription)" class="account-update" role="status">
    <template v-if="failed">
      <span>{{ t(subscription ? 'userSubscriptions.failedToLoad' : 'billing.balanceMissing') }}</span>
      <button type="button" class="btn btn-secondary" @click="refresh">{{ t('common.retry') }}</button>
    </template>
    <template v-else>
      <span>{{ t('payment.currentBalance') }}</span>
      <span v-if="loading" class="skeleton h-6 w-24" :aria-label="t('common.loading')" />
      <strong v-else class="tabular-nums" data-testid="payment-current-balance">{{ formatMoney(auth.user?.balance) }}</strong>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useLotteryStore } from '@/stores/lottery'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { formatMoney } from '@/utils/consoleDisplay'

// Mount only once the server confirms fulfillment. A failed read must never retry payment.
const props = defineProps<{ subscription?: boolean; userId?: number }>()
const { t } = useI18n()
const auth = useAuthStore()
const lottery = useLotteryStore()
const subscriptions = useSubscriptionStore()
const owner = props.userId ?? auth.user?.id
const identity = auth.sessionIdentity
const isOwner = computed(() => !!owner && auth.user?.id === owner && auth.sessionIdentity === identity)
const loading = ref(false)
const failed = ref(false)

async function refresh() {
  if (!owner || !isOwner.value || loading.value) return
  loading.value = true
  failed.value = false
  try {
    if (props.subscription) {
      await subscriptions.fetchActiveSubscriptionsIfCurrent(owner)
    } else {
      const profile = await auth.refreshUser()
      failed.value = !Number.isFinite(profile?.balance)
    }
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (isOwner.value && !props.subscription) void lottery.refresh(true)
  void refresh()
})
</script>

<style scoped>
.account-update { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; padding: 16px 20px; border-radius: 24px; background: var(--ritel-surface-2); overflow-wrap: anywhere; }
</style>
