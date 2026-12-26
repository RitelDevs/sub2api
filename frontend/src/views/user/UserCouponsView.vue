<template>
  <AppLayout>
    <div class="open-page">
      <FilterBar>
        <div class="hidden flex-wrap gap-1.5 sm:flex" role="group" :aria-label="t('coupon.status')">
          <button v-for="s in statuses" :key="s" type="button" class="chip" :data-on="status === s" :aria-pressed="status === s" @click="filter(s)">
            {{ t('coupon.' + (s || 'all')) }}
          </button>
        </div>
        <select v-model="status" class="input flex-1 sm:hidden" :aria-label="t('coupon.status')" @change="goToPage(1)">
          <option v-for="s in statuses" :key="s" :value="s">{{ t('coupon.' + (s || 'all')) }}</option>
        </select>
        <template #tools><RefreshButton :spinning="loading" :disabled="loading" @click="load" /></template>
      </FilterBar>
      <EmptyState v-if="failed" class="card" :title="copy('couponFailure')" :action-text="t('common.retry')" :action-icon="false" @action="load" />
      <div v-else-if="loading" class="coupons" role="status" :aria-label="t('common.loading')"><i v-for="n in 3" :key="n" class="skeleton h-52" /></div>
      <EmptyState v-else-if="!items.length" class="card" shape="clover" :title="t('coupon.noCoupons')" />
      <template v-else>
        <div v-if="current.length" class="coupons">
          <article v-for="c in current" :key="c.id" class="coupon card" :data-kind="c.status === 'available' ? c.snapshot.kind : undefined" data-testid="coupon-card">
            <header class="flex flex-wrap items-center justify-between gap-2">
              <strong class="ritel-number-display">{{ worth(c.snapshot) }}</strong>
              <RouterLink v-if="c.status === 'available'" :to="{ path: '/purchase', query: { coupon: c.id } }" class="btn btn-tonal">{{ t('coupon.use') }}</RouterLink>
              <StatusBadge v-else :status="c.status" :label="copy('reserved')" tone="warning" />
            </header>
            <div class="grid gap-1 px-6 pt-4">
              <AppHeading as="h2" variant="subsection">{{ c.snapshot.name }}</AppHeading>
              <p>{{ c.status === 'reserved' ? rule(c.snapshot) : copy('minimum', { currency: c.snapshot.currency, min: c.snapshot.min_amount }) }}<template v-if="showCap(c.snapshot)"> · {{ cap(c.snapshot) }}</template></p>
              <p class="text-sm text-ink-muted">{{ t(c.snapshot.stackable ? 'coupon.stackYes' : 'coupon.stackNo') }}</p>
              <RouterLink v-if="c.status === 'reserved' && c.order_id" class="btn btn-tonal btn-sm mt-1 justify-self-start" :to="{ path: '/payment/result', query: { order_id: String(c.order_id) } }">
                {{ copy('billing.order') }} #{{ c.order_id }}<template v-if="c.order_status"> · {{ orderStatus(c) }}</template>
              </RouterLink>
            </div>
            <details class="mt-auto px-6 pb-3 pt-2 text-sm">
              <summary class="text-ink-muted" :aria-label="`${copy('couponDetails')} · ${c.snapshot.name} · ${t('coupon.expires')} ${formatTimestamp(c.expires_at)}`">
                {{ t('coupon.expires') }} {{ formatTimestamp(c.expires_at) }}
              </summary>
              <p v-if="c.status === 'available'">{{ rule(c.snapshot) }}</p>
              <p v-if="c.snapshot.max_discount > 0 && c.snapshot.kind === 'fixed' && !showCap(c.snapshot)">{{ cap(c.snapshot) }}</p>
              <p class="text-ink-muted">{{ source(c) }}</p>
            </details>
          </article>
        </div>
        <div v-if="past.length" class="segmented">
          <details v-for="c in past" :key="c.id" class="past-coupon" data-testid="coupon-card">
            <summary class="segmented-row">
              <strong class="flex-1">{{ c.snapshot.name }}</strong>
              <span class="tabular-nums">{{ worth(c.snapshot) }}</span>
              <StatusBadge :status="c.status" :label="t('coupon.' + c.status)" />
            </summary>
            <div class="grid gap-1 px-5 pb-5 text-sm">
              <p>{{ rule(c.snapshot) }}<template v-if="c.snapshot.max_discount > 0 && c.snapshot.kind !== 'bonus'"> · {{ cap(c.snapshot) }}</template></p>
              <p>{{ t(c.snapshot.stackable ? 'coupon.stackYes' : 'coupon.stackNo') }}</p>
              <p v-if="c.order_id">{{ t('coupon.order') }} #{{ c.order_id }}<template v-if="c.order_status"> · {{ orderStatus(c) }}</template></p>
              <p v-if="c.used_at">{{ t('coupon.usedAt') }} {{ formatTimestamp(c.used_at) }}</p>
              <p class="text-ink-muted">{{ t('coupon.expires') }} {{ formatTimestamp(c.expires_at) }}</p>
              <p class="text-ink-muted">{{ source(c) }}</p>
            </div>
          </details>
        </div>
      </template>
      <Pagination v-if="total > pageSize" :page="page" :page-size="pageSize" :total="total" @update:page="goToPage" />
      <details class="px-5">
        <summary class="flex-wrap gap-x-4"><strong>{{ t('coupon.rulesTitle') }}</strong><span class="text-sm text-ink-muted">{{ copy('couponScope') }}</span></summary>
        <p class="max-w-[60em] text-ink-muted">{{ t('coupon.rules') }}</p>
      </details>
      <details class="history" @toggle="showHistory = true">
        <summary class="pl-5 font-semibold">{{ t('coupon.usage') }}</summary>
        <div v-if="showHistory" class="history-table"><CouponUsageHistory /></div>
        <p class="px-5 py-3 text-ink-muted">{{ t('coupon.noUsage') }}</p>
      </details>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { couponAPI, type UserCoupon, type CouponTemplate } from '@/api/coupons'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import Pagination from '@/components/common/Pagination.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import CouponUsageHistory from '@/components/payment/CouponUsageHistory.vue'
import { currencySymbol } from '@/components/payment/currency'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { usePurchaseCopy } from './purchases/messages'

const { t } = useI18n()
const copy = usePurchaseCopy()
const items = ref<UserCoupon[]>([])
const statuses = ['', 'available', 'reserved', 'used', 'expired', 'revoked']
const status = ref('')
const page = ref(1)
const pageSize = 20
const total = ref(0)
const loading = ref(true)
const failed = ref(false)
const showHistory = ref(false)
let version = 0

const current = computed(() => [...items.value.filter(c => c.status === 'available'), ...items.value.filter(c => c.status === 'reserved')])
const past = computed(() => items.value.filter(c => c.status !== 'available' && c.status !== 'reserved'))
const source = (c: UserCoupon) => `${t('coupon.sources.' + c.source, c.source)} · #${c.id}`
const orderStatus = (c: UserCoupon) => t('payment.status.' + c.order_status.toLowerCase(), c.order_status)
const showCap = (c: CouponTemplate) => c.max_discount > 0 && (c.kind === 'percent' || (c.kind === 'fixed' && c.max_discount < c.value))
const cap = (c: CouponTemplate) => t('coupon.maxDiscountHint', { currency: c.currency, amount: c.max_discount })

function rule(c: CouponTemplate) {
  const key = { fixed: 'ruleFixed', percent: 'rulePercent', bonus: 'ruleBonus' }[c.kind]
  return t('coupon.' + key, { currency: c.currency, min: c.min_amount, value: c.value })
}
function worth(c: CouponTemplate) {
  if (c.kind === 'fixed') return `−${currencySymbol(c.currency)}${showCap(c) ? c.max_discount : c.value}`
  return `${c.kind === 'bonus' ? '+' : '−'}${c.value}%`
}
function filter(value: string) {
  if (status.value === value) return
  status.value = value
  goToPage(1)
}
function goToPage(value: number) {
  page.value = value
  void load()
}
async function load() {
  const request = ++version
  loading.value = true
  failed.value = false
  try {
    const { data } = await couponAPI.mine({ page: page.value, page_size: pageSize, status: status.value })
    if (request !== version) return
    items.value = data.items
    total.value = data.total
  } catch {
    if (request === version) failed.value = true
  } finally {
    if (request === version) loading.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => { version++ })
</script>

<style scoped>
.coupons { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); align-items: start; gap: var(--ritel-gap); }
.coupon, .past-coupon { min-width: 0; overflow-wrap: anywhere; }
.coupon { --tone: var(--ritel-surface-2); --on: var(--ritel-muted); display: flex; flex-direction: column; }
.coupon[data-kind='fixed'] { --tone: var(--ritel-primary-container); --on: var(--ritel-on-primary-container); }
.coupon[data-kind='percent'] { --tone: var(--ritel-orange-container); --on: var(--ritel-on-orange-container); }
.coupon[data-kind='bonus'] { --tone: var(--ritel-leaf-container); --on: var(--ritel-on-leaf-container); }
.coupon header { padding: 16px 24px; border-radius: 36px 36px 14px 14px; background: var(--tone); color: var(--on); }
.coupon .btn { white-space: normal; }
.coupon header strong { font-size: 2.5rem; line-height: 1.15; }
.history-table :deep(#coupon-usage) { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); }
.history-table:not(:empty) + p { display: none; }
</style>
