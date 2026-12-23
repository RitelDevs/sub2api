<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :label="t('lottery.refresh')" :spinning="loading" :disabled="busy || loading" @click="load" />
    </template>
    <div class="lottery">
      <p v-if="error && !pool" role="alert" class="lottery-error">{{ error }}<button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="load">{{ t('common.retry') }}</button></p>
      <LoadingSpinner v-if="loading && !pools.length" class="mx-auto my-24" />
      <EmptyState v-else-if="!pools.length && !error" icon="gift" shape="burst" tone="violet" :title="t(lottery.enabled ? 'lottery.empty' : 'lottery.siteUnavailable')" />

      <template v-if="pool">
        <div v-if="pools.length > 1" class="pool-tabs" role="tablist" :aria-label="t('lottery.choosePool')">
          <button
            v-for="p in pools" :id="`pool-tab-${p.id}`" :key="p.id" type="button" class="chip" :data-on="selectedID === p.id"
            role="tab" :aria-selected="selectedID === p.id" aria-controls="lottery-pool-panel"
            :tabindex="selectedID === p.id ? 0 : -1" :disabled="busy"
            @click="selectedID = p.id" @keydown="navigatePools($event, p.id)"
          ><span class="max-w-56 truncate" :title="p.name">{{ p.name }}</span><span class="tabular-nums opacity-75">{{ p.available }}</span></button>
        </div>

        <div id="lottery-pool-panel" class="lottery-panel" :role="pools.length > 1 ? 'tabpanel' : 'region'" :aria-labelledby="pools.length > 1 ? `pool-tab-${pool.id}` : 'current-pool-title'">
          <section class="draw" aria-labelledby="current-pool-title">
            <div class="draw-top">
              <div class="min-w-0">
                <h2 id="current-pool-title" :class="{ 'sr-only': pools.length > 1 }">{{ pool.name }}</h2>
                <p class="draw-count"><strong data-testid="available-count" class="ritel-number-display">{{ pool.available }}</strong><span>{{ t('lottery.available') }}</span></p>
              </div>
              <div class="draw-actions">
                <fieldset class="quantity" :disabled="busy || !!pendingKeys.length">
                  <legend class="sr-only">{{ t('lottery.drawQuantity') }}</legend>
                  <label v-for="count in DRAW_COUNTS" :key="count" :title="t('lottery.drawMany', { count })">
                    <input v-model="drawCount" type="radio" name="draw-count" :value="count" :disabled="pool.available < count" class="peer sr-only" />
                    <span>{{ count }}</span>
                  </label>
                </fieldset>
                <button type="button" data-testid="lottery-draw" class="btn btn-primary btn-lg" :disabled="busy || !canDraw" :aria-busy="busy" @click="draw">{{ drawLabel }}</button>
              </div>
            </div>

            <LotteryReel :key="pool.id" ref="reel" :prizes="pool.prizes" :count="drawCount" />

            <div v-if="error || batchNotice || pool.debt || pendingKeys.length || !pool.grant_enabled" class="draw-notices">
              <p v-if="error" role="alert" class="lottery-error">{{ error }}</p>
              <p v-if="batchNotice" role="status">{{ batchNotice }}</p>
              <p v-if="pendingKeys.length && !busy">{{ t('lottery.retryNotice') }}</p>
              <p v-if="pool.debt">{{ t('lottery.debt', { count: pool.debt }) }}</p>
              <p v-if="!pool.grant_enabled">{{ t('lottery.grantStopped') }}</p>
            </div>

            <div v-if="!isInvitationPool(pool) || pool.mode === 'invite_recharge'" class="draw-progress">
              <div class="min-w-0 flex-1">
                <template v-if="pool.mode === 'cumulative'">
                  <p><span>{{ t(lotteryRuleKey(pool), lotteryRuleParams(pool)) }}</span><strong class="tabular-nums">{{ money(pool.progress) }} / {{ money(pool.threshold) }} USD</strong></p>
                  <WavyProgress :value="pool.threshold > 0 ? pool.progress / pool.threshold * 100 : 0" :label="t('lottery.progress')" />
                </template>
                <p v-else>{{ t(lotteryRuleKey(pool), lotteryRuleParams(pool)) }}</p>
              </div>
              <router-link to="/purchase" class="btn draw-second">{{ t('lottery.rechargeLink') }}</router-link>
            </div>
          </section>

          <LotteryInvitePanel v-if="isInvitationPool(pool)" :pool="pool" class="lottery-wide" />

          <section class="card card-body prizes" aria-labelledby="prizes-title">
            <header><AppHeading id="prizes-title" as="h2" variant="section">{{ t('lottery.prizes') }}</AppHeading><span class="text-ink-muted">{{ t('lottery.probability') }}</span></header>
            <ul v-if="pool.prizes.length" class="segmented">
              <li v-for="prize in pool.prizes" :key="prize.id" class="prize" :data-unavailable="!prize.available || undefined">
                <PrizeIcon :kind="prize.kind" :tone="prizeTone(prize, pool.prizes)" />
                <div class="prize-name">
                  <strong>{{ prize.name }}</strong>
                  <small><span v-for="note in prizeNote(prize)" :key="note">{{ note }}</span></small>
                </div>
                <QuotaBar class="prize-bar" :value="prize.probability * 100" :label="`${prize.name} ${t('lottery.probability')}`" />
                <strong class="prize-odds">{{ percent(prize.probability) }}</strong>
              </li>
            </ul>
            <p v-if="!available.length" class="py-6 text-center text-ink-muted">{{ t('lottery.noPrizes') }}</p>
            <details :key="pool.id">
              <summary>{{ t('lottery.rules') }}</summary>
              <p>{{ t(lotteryRuleKey(pool), lotteryRuleParams(pool)) }}</p>
              <p v-if="isInvitationPool(pool)">{{ t('lottery.inviteOnce') }}</p>
              <p v-if="!isInvitationPool(pool) || pool.mode === 'invite_recharge'">{{ t('lottery.creditRule') }}</p>
              <p>{{ t('lottery.refundRule') }}</p>
              <p>{{ t('lottery.oddsNote') }}</p>
              <p>{{ t('lottery.reelNote') }}</p>
            </details>
          </section>
        </div>
      </template>

      <section v-if="pools.length || total || lottery.enabled === false" class="card card-body records" aria-labelledby="history-title">
        <header><AppHeading id="history-title" as="h2" variant="section">{{ t('lottery.records') }}</AppHeading><span v-if="total" class="tabular-nums text-ink-muted">{{ t('lottery.recordCount', { count: total }) }}</span></header>
        <ul v-if="records.length" class="segmented">
          <li v-for="record in records" :key="record.id" class="is-interactive">
            <button type="button" class="segmented-row history-record" @click="results = [record]">
              <PrizeIcon :kind="record.prize.kind" :tone="prizeTone(record.prize, pool?.prizes || [])" :size="40" />
              <span class="min-w-0 flex-1">
                <strong class="block [overflow-wrap:anywhere]">{{ record.prize.name }}</strong>
                <span class="block text-sm text-ink-muted">{{ record.prize.pool_name }}</span>
              </span>
              <time class="flex-none text-sm text-ink-muted" :datetime="record.created_at">{{ date(record.created_at) }}</time>
            </button>
          </li>
        </ul>
        <p v-else class="py-10 text-center text-ink-muted">{{ t('lottery.noRecords') }}</p>
        <div v-if="total > 10" class="flex items-center justify-between gap-3">
          <button type="button" class="btn btn-secondary btn-icon" :disabled="page <= 1" :aria-label="t('lottery.previous')" :title="t('lottery.previous')" @click="changePage(-1)"><Icon name="chevronLeft" /></button>
          <span class="text-ink-muted">{{ t('lottery.page', { page, total }) }}</span>
          <button type="button" class="btn btn-secondary btn-icon" :disabled="page * 10 >= total" :aria-label="t('lottery.next')" :title="t('lottery.next')" @click="changePage(1)"><Icon name="chevronRight" /></button>
        </div>
      </section>

      <BaseDialog :show="results.length > 0" :title="t('lottery.result')" width="normal" @close="results = []">
        <div v-if="results.length > 1" class="result-summary">
          <p class="font-semibold">{{ t('lottery.confirmedResults', { count: results.length }) }}</p>
          <strong v-if="hasBalanceResult" data-testid="result-balance-total" class="ritel-number-display" :aria-label="t('lottery.balanceTotal')">+{{ money(resultBalance) }}<span>USD</span></strong>
        </div>
        <div class="results" :class="{ 'is-single': results.length === 1, segmented: results.length > 1 }">
          <article v-for="result in results" :key="result.id" class="result-item">
            <PrizeIcon :kind="result.prize.kind" :tone="prizeTone(result.prize, pool?.prizes || [])" :size="results.length === 1 ? 112 : 48" />
            <div class="min-w-0 flex-1">
              <p v-if="result.prize.kind !== 'text'" class="result-value ritel-number-display">
                {{ result.prize.kind === 'balance' ? '+' + money(result.prize.amount) : t('lottery.days', { days: result.prize.validity_days }) }}
                <span v-if="result.prize.kind === 'balance'">USD</span>
              </p>
              <p class="font-semibold [overflow-wrap:anywhere]">{{ result.prize.name }}</p>
              <p v-if="result.prize.kind === 'subscription'" class="text-ink-muted [overflow-wrap:anywhere]">{{ result.prize.plan_name }}</p>
              <p v-if="result.prize.kind === 'text'" class="result-text">{{ result.prize.text }}</p>
            </div>
          </article>
        </div>
        <template #footer><button type="button" class="btn btn-primary" @click="results = []">{{ t('lottery.close') }}</button></template>
      </BaseDialog>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import LotteryReel from '@/components/lottery/LotteryReel.vue'
import LotteryInvitePanel from '@/components/lottery/LotteryInvitePanel.vue'
import PrizeIcon from '@/components/lottery/PrizeIcon.vue'
import { availablePrizes, prizeTone, type ReelPrize } from '@/components/lottery/reel'
import { DRAW_COUNTS, isDefinitiveDrawError, readDrawKeys, serializeDrawKeys, type DrawCount } from '@/components/lottery/batch'
import { lotteryAPI, isInvitationPool, lotteryRuleKey, lotteryRuleParams, type LotteryPool, type LotteryDraw } from '@/api/lottery'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { useLotteryStore } from '@/stores/lottery'

const { t, te, locale } = useI18n()
const auth = useAuthStore()
const subscriptions = useSubscriptionStore()
const lottery = useLotteryStore()
const route = useRoute()
const router = useRouter()
const pools = ref<LotteryPool[]>([])
const selectedID = ref<number | null>(null)
const pool = computed(() => pools.value.find((p) => p.id === selectedID.value))
const available = computed(() => availablePrizes(pool.value?.prizes || []))
const reel = ref<InstanceType<typeof LotteryReel>>()
const drawCount = ref<DrawCount>(1)
const batchNotice = ref('')
let disposed = false
const loading = ref(false),
  busy = ref(false),
  error = ref('')
const records = ref<LotteryDraw[]>([]),
  results = ref<LotteryDraw[]>([])
const page = ref(1),
  total = ref(0),
  pendingKeys = ref<string[]>([])
const storageKey = () => `sub2api.lottery.${auth.user?.id}.${selectedID.value}`
const money = (n: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 8 }).format(n)
const prizeValue = (prize: ReelPrize) => prize.kind === 'balance' ? money(prize.amount)
  : prize.kind === 'subscription' ? t('lottery.days', { days: prize.validity_days }) : t('lottery.textPrize')
const hasBalanceResult = computed(() => results.value.some(result => result.prize.kind === 'balance'))
const resultBalance = computed(() => results.value.reduce((sum, result) => sum + (result.prize.kind === 'balance' ? result.prize.amount : 0), 0))
const percent = (n: number) =>
  new Intl.NumberFormat(locale.value, {
    style: 'percent',
    maximumFractionDigits: 4,
  }).format(n)
const prizeNote = (prize: LotteryPool['prizes'][number]) => [
  prize.kind === 'balance' ? `${prizeValue(prize)} USD` : prize.kind === 'subscription' ? [prize.plan_name, prizeValue(prize)].filter(Boolean).join(' ') : prizeValue(prize),
  !prize.available ? t(prize.stock === 0 ? 'lottery.soldOut' : 'lottery.unavailable') : prize.stock === -1 ? '' : t('lottery.stockCount', { count: prize.stock }),
].filter(Boolean)
const date = (s: string) => formatTimestamp(s)
const canDraw = computed(
  () =>
    !!pendingKeys.value.length ||
    (!!pool.value?.draw_enabled &&
      pool.value.available >= drawCount.value &&
      available.value.length > 0),
)
const drawLabel = computed(() =>
  busy.value
    ? t('lottery.drawing')
    : pendingKeys.value.length
      ? t('lottery.retryDraw')
      : !pool.value?.draw_enabled
        ? t('lottery.paused')
        : pool.value.available <= 0
          ? t('lottery.noTickets')
          : !available.value.length
            ? t('lottery.noPrizes')
            : pool.value.available < drawCount.value
              ? t('lottery.insufficientTickets', { count: drawCount.value })
              : drawCount.value === 1 ? t('lottery.draw') : t('lottery.drawMany', { count: drawCount.value }),
)
function showError(e: unknown) {
  const err = e as { reason?: string; message?: string }
  const key = `lottery.errors.${err.reason}`
  error.value = te(key) ? t(key) : err.message || t('lottery.error')
}
async function loadRecords() {
  const data = await lotteryAPI.records(page.value)
  records.value = data.items
  total.value = data.total
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    pools.value = await lotteryAPI.pools()
    lottery.acceptPools(pools.value)
    const requested = Number(route.query.pool)
    if (pools.value.some(p => p.id === requested)) selectedID.value = requested
    else if (!pools.value.some((p) => p.id === selectedID.value))
      selectedID.value = pools.value.find(p => p.available > 0)?.id ?? pools.value[0]?.id ?? null
    await loadRecords()
  } catch (e) {
    showError(e)
  } finally {
    loading.value = false
  }
}
async function changePage(delta: number) {
  page.value += delta
  try {
    await loadRecords()
  } catch (e) {
    showError(e)
  }
}
watch(selectedID, () => {
  try { pendingKeys.value = readDrawKeys(localStorage.getItem(storageKey())) } catch { pendingKeys.value = [] }
  drawCount.value = (pendingKeys.value.length || 1) as DrawCount
  batchNotice.value = ''
  if (selectedID.value && String(route.query.pool) !== String(selectedID.value))
    void router.replace({ query: { ...route.query, pool: String(selectedID.value) } })
  void nextTick(() => {
    document.getElementById(`pool-tab-${selectedID.value}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  })
})
watch([() => route.query.pool, busy], () => {
  if (!busy.value && pools.value.some(p => p.id === Number(route.query.pool))) selectedID.value = Number(route.query.pool)
})
watch([() => lottery.enabled, busy], ([enabled, drawing]) => {
  if (drawing) return
  if (!enabled) {
    pools.value = []
    selectedID.value = null
  } else if (!pools.value.length && !loading.value) {
    void load()
  }
})
function navigatePools(event: KeyboardEvent, id: number) {
  if (busy.value || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const index = pools.value.findIndex(p => p.id === id)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? pools.value.length - 1
    : (index + (event.key === 'ArrowRight' ? 1 : -1) + pools.value.length) % pools.value.length
  selectedID.value = pools.value[next].id
  document.getElementById(`pool-tab-${selectedID.value}`)?.focus()
}
async function draw() {
  if (!selectedID.value || busy.value || !canDraw.value) return
  busy.value = true
  error.value = ''
  batchNotice.value = ''
  const poolID = selectedID.value
  const keyName = storageKey()
  const keys = pendingKeys.value.length ? [...pendingKeys.value] : Array.from({ length: drawCount.value }, () => crypto.randomUUID())
  const completed: LotteryDraw[] = []
  let failure: unknown
  let needsRetry = false
  try {
    // Keep the entire batch until its results are displayed. Replaying completed
    // keys returns the original awards, including after a reload mid-animation.
    localStorage.setItem(keyName, serializeDrawKeys(keys))
    pendingKeys.value = keys
    for (const key of keys) {
      if (disposed) return
      try { completed.push(await lotteryAPI.draw(poolID, key)) }
      catch (e) { failure = e; needsRetry = !isDefinitiveDrawError(e); break }
    }
    if (disposed) return
    if (completed.length) {
      await reel.value?.spinTo(completed.map(record => record.prize))
      if (disposed) return
      results.value = completed
    }
    if (!needsRetry) {
      localStorage.removeItem(keyName)
      pendingKeys.value = []
    }
    if (failure && completed.length) batchNotice.value = t('lottery.batchPartial', { count: completed.length, total: keys.length })
    if (completed.length || isDefinitiveDrawError(failure)) {
      await load()
      void lottery.refresh(true)
    }
    try {
      if (completed.length) {
        const wonSubscription = completed.some(record => record.prize.kind === 'subscription')
        await Promise.all([
          auth.refreshUser(),
          wonSubscription ? subscriptions.fetchActiveSubscriptions(true, { afterWrite: true }) : undefined,
        ])
      }
    } catch {
      error.value = t('lottery.refreshWarning')
    }
    if (failure) showError(failure)
  } catch (e) {
    showError(e)
  } finally {
    busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => { disposed = true })
</script>

<style scoped>
.lottery { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); }
.pool-tabs { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.pool-tabs .chip { flex: none; }
.lottery-panel { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); min-width: 0; }
.draw { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; padding: 30px 32px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.draw-top { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 18px 32px; }
.draw h2 { font-size: 1.375rem; overflow-wrap: anywhere; }
.draw-count { display: flex; align-items: baseline; gap: 14px; }
.draw-count strong { font-size: clamp(3.25rem, 6vw, 5rem); line-height: 1.1; }
.draw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.quantity { display: flex; gap: 4px; }
.quantity span { display: grid; width: 60px; height: 60px; cursor: pointer; place-items: center; border-radius: 14px; background: var(--ritel-primary-mid); font-size: 1.125rem; font-weight: 700; transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.quantity label:first-of-type span { border-radius: 30px 14px 14px 30px; }
.quantity label:last-of-type span { border-radius: 14px 30px 30px 14px; }
.quantity label input:checked + span { border-radius: 30px; background: var(--ritel-primary); color: var(--ritel-on-primary); }
.quantity input:disabled + span { cursor: not-allowed; opacity: .45; }
.draw-notices { display: grid; gap: 6px; font-weight: 600; }
.draw-progress { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 28px; }
.draw-progress p { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 16px; margin-bottom: 6px; }
.draw-second { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.lottery-error { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 14px 20px; border-radius: 24px; background: rgb(var(--ritel-red-100)); color: rgb(var(--ritel-red-800)); font-weight: 500; }
.prizes, .records { display: grid; align-content: start; gap: 18px; }
.prizes header, .records header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
.prize { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1.4fr) 5rem; align-items: center; gap: 18px; padding: 10px 22px 10px 16px; }
.prize[data-unavailable] { color: var(--ritel-muted); }
.prize[data-unavailable] :is(.prize-icon, .prize-bar) { opacity: .4; }
.prize-name { min-width: 0; overflow-wrap: anywhere; }
.prize-name strong { display: block; font-weight: 600; }
.prize-name small { display: flex; flex-wrap: wrap; gap: 0 12px; color: var(--ritel-muted); font-size: .9375rem; }
.prize-odds { text-align: right; font-variant-numeric: tabular-nums; }
.prizes summary { width: fit-content; min-height: 44px; padding-block: 10px; cursor: pointer; font-weight: 600; }
.prizes details p { padding-block: 3px; color: var(--ritel-muted); font-size: .9375rem; }
.result-summary { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; margin-bottom: 16px; }
.result-summary strong { font-size: 2rem; }
.result-summary span, .result-value span { margin-left: .3em; font-family: var(--ritel-ui); font-size: 1rem; font-weight: 600; letter-spacing: 0; }
.result-item { display: flex; min-width: 0; align-items: center; gap: 16px; padding: 14px 18px; }
.result-value { font-size: 1.5rem; }
.result-text { margin-top: 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.is-single .result-item { flex-direction: column; gap: 20px; padding: 12px 0; text-align: center; }
.is-single .result-value { font-size: 3.5rem; line-height: 1.15; }
.is-single .result-text { padding: 16px 22px; border-radius: 22px; background: var(--ritel-surface-2); }
@media (max-width: 767px) {
  .draw { gap: 20px; padding: 24px 20px; border-radius: 32px; }
  .draw-actions { width: 100%; }
  .draw-actions .btn { flex: 1; padding-inline: 16px; }
  .quantity span { width: 50px; }
  .prize { grid-template-columns: auto minmax(0, 1fr) auto; gap: 14px; }
  .prize-bar { display: none; }
  .history-record { padding-inline: 14px; gap: 12px; }
  .history-record time { max-width: 6em; text-align: right; }
}
</style>
