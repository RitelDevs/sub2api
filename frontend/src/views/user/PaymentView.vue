<template>
  <AppLayout :title="title">
    <template #actions>
      <SegmentedControl
        v-if="browsing && tabs.length > 1" :model-value="tab" :options="tabs"
        :label="title" :disabled="busy" @update:model-value="switchTab"
      />
    </template>
    <div class="open-page">
      <LoadingSpinner v-if="loadState === 'loading'" class="mx-auto my-24" />
      <EmptyState
        v-else-if="loadState === 'failed' || !checkout" class="card" :title="t('billing.checkoutError')"
        :action-text="t('common.retry')" :action-icon="false" @action="loadCheckout()"
      />
      <template v-else>
        <p v-if="checkout.merchant_test_access" data-test="merchant-test-access" class="pay-note">{{ t('paymentRetail.merchantTest') }}</p>
        <PaymentStatusPanel
          v-if="order" :key="order.orderId" :order-id="order.orderId" :order-type="order.orderType"
          :amount="order.amount" :pay-amount="order.payAmount" :currency="order.currency || currency"
          :qr-code="order.qrCode" :expires-at="order.expiresAt" :payment-type="order.paymentType"
          :pay-url="order.payUrl" :out-trade-no="order.outTradeNo" :mobile-alipay-deep-link="order.alipayMobilePrecreateDeepLink"
          :retail-quote="order.retailQuote" :payment-claim-mode="order.paymentClaimMode" :account-email="user?.email"
          :refund-reconciliation-pending="order.refundReconciliationPending"
          @checkout-unavailable="gateway.updateHosted()" @checkout-available="gateway.updateHosted"
          @done="done" @success="gateway.finish('success')" @settled="gateway.settled"
        />
        <EmptyState v-else-if="!tabs.length" :title="t('payment.billingUnavailable')" />
        <template v-else-if="selection.step === 'recharge'">
          <div v-if="returnPlan" class="pay-note" data-test="subscription-return">
            <strong class="break-words">{{ returnPlan.name }}</strong>
            <button type="button" class="btn btn-sm btn-secondary" :disabled="busy" @click="resumePlan">{{ bt('billing.resume') }}</button>
          </div>
          <p v-if="waiver" class="pay-note is-good text-sm font-medium" role="status" data-testid="waiver-threshold">
            {{ t(waiver.applied ? 'payment.waiverApplied' : 'payment.waiverFrom', { amount: formatPaymentAmount(waiver.threshold, currency) }) }}
          </p>
          <RechargePanel
            :key="user?.id" v-model:amount="amount" v-model:choice="choice" :checkout="rechargeCheckout ?? checkout"
            :balance="user?.balance" :initial-coupon="Number(route.query.coupon) || undefined" :busy="busy" @submit="submit"
          />
        </template>
        <template v-else>
          <p v-if="notice" class="pay-note" :class="{ 'is-good': notice.kind === 'success' }" :role="notice.kind === 'success' ? 'status' : 'alert'">
            {{ t(notice.key) }}
          </p>
          <p v-if="error" class="pay-note" role="alert">{{ error }}</p>
          <PlanCatalog
            v-if="selection.step === 'plans'" :plans="checkout.plans" :subscriptions="activeSubscriptions"
            :group-id="selection.groupId" @select="selectPlan" @dismiss="switchTab('subscription')"
          />
          <SubscriptionReview
            v-else v-model:choice="choice" v-model:renewal-mode="selection.renewalMode" :checkout="checkout"
            :plan="selection.plan" :subscriptions="activeSubscriptions" :balance="user?.balance ?? 0" :pending="!!pending" :busy="busy"
            @cancel="cancelPlan" @submit="submit" @buy="buyWithBalance" @top-up="topUp"
          />
        </template>
        <CheckoutHelp v-if="browsing" :text="checkout.help_text" :image="checkout.help_image_url" />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { formatPaymentAmount } from '@/components/payment/currency'
import { rechargeMethods, rechargeWaiver } from '@/components/payment/fees'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import { billingMessages } from '@/components/user/billingNavigation'
import CheckoutHelp from '@/features/checkout/CheckoutHelp.vue'
import PlanCatalog from '@/features/checkout/PlanCatalog.vue'
import RechargePanel from '@/features/checkout/RechargePanel.vue'
import SubscriptionReview from '@/features/checkout/SubscriptionReview.vue'
import { useCheckoutFeature } from '@/features/checkout/useCheckoutFeature'

const { t } = useI18n()
const { t: bt } = useI18n({ useScope: 'local', messages: billingMessages })
const route = useRoute()
const {
  checkout, loadState, loadCheckout, user, activeSubscriptions, subscriptionEnabled, tabs, tab, browsing,
  selection, switchTab, choice, amount, returnPlan, selectPlan, cancelPlan, resumePlan, topUp,
  busy, notice, buyWithBalance, pending, submit, gateway, currency, done,
} = useCheckoutFeature(route, useRouter())
const { order, error } = gateway
const waiver = computed(() => checkout.value && rechargeWaiver(checkout.value, choice.value.method, amount.value ?? 0))
// RechargePanel holds its checkout for the lifetime of the draft. Keep the rates live
// without remounting the coupon picker or changing subscription and order data.
const rechargeCheckout = computed(() => {
  const info = checkout.value
  if (!info || info.balance_retail_pricing_enabled || !(info.recharge_fee_waiver_min || info.usdt_recharge_fee_waiver_min)) return
  const methods = computed(() => rechargeMethods(info, amount.value ?? 0))
  return { ...info, get methods() { return methods.value } }
})
const title = computed(() => bt(checkout.value?.balance_disabled ? 'billing.plans' : subscriptionEnabled.value ? 'billing.purchase' : 'billing.topUp'))
</script>

<style scoped>
.pay-note { display: flex; min-height: 60px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 14px 10px 24px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.pay-note.is-good { background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
</style>
