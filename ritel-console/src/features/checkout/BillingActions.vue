<template>
  <RouterLink v-if="canRecharge" class="btn btn-secondary" to="/purchase?tab=recharge" data-testid="billing-recharge">
    <Icon name="plus" size="sm" />{{ t('billing.recharge') }}
  </RouterLink>
  <RouterLink v-if="paymentAvailable && subscriptionsEnabled" class="btn btn-secondary" to="/purchase?tab=subscription" data-testid="billing-buy-subscription">
    <Icon name="badge" size="sm" />{{ t('billing.buySubscription') }}
  </RouterLink>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'

const { t } = useI18n()
const app = useAppStore()
// Reuse the shell's account-scoped merchant authorization, including closed pilots.
const { canPurchase } = useConsoleNav()
const paymentAvailable = computed(() => canPurchase.value && app.cachedPublicSettings?.payment_enabled != null)
const subscriptionsEnabled = computed(() => resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.subscription))
const canRecharge = computed(() => paymentAvailable.value && app.cachedPublicSettings?.payment_balance_disabled !== true)
</script>
