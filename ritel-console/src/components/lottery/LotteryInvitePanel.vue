<template>
  <section class="invite" :aria-label="t('lottery.invitation')">
    <header>
      <div class="min-w-0">
        <AppHeading as="h2" variant="section">{{ t('lottery.invitation') }}</AppHeading>
        <p>{{ t(lotteryRuleKey(pool), lotteryRuleParams(pool)) }}</p>
      </div>
      <dl v-if="summary"><div v-for="metric in metrics" :key="metric"><dd class="ritel-number-display">{{ summary[metric] }}</dd><dt>{{ t(`lottery.${metric}`) }}</dt></div></dl>
    </header>
    <div v-if="summary" class="invite-link">
      <input :value="link" readonly :aria-label="t('lottery.inviteLink')" @focus="($event.target as HTMLInputElement).select()" />
      <button type="button" class="btn btn-primary" @click="copyLink">{{ t(copied ? 'lottery.copied' : 'lottery.copyLink') }}</button>
    </div>
    <p v-if="summary?.invited && pool.mode === 'invite_recharge'" class="font-semibold">{{ t('lottery.invitedProgress', { amount: money(summary.incoming_progress), threshold: money(pool.threshold) }) }}</p>
    <p class="text-sm">{{ t(pool.invite_config?.reward_to === 'both' ? 'lottery.rewardBoth' : 'lottery.rewardInviter') }} <template v-if="pool.mode === 'invite_visit' && pool.invite_config?.reward_to === 'both'">{{ t('lottery.visitRecipientNote') }}</template> {{ t('lottery.inviteLimits', { limit: pool.invite_config?.daily_limit, ip: pool.invite_config?.ip_daily_limit }) }}</p>
    <p v-if="error" role="alert" class="flex flex-wrap items-center gap-3 font-semibold">{{ error }}<button type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('lottery.refresh') }}</button></p>
  </section>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { lotteryAPI, lotteryRuleKey, lotteryRuleParams, type LotteryPool, type LotteryInviteSummary } from '@/api/lottery'

const props = defineProps<{ pool: LotteryPool }>()
const { t, te, locale } = useI18n()
const summary = ref<LotteryInviteSummary | null>(null)
const error = ref(''), copied = ref(false)
const metrics = ['visits', 'registered', 'qualified'] as const
const link = computed(() => summary.value ? new URL(summary.value.path, window.location.origin).href : '')
const money = (amount: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 8 }).format(amount)
let generation = 0
async function load() {
  const current = ++generation
  error.value = ''
  copied.value = false
  summary.value = null
  try {
    const result = await lotteryAPI.invite(props.pool.id)
    if (current === generation) summary.value = result
  } catch (e) {
    const key = `lottery.errors.${(e as { reason?: string }).reason}`
    if (current === generation) error.value = te(key) ? t(key) : t('lottery.error')
  }
}
async function copyLink() {
  try { await navigator.clipboard.writeText(link.value); copied.value = true }
  catch { error.value = t('lottery.copyFailed') }
}
watch(() => props.pool, load, { immediate: true })
onBeforeUnmount(() => { generation++ })
</script>

<style scoped>
.invite { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding: 26px 28px; border-radius: 36px; background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); }
.invite header { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 14px 32px; }
.invite dl { display: flex; gap: 28px; }
.invite dd { font-size: 1.75rem; }
.invite-link { display: flex; gap: 8px; padding: 8px; border-radius: 32px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.invite-link input { min-width: 0; flex: 1; padding-inline: 16px; border: 0; background: transparent; }
@media (max-width: 767px) { .invite { padding: 22px 20px; border-radius: 28px; } .invite-link { flex-direction: column; border-radius: 26px; } .invite-link input { min-height: 44px; } }
</style>
