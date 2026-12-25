<template>
  <AppLayout>
    <div class="open-page">
      <div class="flex flex-wrap gap-1.5" role="group" :aria-label="t('coupon.status')">
        <button v-for="s in ['', ...statuses]" :key="s" type="button" class="chip" :aria-pressed="status === s" @click="status = s; page = 1; load()">{{ t('coupon.' + (s || 'all')) }}</button>
      </div>

      <EmptyState v-if="error" class="card" :title="error" :action-text="t('common.retry')" :action-icon="false" @action="load" />
      <div v-else-if="loading" class="coupons" role="status" :aria-label="t('common.loading')"><i v-for="n in 3" :key="n" class="skeleton h-52" /></div>
      <EmptyState v-else-if="!items.length" class="card" shape="clover" :title="t('coupon.noCoupons')" />
      <div v-else class="coupons">
        <article v-for="c in items" :key="c.id" class="coupon" :data-kind="c.status === 'available' ? c.snapshot.kind : undefined" data-testid="coupon-card">
          <div class="coupon-value"><strong class="ritel-number-display">{{ worth(c.snapshot) }}</strong><span v-if="c.status !== 'available'" class="badge badge-gray">{{ t('coupon.' + c.status) }}</span></div>
          <div class="coupon-body">
            <h2>{{ c.snapshot.name }}</h2>
            <p>{{ rule(c.snapshot) }}</p>
            <p v-if="c.snapshot.max_discount > 0 && c.snapshot.kind !== 'bonus'">{{ t('coupon.maxDiscountHint', { currency: c.snapshot.currency, amount: c.snapshot.max_discount }) }}</p>
            <p class="text-sm text-ink-muted">{{ t(c.snapshot.stackable ? 'coupon.stackYes' : 'coupon.stackNo') }}</p>
            <p class="text-sm text-ink-muted">{{ t('coupon.expires') }} {{ formatTimestamp(c.expires_at) }}</p>
            <p class="text-sm text-ink-muted">{{ t('coupon.sources.' + c.source, c.source) }} · #{{ c.id }}</p>
            <p v-if="c.order_id" class="text-sm">{{ t('coupon.order') }} #{{ c.order_id }}<template v-if="c.order_status"> · {{ t('payment.status.' + c.order_status.toLowerCase(), c.order_status) }}</template></p>
            <p v-if="c.used_at" class="text-sm text-ink-muted">{{ t('coupon.usedAt') }} {{ formatTimestamp(c.used_at) }}</p>
            <RouterLink v-if="c.status === 'available'" :to="{ path: '/purchase', query: { coupon: c.id } }" class="btn btn-tonal">{{ t('coupon.use') }}</RouterLink>
          </div>
        </article>
      </div>
      <Pagination v-if="total > 20" :page="page" :page-size="20" :total="total" @update:page="page = $event; load()" />
      <details class="px-5">
        <summary class="py-2.5 font-semibold">{{ t('coupon.rulesTitle') }}</summary>
        <p class="max-w-[60em] text-ink-muted">{{ t('coupon.rules') }}</p>
      </details>
      <CouponUsageHistory />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import CouponUsageHistory from '@/components/payment/CouponUsageHistory.vue'
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { currencySymbol } from '@/components/payment/currency'
import { formatTimestamp } from '@/utils/consoleDisplay'
import Pagination from '@/components/common/Pagination.vue'
import { couponAPI, type UserCoupon, type CouponTemplate } from '@/api/coupons'
const { t } = useI18n()
const items = ref<UserCoupon[]>([]), status = ref(''), page = ref(1), total = ref(0), loading = ref(false), error = ref('')
const statuses = ['available', 'reserved', 'used', 'expired', 'revoked']
let version = 0
function rule(c: CouponTemplate) { return t('coupon.' + ({ fixed: 'ruleFixed', percent: 'rulePercent', bonus: 'ruleBonus' }[c.kind]), { currency: c.currency, min: c.min_amount, value: c.value }) }
function worth(c: CouponTemplate) { return c.kind === 'fixed' ? `−${currencySymbol(c.currency)}${c.value}` : `${c.kind === 'bonus' ? '+' : '−'}${c.value}%` }
async function load() {
  const v = ++version; loading.value = true; error.value = ''
  try { const { data } = await couponAPI.mine({ page: page.value, page_size: 20, status: status.value }); if (v === version) { items.value = data.items; total.value = data.total } }
  catch (e) { if (v === version) error.value = (e as Error)?.message || t('common.error') }
  finally { if (v === version) loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { version++ })
</script>

<style scoped>
.coupons { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: var(--ritel-gap); }
.coupon { min-width: 0; overflow-wrap: anywhere; --tone: var(--ritel-surface-2); --on: var(--ritel-muted); display: flex; flex-direction: column; gap: 4px; }
.coupon[data-kind='fixed'] { --tone: var(--ritel-primary-container); --on: var(--ritel-on-primary-container); }
.coupon[data-kind='percent'] { --tone: var(--ritel-orange-container); --on: var(--ritel-on-orange-container); }
.coupon[data-kind='bonus'] { --tone: var(--ritel-leaf-container); --on: var(--ritel-on-leaf-container); }
.coupon-value { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 26px; border-radius: 36px 36px 14px 14px; background: var(--tone); color: var(--on); }
.coupon-value strong { font-size: 3.25rem; line-height: 1.15; }
.coupon-body { display: flex; flex: 1; flex-direction: column; gap: 4px; padding: 20px 26px 24px; border-radius: 14px 14px 36px 36px; background: var(--ritel-surface); }
.coupon-body h2 { font-size: 1.125rem; font-weight: 700; }
.coupon-body .btn { margin-top: auto; align-self: flex-start; transform: translateY(6px); }
</style>
