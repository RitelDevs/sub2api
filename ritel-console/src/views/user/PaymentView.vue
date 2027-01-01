<template>
  <AppLayout :title="title">
    <template #actions>
      <button v-if="browsing && returnPlan && selection.step === 'recharge'" type="button" class="btn btn-secondary return-plan" data-test="subscription-return" :disabled="busy" @click="resumePlan">
        {{ bt('billing.resume') }} · {{ returnPlan.name }}
      </button>
      <button v-else-if="browsing && selection.step === 'plans' && selection.renewals" type="button" class="btn btn-secondary" :disabled="busy" @click="browse('subscription')">
        {{ t('billing.allPlans') }}
      </button>
    </template>
    <div ref="page" class="open-page">
      <LoadingSpinner v-if="loadState === 'loading'" class="mx-auto my-24" />
      <EmptyState
        v-else-if="loadState === 'failed' || !checkout" class="card" :title="t('billing.checkoutError')"
        :action-text="t('common.retry')" :action-icon="false" @action="loadCheckout()"
      />
      <template v-else>
        <p v-if="checkout.merchant_test_access" data-test="merchant-test-access" class="pay-note">{{ t('paymentRetail.merchantTest') }}</p>
        <section v-if="lookupOnly" class="card card-body space-y-4">
          <p role="alert">{{ t('payment.dfy.unknown') }}</p>
          <RouterLink class="btn btn-primary" :to="lookupOnly">{{ t('payment.dfy.lookup') }}</RouterLink>
        </section>
        <PaymentStatusPanel
          v-else-if="order" :key="order.orderId" :order-id="order.orderId" :order-type="order.orderType"
          :confirmation="order.confirmation" :restored="restored" @view-order="gateway.showResult(order, $event)"
          :amount="order.amount" :pay-amount="order.payAmount" :currency="order.currency || currency"
          :qr-code="order.qrCode" :expires-at="order.expiresAt" :payment-type="order.paymentType"
          :pay-url="order.payUrl" :out-trade-no="order.outTradeNo" :mobile-alipay-deep-link="order.alipayMobilePrecreateDeepLink"
          :retail-quote="order.retailQuote" :payment-claim-mode="order.paymentClaimMode" :account-email="user?.email"
          :refund-reconciliation-pending="order.refundReconciliationPending"
          @checkout-unavailable="gateway.updateHosted()" @checkout-available="gateway.updateHosted"
          @done="done" @success="gateway.finish('success')" @settled="gateway.settled"
        />
        <EmptyState v-else-if="!tabs.length" :title="t('payment.billingUnavailable')" />
        <template v-else>
          <CheckoutBalance v-if="browsing && !checkout.balance_disabled" :balance="user?.balance" compact>
            <button v-if="tabs.length > 1 && !returnPlan" type="button" class="btn btn-secondary" data-test="change-task" :disabled="busy" @click="browse(tab === 'recharge' ? 'subscription' : 'recharge')">
              <Icon :name="tab === 'recharge' ? 'badge' : 'plus'" size="sm" />
              {{ t(tab === 'recharge' ? 'billing.buySubscription' : 'billing.recharge') }}
            </button>
            <RouterLink v-if="tab === 'recharge' && !isSimpleMode && !busy" class="btn btn-secondary" to="/billing?tab=redeem">
              <Icon name="gift" size="sm" />{{ t('billing.redeemAction') }}
            </RouterLink>
          </CheckoutBalance>
          <p v-if="notice" class="pay-note" :class="{ 'is-good': notice.kind === 'success' }" :role="notice.kind === 'success' ? 'status' : 'alert'">
            {{ t(notice.key) }}
          </p>
          <RechargePanel
            v-if="selection.step === 'recharge'" :key="`${user?.id}-${route.query.coupon ?? ''}`"
            v-model:amount="amount" v-model:choice="choice" v-model:coupon-id="couponId" :checkout="rechargeCheckout ?? checkout"
            :order-error="error" :busy="busy" @submit="submit"
          />
          <PlanCatalog
            v-else-if="selection.step === 'plans'" :plans="selection.renewals ?? checkout.plans"
            :subscriptions="activeSubscriptions" @select="selectPlan"
          />
          <SubscriptionReview
            v-else v-model:choice="choice" v-model:renewal-mode="selection.renewalMode" :checkout="checkout"
            :order-error="error" :plan="selection.plan" :subscriptions="activeSubscriptions" :balance="user?.balance ?? 0" :pending="!!pending" :busy="busy"
            @cancel="cancelPlan" @submit="submit" @buy="buyWithBalance" @top-up="topUp"
          />
        </template>
        <CheckoutHelp v-if="browsing" :text="checkout.help_text" :image="checkout.help_image_url" />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import CheckoutBalance from '@/features/checkout/CheckoutBalance.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { rechargeMethods } from '@/components/payment/fees'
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
  checkout, loadState, loadCheckout, user, activeSubscriptions, isSimpleMode, tabs, tab, browsing,
  selection, browse, choice, amount, couponId, returnPlan, selectPlan, cancelPlan, resumePlan, topUp,
  busy, notice, buyWithBalance, pending, submit, gateway, currency, done,
} = useCheckoutFeature(route, useRouter())
const { order, restored, error, lookupOnly } = gateway
const page = ref<HTMLElement>()
// A plan can be selected several screens down. Start the review at its terms, even on phones.
watch([() => selection.value.step, loadState], ([step], [previousStep, previousState]) => {
  if (step === previousStep || previousState !== 'ready' || !page.value?.isConnected || order.value) return
  page.value.querySelector<HTMLElement>('#selected-plan-title')?.focus({ preventScroll: true })
  if (page.value.getBoundingClientRect().top < 0) page.value.scrollIntoView({ block: 'start' })
}, { flush: 'post' })
// RechargePanel holds its checkout for the lifetime of the draft. Keep the rates live
// without remounting the coupon picker or changing subscription and order data.
const rechargeCheckout = computed(() => {
  const info = checkout.value
  if (!info || info.balance_retail_pricing_enabled || !(info.recharge_fee_waiver_min || info.usdt_recharge_fee_waiver_min)) return
  const methods = computed(() => rechargeMethods(info, amount.value ?? 0))
  return { ...info, get methods() { return methods.value } }
})
const title = computed(() => {
  if (order.value || !tabs.value.length || loadState.value !== 'ready') return t('payment.title')
  if (selection.value.step === 'review') return t('billing.reviewPlan')
  if (selection.value.step === 'plans' && selection.value.renewals) return t('billing.chooseRenewal')
  return t(tab.value === 'recharge' ? 'billing.recharge' : 'payment.selectPlan')
})
</script>

<style scoped>
.return-plan { white-space: normal; overflow-wrap: anywhere; }
.pay-note { display: flex; min-height: 60px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 14px 10px 24px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.pay-note.is-good { background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
</style>
