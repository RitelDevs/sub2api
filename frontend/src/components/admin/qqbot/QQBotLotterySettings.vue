<template>
  <div class="space-y-6">
    <p class="text-sm text-ink-muted">{{ t('qqbot.lotteryHelp') }}</p>
    <p v-if="error" role="alert" class="rounded-[20px] card-tone-orange p-4">{{ error }}</p>
    <p v-if="notice" role="status" class="rounded-[20px] bg-[var(--ritel-leaf-container)] text-[var(--ritel-on-leaf-container)] p-4">{{ notice }}</p>
    <p v-if="dirty" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('qqbot.workspace.unsaved') }}</p>
    <form v-if="form" class="card space-y-5 p-6" @submit.prevent="save">
      <div class="flex flex-wrap items-center justify-between gap-3"><AppHeading as="h2" variant="section">{{ t('qqbot.lotteryRules') }}</AppHeading><label class="flex min-h-11 items-center gap-2"><input v-model="form.enabled" type="checkbox" />{{ t('common.enabled') }}</label></div>
      <label class="block space-y-1">{{ t('qqbot.activityName') }}<input v-model.trim="form.title" class="input" maxlength="60" required /></label>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1">{{ t('qqbot.rechargeStep') }}<input v-model.number="form.recharge_step" data-testid="recharge-step" class="input" type="number" min="0.01" max="1000000000" step="0.01" required /></label>
        <label class="space-y-1">{{ t('qqbot.chancesPerStep') }}<input v-model.number="form.chances_per_step" data-testid="chances-per-step" class="input" type="number" min="1" max="1000" step="1" required /></label>
      </div>
      <details class="rounded-[20px] bg-surface-2 p-4 text-sm">
        <summary class="min-h-11 py-2.5 font-medium">{{ t('qqbot.rewardEditor.rechargeRules') }}</summary>
        <div class="mt-3 space-y-2 text-ink-muted"><p>{{ t('qqbot.historicalRechargeHelp') }}</p><p>{{ t('qqbot.lotteryRuleChangeHelp') }}</p></div>
      </details>
      <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-semibold">{{ t('qqbot.prizePool') }}</h2><span :class="probabilityTotal === 10000 ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-danger)]'">{{ t('qqbot.probabilityTotal', { total: (probabilityTotal / 100).toFixed(2) }) }}</span></div>
      <QQBotLotteryPrize v-for="(prize, index) in form.prizes" :key="index" :model-value="prize" :index="index" prefix="prize" :removable="form.prizes.length > 1" @remove="form.prizes.splice(index, 1)" />
      <button type="button" data-testid="add-lottery-prize" class="btn btn-secondary" :disabled="form.prizes.length >= 20" @click="addPrize">{{ t('qqbot.addPrize') }}</button>
      <p class="text-sm text-ink-muted">{{ t('qqbot.prizeHelp') }}</p>
      <p class="rounded-[20px] card-tone-primary p-3 text-sm">{{ t('qqbot.chancePrizeExample') }}</p>
      <section class="space-y-4 rounded-[20px] p-4 bg-surface-2" data-testid="guarantee-settings">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="font-semibold">{{ t('qqbot.guaranteeTitle') }}</h2>
          <label class="flex min-h-11 items-center gap-2"><input v-model="form.guarantee_enabled" data-testid="guarantee-enabled" type="checkbox" />{{ t('qqbot.enableGuarantee') }}</label>
        </div>
        <p class="text-sm text-ink-muted">{{ t('qqbot.guaranteeHelp') }}</p>
        <template v-if="form.guarantee_enabled">
          <label class="block space-y-1">{{ t('qqbot.guaranteeEvery') }}<input v-model.number="form.guarantee_every" data-testid="guarantee-every" class="input" type="number" min="1" max="1000000" step="1" required /></label>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h3 class="font-semibold">{{ t('qqbot.guaranteePrizePool') }}</h3>
            <span :class="guaranteeProbabilityTotal === 10000 ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-danger)]'">{{ t('qqbot.probabilityTotal', { total: (guaranteeProbabilityTotal / 100).toFixed(2) }) }}</span>
          </div>
          <QQBotLotteryPrize v-for="(prize, index) in form.guarantee_prizes" :key="index" :model-value="prize" :index="index" prefix="guarantee" guaranteed :removable="form.guarantee_prizes.length > 1" @remove="form.guarantee_prizes.splice(index, 1)" />
          <button type="button" data-testid="add-guarantee-prize" class="btn btn-secondary" :disabled="form.guarantee_prizes.length >= 20" @click="addGuaranteePrize">{{ t('qqbot.addPrize') }}</button>
          <p class="text-sm text-ink-muted">{{ t('qqbot.guaranteePrizeHelp') }}</p>
        </template>
      </section>
      <p class="text-sm text-ink-muted">{{ t('qqbot.lotteryCommand') }}</p>
      <p class="rounded-[20px] card-tone-blue p-3 text-sm">{{ t('qqbot.workspace.lotteryCost', { amount: expectedCost.toFixed(6), draws: 1000, cost: (expectedCost * 1000).toFixed(2) }) }}</p>
      <p class="text-sm text-ink-muted" data-testid="lottery-chances-expected">{{ t('qqbot.expectedChanceReward', { count: expectedChances.toFixed(3) }) }}</p>
      <button type="submit" class="btn btn-primary" :disabled="saving || probabilityTotal !== 10000 || (form.guarantee_enabled && guaranteeProbabilityTotal !== 10000)">{{ t('common.save') }}</button>
    </form>
    <p v-else-if="!error">{{ t('common.loading') }}</p>
    <section class="card space-y-4 p-6">
      <AppHeading as="h2" variant="section">{{ t('qqbot.chanceLookup') }}</AppHeading>
      <form class="flex flex-wrap gap-3" @submit.prevent="lookup"><label class="min-w-0 flex-1"><span class="sr-only">{{ t('qqbot.userID') }}</span><input v-model="userID" class="input" :placeholder="t('qqbot.userID')" type="number" min="1" step="1" required /></label><button class="btn btn-secondary" :disabled="lookingUp">{{ t('common.search') }}</button></form>
      <p v-if="lookupError" role="alert" class="text-[var(--ritel-danger)]">{{ lookupError }}</p>
      <dl v-if="state" class="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <div><dt class="text-ink-muted">{{ t('qqbot.eligibleRecharge') }}</dt><dd class="mt-1 font-semibold">${{ state.recharge_total.toFixed(2) }}</dd></div>
        <div><dt class="text-ink-muted">{{ t('qqbot.earnedChances') }}</dt><dd class="mt-1 font-semibold">{{ state.earned }}</dd></div>
        <div><dt class="text-ink-muted">{{ t('qqbot.directRechargeChances') }}</dt><dd class="mt-1 font-semibold">{{ state.bonus_chances || 0 }}</dd></div>
        <div><dt class="text-ink-muted">{{ t('qqbot.usedChances') }}</dt><dd class="mt-1 font-semibold">{{ state.used }}</dd></div>
        <div><dt class="text-ink-muted">{{ t('qqbot.remainingChances') }}</dt><dd class="mt-1 font-semibold">{{ state.remaining }}</dd></div>
      </dl>
      <p v-if="state" class="text-sm text-ink-muted">{{ t('qqbot.nextRecharge', { amount: state.next_recharge.toFixed(2) }) }}</p>
      <p v-if="state && state.draws_until_guarantee > 0" class="text-sm text-[var(--ritel-primary)]">{{ t('qqbot.guaranteeProgress', { every: state.guarantee_every, count: state.draws_until_guarantee }) }}</p>
    </section>

  </div>
</template>
<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import QQBotLotteryPrize from './QQBotLotteryPrize.vue'
import { useQQDraft } from './useQQDraft'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQLotteryConfig, type QQLotteryState } from '@/api/qqbot'
import { validCouponReward } from './rewardItems'
const { t } = useI18n()
const form = ref<QQLotteryConfig | null>(null)
const { dirty, markSaved } = useQQDraft(form)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const expectedCost = computed(() => {
  if (!form.value) return 0
  const mean = (pool: QQLotteryConfig['prizes']) => pool.reduce((sum, p) => sum + p.amount * p.probability_bps / 10000, 0)
  const normal = mean(form.value.prizes)
  return form.value.guarantee_enabled && form.value.guarantee_every > 0 ? (normal * (form.value.guarantee_every - 1) + mean(form.value.guarantee_prizes)) / form.value.guarantee_every : normal
})
const expectedChances = computed(() => {
  if (!form.value) return 0
  const mean = (pool: QQLotteryConfig['prizes']) => pool.reduce((sum, p) => sum + (p.chances ?? 0) * p.probability_bps / 10000, 0)
  const normal = mean(form.value.prizes)
  return form.value.guarantee_enabled && form.value.guarantee_every > 0 ? (normal * (form.value.guarantee_every - 1) + mean(form.value.guarantee_prizes)) / form.value.guarantee_every : normal
})
const probabilityTotal = computed(() => form.value?.prizes.reduce((sum, p) => sum + p.probability_bps, 0) ?? 0)
const guaranteeProbabilityTotal = computed(() => form.value?.guarantee_prizes.reduce((sum, p) => sum + p.probability_bps, 0) ?? 0)
const userID = ref('')
const state = ref<QQLotteryState | null>(null)
const lookingUp = ref(false)
const lookupError = ref('')
function message(e: unknown) { return (e as Error).message || t('common.error') }
function validPrize(prize: QQLotteryConfig['prizes'][number], guaranteed = false) {
  const coupons = prize.coupon_quantity ?? 0
  if (!validCouponReward(prize)) return false
  const chances = prize.chances ?? 0
  return Boolean(prize.name.trim()) && [...prize.name].length <= 60
    && Number.isFinite(prize.amount) && prize.amount >= 0 && prize.amount <= 1000 && Math.abs(prize.amount * 1e8 - Math.round(prize.amount * 1e8)) <= 0.001
    && Number.isInteger(chances) && chances >= 0 && chances <= 1000
    && Number.isInteger(prize.probability_bps) && prize.probability_bps >= 1 && prize.probability_bps <= 10000
    && (!guaranteed || prize.amount > 0 || chances > 0 || coupons > 0)
}
function addPrize() { form.value?.prizes.push({ name: '', amount: 0, probability_bps: Math.max(1, 10000 - probabilityTotal.value) }) }
function addGuaranteePrize() { form.value?.guarantee_prizes.push({ name: '', amount: 0, probability_bps: Math.max(1, 10000 - guaranteeProbabilityTotal.value) }) }
function normalizeConfig(config: QQLotteryConfig): QQLotteryConfig {
  return {
    ...config,
    guarantee_enabled: config.guarantee_enabled ?? false,
    guarantee_every: config.guarantee_every || 10,
    guarantee_prizes: config.guarantee_prizes?.length ? config.guarantee_prizes : [{ name: t('qqbot.defaultGuaranteePrize'), amount: 1, probability_bps: 10000 }]
  }
}
async function save() {
  if (!form.value || saving.value || probabilityTotal.value !== 10000) return
  error.value = ''; notice.value = ''
  if (form.value.prizes.length < 1 || form.value.prizes.length > 20 || !form.value.prizes.every(prize => validPrize(prize))) { error.value = t('qqbot.invalidLotteryPrizes'); return }
  if (form.value.guarantee_enabled) {
    if (!Number.isInteger(form.value.guarantee_every) || form.value.guarantee_every < 1 || form.value.guarantee_every > 1000000) {
      error.value = t('qqbot.invalidGuaranteeEvery'); return
    }
    if (guaranteeProbabilityTotal.value !== 10000 || form.value.guarantee_prizes.length < 1 || form.value.guarantee_prizes.length > 20 || !form.value.guarantee_prizes.every(prize => validPrize(prize, true))) {
      error.value = t('qqbot.invalidGuaranteePrizes'); return
    }
  }
  saving.value = true; error.value = ''; notice.value = ''
  try {
    const config = await qqbotAPI.saveLottery({
      ...form.value,
      guarantee_every: Number.isInteger(form.value.guarantee_every) && form.value.guarantee_every >= 1 && form.value.guarantee_every <= 1000000 ? form.value.guarantee_every : 0,
      prizes: form.value.prizes.map(p => ({ ...p })),
      guarantee_prizes: form.value.guarantee_prizes.map(p => ({ ...p }))
    })
    form.value = normalizeConfig(config); markSaved(); notice.value = t('common.saved'); state.value = null
  }
  catch (e) { error.value = message(e) }
  finally { saving.value = false }
}
async function lookup() {
  lookingUp.value = true; lookupError.value = ''; state.value = null
  try { state.value = await qqbotAPI.lotteryState(Number(userID.value)) }
  catch (e) { lookupError.value = message(e) }
  finally { lookingUp.value = false }
}
onMounted(async () => {
  try { form.value = normalizeConfig(await qqbotAPI.lotteryConfig()) }
  catch (e) { error.value = message(e) }
})
</script>
