<template>
  <AppLayout>
    <section v-if="trade" class="trade">
      <template v-if="credited !== null">
        <PaymentState kind="success"><h2 role="status" class="text-2xl font-bold">{{ t('billing.catfk.success', { amount: `$${credited.toFixed(4)}` }) }}</h2></PaymentState>
        <PaymentAccountUpdate :user-id="ownerId" />
      </template>
      <template v-else>
        <template v-if="payment && !paid && payment.total_amount > 0">
          <p class="ritel-number-display trade-amount">¥{{ payment.total_amount.toFixed(2) }}</p>
          <template v-if="qrImage">
            <QrFrame><img :src="qrImage" :alt="t('billing.catfk.scan')" width="232" height="232" /></QrFrame>
            <h2 class="text-lg font-bold">{{ t('billing.catfk.scan') }}</h2>
          </template>
        </template>
        <PaymentState v-if="paid || checkoutLoading || payment?.total_amount === 0 || !payment" kind="waiting" />
        <p v-if="!paid && checkoutLoading" role="status">{{ t('billing.catfk.qrLoading') }}</p>
        <div v-else-if="!paid && qrFailed" class="grid justify-items-center gap-3">
          <p role="alert">{{ t('billing.catfk.qrUnavailable') }}</p>
          <button class="btn btn-secondary" @click="loadCheckout">{{ t('billing.catfk.qrRetry') }}</button>
        </div>
        <p role="status">{{ t(paid ? 'billing.catfk.paid' : payment?.total_amount === 0 ? 'billing.catfk.confirming' : 'billing.catfk.waiting') }}</p>
        <p v-if="checkError || paused" role="alert" class="trade-notice">{{ t(checkError ? 'billing.catfk.checkError' : 'billing.catfk.paused') }}</p>
        <a v-if="payment?.payurl && !paid && payment.total_amount > 0" class="btn btn-alipay btn-lg w-full" :href="payment.payurl" target="_blank" rel="noopener noreferrer">{{ t('billing.catfk.open') }}</a>
        <div class="flex flex-wrap justify-center gap-2">
          <button class="btn btn-secondary" :disabled="checking" @click="resume">{{ t('billing.catfk.retry') }}</button>
          <button v-if="!paused" class="btn btn-secondary" @click="pause">{{ t('billing.catfk.stop') }}</button>
        </div>
      </template>
      <button v-if="credited !== null || paused" class="btn btn-secondary" :disabled="checking" @click="backToShop">{{ t('common.back') }}</button>
      <p class="break-all text-sm">{{ t('billing.catfk.order') }} {{ trade }}</p>
    </section>

    <div v-else class="grid gap-[var(--ritel-gap)]">
      <div v-if="loading" class="cards" role="status" :aria-label="t('common.loading')"><i v-for="n in 4" :key="n" class="skeleton h-56" /></div>
      <EmptyState v-else-if="!products.length" class="card" :title="t(loadError ? 'billing.catfk.loadError' : 'billing.catfk.empty')" :action-text="t('common.retry')" :action-icon="false" @action="loadProducts" />
      <div v-else class="cards">
        <article v-for="(item, index) in products" :key="item.goods_key" class="card card-body product" :data-off="!item.available || undefined">
          <header>
            <BrandShape v-bind="shapeAt(index)" :size="48"><Icon name="dollar" size="md" /></BrandShape>
            <h2>{{ item.name }}</h2>
          </header>
          <p class="ritel-number-display product-price">¥{{ item.price.toFixed(2) }}</p>
          <label class="flex items-center justify-between gap-3">
            <span>{{ t('billing.catfk.quantity') }}<small>{{ item.stock != null ? t('billing.catfk.stock', { count: item.stock }) : t(`billing.catfk.stockStatus.${item.stock_status}`) }}</small></span>
            <input v-model.number="item.quantity" type="number" class="input product-count" :min="item.minimum" :max="item.stock" :disabled="creating || !item.available" @input="resetQuote(item)" />
          </label>
          <div v-if="item.coupon_enabled && item.available" class="flex gap-2">
            <input v-model.trim="item.coupon" class="input min-w-0 flex-1" type="text" autocomplete="off" maxlength="128" :placeholder="t('billing.catfk.coupon')" :aria-label="t('billing.catfk.coupon')" :disabled="creating" @input="resetQuote(item)" @keydown.enter.prevent="applyCoupon(item)" />
            <button v-if="item.quote" class="btn btn-secondary" :disabled="creating" @click="item.coupon = ''; resetQuote(item)">{{ t('billing.catfk.remove') }}</button>
            <button v-else class="btn btn-secondary" :disabled="creating || item.quoting || !item.coupon || !validQuantity(item)" @click="applyCoupon(item)">{{ item.quoting ? t('billing.catfk.checking') : t('billing.catfk.apply') }}</button>
          </div>
          <p v-if="item.quote" role="status" class="flex flex-wrap justify-between gap-2 tabular-nums">
            <span class="text-ink-muted">{{ t('billing.catfk.original') }} ¥{{ item.quote.original_amount.toFixed(2) }}</span>
            <strong>{{ t('billing.catfk.discount') }} −¥{{ item.quote.coupon_price.toFixed(2) }}</strong>
          </p>
          <p v-if="item.error" role="alert" class="input-error-text">{{ item.error }}</p>
          <button class="btn btn-alipay btn-lg mt-auto w-full" data-testid="catfk-pay" :disabled="creating || !canPay(item)" @click="create(item)">
            {{ t(!item.available ? 'billing.catfk.soldOut' : item.quote?.total_amount === 0 ? 'billing.catfk.confirm' : 'billing.catfk.pay') }}
            <span v-if="canPay(item)">¥{{ (item.quote?.total_amount ?? item.price * item.quantity).toFixed(2) }}</span>
          </button>
        </article>
      </div>
      <form class="card card-body recover" @submit.prevent="recover">
        <label for="catfk-trade">{{ t('billing.catfk.recover') }}</label>
        <div class="flex min-w-0 flex-1 flex-wrap gap-2">
          <input id="catfk-trade" v-model.trim="previousTrade" class="input min-w-0 flex-1 basis-52" :placeholder="t('billing.catfk.order')" maxlength="128" />
          <button class="btn btn-secondary" :disabled="creating || !validTrade(previousTrade)">{{ t('billing.catfk.retry') }}</button>
        </div>
      </form>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import QRCode from 'qrcode'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import { catfk, type CatfkPayment, type CatfkProduct, type CatfkQuote } from '@/api/catfk'
import { useAuthStore } from '@/stores/auth'

type Card = CatfkProduct & { available: boolean; quantity: number; coupon: string; quote?: CatfkQuote; quoting?: boolean; error?: string }
const shapes = [{ shape: 'cookie9', tone: 'primary' }, { shape: 'clover8', tone: 'blue' }, { shape: 'sunny', tone: 'orange' }, { shape: 'gem', tone: 'violet' }] as const
const shapeAt = (index: number) => shapes[index % shapes.length]
const { t } = useI18n()
const auth = useAuthStore()
const ownerId = auth.user?.id
const storageKey = `catfk:trade:${auth.user?.id}`
const products = ref<Card[]>([])
const loading = ref(false)
const loadError = ref(false)
const creating = ref(false)
const previousTrade = ref('')
const trade = ref('')
const payment = ref<CatfkPayment>()
const qrImage = ref('')
const qrFailed = ref(false)
const checkoutLoading = ref(false)
let checkoutGeneration = 0
const checking = ref(false)
const checkError = ref(false)
const paused = ref(false)
const paid = ref(false)
const credited = ref<number | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let deadline = 0
let disposed = false

const validTrade = (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value)
const validQuantity = (item: Card) => item.available && Number.isSafeInteger(item.quantity) && item.quantity >= item.minimum && (item.stock == null || item.quantity <= item.stock)
const canPay = (item: Card) => validQuantity(item) && !item.quoting && (!item.coupon || !!item.quote)

async function loadProducts() {
  loading.value = true
  loadError.value = false
  products.value = []
  try {
    products.value = (await catfk.products()).map(item => ({
      ...item, quantity: item.minimum, coupon: '',
      available: item.stock != null ? item.stock >= item.minimum : item.stock_status !== 'unavailable',
    }))
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function resetQuote(item: Card) {
  item.quote = undefined
  item.error = undefined
}

function purchaseError(error: unknown, fallback: string) {
  const reason = (error as { reason?: string } | null)?.reason
  if (reason === 'CATFK_INVALID_COUPON') return t('billing.catfk.invalidCoupon')
  if (reason === 'CATFK_PRICE_CHANGED') return t('billing.catfk.priceChanged')
  if (reason === 'CATFK_INVALID_PRODUCT') return t('billing.catfk.unavailable')
  return fallback
}

async function applyCoupon(item: Card) {
  if (creating.value || item.quoting || !item.coupon || !validQuantity(item)) return
  const { coupon, quantity } = item
  const current = () => coupon === item.coupon && quantity === item.quantity
  resetQuote(item)
  item.quoting = true
  try {
    const quote = await catfk.quote(item.goods_key, quantity, coupon)
    if (current()) item.quote = quote
  } catch (error) {
    if (current()) item.error = purchaseError(error, t('billing.catfk.quoteError'))
  } finally {
    item.quoting = false
  }
}

async function create(item: Card) {
  if (creating.value || !canPay(item)) return
  creating.value = true
  item.error = undefined
  try {
    payment.value = item.quote
      ? await catfk.create(item.goods_key, item.quantity, { coupon_code: item.coupon, expected_total: item.quote.total_amount })
      : await catfk.create(item.goods_key, item.quantity)
    trade.value = payment.value.trade_no
    try { sessionStorage.setItem(storageKey, trade.value) } catch { previousTrade.value = trade.value }
    if (disposed) return
    resume()
    if (payment.value.total_amount > 0) void loadCheckout()
  } catch (error) {
    item.quote = undefined
    item.error = purchaseError(error, t('billing.catfk.createError'))
  } finally {
    creating.value = false
  }
}

async function loadCheckout() {
  const current = trade.value
  if (!current || checkoutLoading.value || disposed || paid.value || credited.value !== null) return
  const generation = ++checkoutGeneration
  const active = () => generation === checkoutGeneration && current === trade.value && !disposed && !paid.value && credited.value === null
  checkoutLoading.value = true
  qrFailed.value = false
  try {
    let details = payment.value
    if (!details?.qrcode) {
      const fetched = await catfk.checkout(current)
      if (!active()) return
      if (fetched.trade_no !== current || (details && fetched.total_amount !== details.total_amount)) {
        qrFailed.value = true
        return
      }
      details = { ...fetched, payurl: details?.payurl || fetched.payurl }
      payment.value = details
    }
    if (details.total_amount === 0) return
    if (!details.qrcode) {
      qrFailed.value = true
      return
    }
    const image = await QRCode.toDataURL(details.qrcode, { width: 232 })
    if (active()) qrImage.value = image
  } catch {
    if (active()) qrFailed.value = true
  } finally {
    if (generation === checkoutGeneration) checkoutLoading.value = false
  }
}

function recover() {
  if (creating.value || !validTrade(previousTrade.value)) return
  trade.value = previousTrade.value
  resume()
}

function pause() {
  clearTimeout(timer)
  paused.value = true
}

function resume() {
  if (checking.value) return
  clearTimeout(timer)
  paused.value = false
  deadline = Date.now() + 10 * 60_000
  void check()
}

async function check() {
  checking.value = true
  checkError.value = false
  try {
    let order = await catfk.check(trade.value, paid.value)
    // Restore checkout details on the first pending result, not on every poll.
    if (order.status === 'pending' && !payment.value && !qrFailed.value && !paused.value) void loadCheckout()
    if (order.status === 'paid' && !paid.value) {
      paid.value = true
      if (paused.value || disposed) return
      order = await catfk.check(trade.value, true)
    }
    if (order.status === 'redeemed') {
      credited.value = order.amount
      forgetTrade()
      return
    }
  } catch {
    checkError.value = true
  } finally {
    checking.value = false
  }
  if (disposed || paused.value) return
  if (Date.now() >= deadline) pause()
  else timer = setTimeout(check, checkError.value ? 10000 : 3000)
}

function forgetTrade() {
  try {
    if (sessionStorage.getItem(storageKey) === trade.value) sessionStorage.removeItem(storageKey)
  } catch { return }
}

function backToShop() {
  pause()
  checkoutGeneration++
  checkoutLoading.value = false
  forgetTrade()
  previousTrade.value = credited.value === null ? trade.value : ''
  trade.value = ''
  payment.value = undefined
  paid.value = false
  credited.value = null
  qrImage.value = ''
  qrFailed.value = false
  void loadProducts()
}

onMounted(() => {
  try { previousTrade.value = sessionStorage.getItem(storageKey) || '' } catch { previousTrade.value = '' }
  if (validTrade(previousTrade.value)) recover()
  else void loadProducts()
})
onUnmounted(() => {
  disposed = true
  pause()
})
</script>

<style scoped>
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: var(--ritel-gap); }
.product { display: flex; flex-direction: column; gap: 16px; }
.product header { display: flex; align-items: center; gap: 14px; }
.product h2 { font-size: 1.125rem; font-weight: 700; overflow-wrap: anywhere; }
.product-price { font-size: 2.75rem; line-height: 1.15; }
.product small { display: block; color: var(--ritel-muted); font-size: .875rem; }
.product-count { width: 96px; text-align: center; }
.product[data-off] :is(header, .product-price) { opacity: .55; }
.recover { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; }
.recover label { font-weight: 600; }
@media (max-width: 639px) { .recover label { flex-basis: 100%; } }
.trade { display: grid; width: 100%; max-width: 580px; justify-items: center; gap: 18px; margin-inline: auto; padding: 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); text-align: center; }
.trade-amount { font-size: clamp(2.75rem, 9vw, 4rem); line-height: 1.15; }
.trade .btn-secondary { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.trade-notice { padding: 14px 20px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
</style>
