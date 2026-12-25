<template>
  <AppLayout>
    <LoadingSpinner v-if="loading" class="mx-auto my-24" />
    <EmptyState v-else-if="!detail" icon="exclamationTriangle" shape="gem" tone="orange" :title="t('affiliate.loadFailed')" :action-text="t('common.retry')" @action="loadAffiliateDetail()" />
    <div v-else class="invite">
      <section class="invite-share" :aria-label="t('affiliate.inviteLink')">
        <span class="invite-heart" aria-hidden="true" />
        <p v-if="showRechargeRebate" class="invite-rate"><strong class="ritel-number-display">{{ formattedRebateRate }}%</strong><span>{{ t('affiliate.stats.rebateRate') }}</span></p>
        <div v-if="firstRechargeBonus > 0" data-testid="first-recharge-bonus" class="invite-gift">
          <p class="font-semibold">{{ t('affiliate.firstRecharge.title', { bonus: formatCurrency(firstRechargeBonus) }) }}</p>
          <details>
            <summary>{{ t('affiliate.firstRecharge.rules') }}</summary>
            <p>{{ t(firstRechargeMinAmount > 0 ? 'affiliate.firstRecharge.withMinimum' : 'affiliate.firstRecharge.withoutMinimum', {
              minimum: formatCurrency(firstRechargeMinAmount), bonus: formatCurrency(firstRechargeBonus), rate: `${formattedRebateRate}%`,
            }) }}</p>
            <p>{{ t('affiliate.firstRecharge.eligibility') }}</p>
          </details>
        </div>
        <div v-for="field in shareFields" :key="field.label" class="invite-field">
          <span>{{ field.label }}</span>
          <div class="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <code class="min-w-0 break-all sm:flex-1 sm:truncate">{{ field.value }}</code>
            <button type="button" class="btn w-full sm:w-auto sm:shrink-0" :class="field.primary ? 'btn-primary' : 'invite-second'" @click="field.copy">{{ field.action }}</button>
          </div>
        </div>
      </section>

      <section v-if="showEarnings" class="invite-earnings" :aria-label="t('affiliate.stats.availableQuota')">
        <p class="font-semibold">{{ t('affiliate.stats.availableQuota') }}</p>
        <p class="invite-amount ritel-number-display">{{ formatCurrency(detail.aff_quota) }}</p>
        <dl>
          <div v-if="detail.aff_frozen_quota > 0"><dt>{{ t('affiliate.stats.frozenQuota') }}</dt><dd>{{ formatCurrency(detail.aff_frozen_quota) }}</dd></div>
          <template v-if="showRechargeRebate">
            <div><dt>{{ t('affiliate.stats.totalQuota') }}</dt><dd>{{ formatCurrency(detail.aff_history_quota) }}</dd></div>
            <div><dt>{{ t('affiliate.stats.invitedUsers') }}</dt><dd>{{ formatCount(detail.aff_count) }}</dd></div>
          </template>
        </dl>
        <button type="button" class="btn w-full" :class="detail.aff_quota > 0 ? 'btn-tonal' : 'btn-secondary'" :disabled="transferring || detail.aff_quota <= 0" :aria-busy="transferring" @click="transferQuota">
          {{ t(transferring ? 'affiliate.transfer.transferring' : detail.aff_quota > 0 ? 'affiliate.transfer.button' : 'affiliate.transfer.empty') }}
        </button>
      </section>

      <section v-if="showAgentPanel" class="card card-body invite-wide invite-agent" aria-labelledby="agent-title">
        <header>
          <AppHeading id="agent-title" variant="section" as="h2">{{ t('agentReseller.title') }}</AppHeading>
          <dl class="agent-totals">
            <div v-for="key in (['commission', 'pending', 'settled'] as const)" :key="key"><dt>{{ t(`agentReseller.${key === 'commission' ? 'total' : key}`) }}</dt><dd class="ritel-number-display">{{ formatCurrency(agentTotals[key]) }}</dd></div>
          </dl>
        </header>
        <ul v-if="agentRates.length" class="segmented">
          <li v-for="rate in agentRates" :key="rate.group_id" class="agent-rate">
            <strong>{{ rate.group_name }}</strong>
            <span><small>{{ t('agentReseller.purchase') }}</small>{{ multiplier(rate.purchase_multiplier) }}x</span>
            <label><small>{{ t('agentReseller.sell') }}</small><input v-model.number="sellDrafts[rate.group_id]" class="input" type="number" min="0" max="100" step="0.000001" :disabled="!rate.enabled || !agentEditingEnabled" /></label>
            <span><small>{{ t('agentReseller.profit') }}</small>{{ multiplier(Number(sellDrafts[rate.group_id] ?? rate.sell_multiplier) - rate.purchase_multiplier) }}x</span>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="savingAgent || !rate.enabled || !agentEditingEnabled" @click="saveAgentRate(rate.group_id)">{{ savingAgent ? t('common.saving') : t('common.save') }}</button>
          </li>
        </ul>
        <p v-else class="py-6 text-center text-ink-muted">{{ t('agentReseller.noGroups') }}</p>
        <p class="text-sm text-ink-muted">{{ t('agentReseller.formula') }}</p>
        <DataTable v-if="agentLedger.length" :data="agentLedger" :columns="ledgerColumns" row-key="id" column-order-key="user-agent-ledger">
          <template #cell-created_at="{ row }">{{ formatDateTime(row.created_at) }}</template>
          <template #cell-user_email="{ row }">{{ row.user_email || `#${row.user_id}` }}</template>
          <template #cell-actual_cost="{ row }">{{ formatCurrency(row.actual_cost) }}</template>
          <template #cell-commission_amount="{ row }"><span class="font-semibold" :class="{ 'text-[color:var(--ritel-danger)]': row.commission_amount < 0 }">{{ formatCurrency(row.commission_amount) }}</span></template>
          <template #cell-settlement_status="{ row }"><span class="badge" :class="row.kind === 'refund' ? 'badge-danger' : row.settlement_status === 'settled' ? 'badge-success' : 'badge-warning'">{{ t(`agentReseller.${row.kind === 'refund' ? 'reversal' : row.settlement_status === 'settled' ? 'settled' : 'pending'}`) }}</span></template>
        </DataTable>
        <p v-else class="py-6 text-center text-ink-muted">{{ t('agentReseller.noLedger') }}</p>
        <button v-if="hasMoreLedger" type="button" class="btn btn-secondary justify-self-center" :disabled="savingAgent" @click="loadMoreLedger">{{ t('agentReseller.loadMore') }}</button>
      </section>

      <section class="invite-wide" aria-labelledby="invitees-title">
        <AppHeading id="invitees-title" variant="section" as="h2" class="mb-3 px-5">{{ t('affiliate.invitees.title') }}</AppHeading>
        <EmptyState v-if="detail.invitees.length === 0" icon="users" shape="heart" tone="violet" :title="t('affiliate.invitees.empty')" />
        <div v-else data-testid="affiliate-invitees-table">
          <DataTable :data="detail.invitees" :columns="inviteeColumns" row-key="user_id" column-order-key="user-affiliate-invitees">
            <template #cell-email="{ row }">{{ row.email || '-' }}</template>
            <template #cell-username="{ row }"><strong class="font-semibold">{{ row.username || '-' }}</strong></template>
            <template #cell-total_rebate="{ row }"><span class="font-semibold">{{ formatCurrency(row.total_rebate) }}</span></template>
            <template #cell-created_at="{ row }">{{ formatDateTime(row.created_at) || '-' }}</template>
          </DataTable>
        </div>
      </section>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import userAPI from '@/api/user'
import type { UserAffiliateDetail } from '@/types'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useClipboard } from '@/composables/useClipboard'
import { formatDateTime } from '@/utils/format'
import { formatAdaptiveMoney } from '@/utils/consoleDisplay'
const formatCurrency = (value: number | null | undefined) => formatAdaptiveMoney(value, 'USD', 2, 8)
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AgentGroupRate, AgentUsageSettlement } from '@/api/user'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()

const loading = ref(true)
const transferring = ref(false)
const detail = ref<UserAffiliateDetail | null>(null)
const showRechargeRebate = computed(() => appStore.cachedPublicSettings?.affiliate_enabled !== false)
const showAgentPanel = computed(() => detail.value?.is_agent === true)
const agentEditingEnabled = computed(() => appStore.cachedPublicSettings?.agent_reseller_enabled === true)
const showEarnings = computed(() => showRechargeRebate.value || (detail.value?.aff_quota ?? 0) > 0 || (detail.value?.aff_frozen_quota ?? 0) > 0)
const multiplier = (value: number) => Number(value.toFixed(6))
const agentRates = ref<AgentGroupRate[]>([])
const agentLedger = ref<AgentUsageSettlement[]>([])
const hasMoreLedger = ref(false)
const ledgerPageSize = 100
const agentTotals = ref({ commission: 0, pending: 0, settled: 0 })
const sellDrafts = reactive<Record<number, number>>({})
const savingAgent = ref(false)
const inviteeColumns = computed(() => [
  { key: 'email', label: t('affiliate.invitees.columns.email'), primary: true },
  { key: 'username', label: t('affiliate.invitees.columns.username'), primary: true },
  ...(showRechargeRebate.value ? [{ key: 'total_rebate', label: t('affiliate.invitees.columns.rebate'), primary: true, class: 'text-right' }] : []),
  { key: 'created_at', label: t('affiliate.invitees.columns.joinedAt'), primary: true }
])
const ledgerColumns = computed(() => [
  { key: 'created_at', label: t('agentReseller.time'), primary: true },
  { key: 'user_email', label: t('agentReseller.customer'), primary: true },
  { key: 'group_name', label: t('agentReseller.group'), primary: true },
  { key: 'actual_cost', label: t('agentReseller.customerCharge'), primary: true, class: 'text-right' },
  { key: 'commission_amount', label: t('agentReseller.profit'), primary: true, class: 'text-right' },
  { key: 'settlement_status', label: t('agentReseller.status'), primary: true }
])
const firstRechargeBonus = computed(() => detail.value?.first_recharge_bonus ?? 0)
const firstRechargeMinAmount = computed(() => detail.value?.first_recharge_min_amount ?? 0)

const inviteLink = computed(() => {
  if (!detail.value) return ''
  if (typeof window === 'undefined') return `/register?aff=${encodeURIComponent(detail.value.aff_code)}`
  return `${window.location.origin}/register?aff=${encodeURIComponent(detail.value.aff_code)}`
})

const shareFields = computed(() => [
  { label: t('affiliate.inviteLink'), value: inviteLink.value, action: t('affiliate.copyLink'), copy: copyInviteLink, primary: true },
  { label: t('affiliate.yourCode'), value: detail.value?.aff_code ?? '', action: t('affiliate.copyCode'), copy: copyCode, primary: false }
])

// Rebate rate is a percentage in the range [0, 100]; backend already clamps it.
// We trim trailing zeros (e.g. 20.00 → "20", 12.50 → "12.5") for a cleaner UI.
const formattedRebateRate = computed(() => {
  const v = detail.value?.effective_rebate_rate_percent ?? 0
  const rounded = Math.round(v * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString()
})

function formatCount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '0'
}

async function loadAffiliateDetail(silent = false): Promise<void> {
  if (!silent) {
    loading.value = true
  }
  try {
    detail.value = await userAPI.getAffiliateDetail()
    if (detail.value.is_agent) await loadAgentData()
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.loadFailed')))
  } finally {
    if (!silent) {
      loading.value = false
    }
  }
}

async function loadAgentData(): Promise<void> {
  try {
    const [rates,ledger,totals]=await Promise.all([userAPI.getMyAgentGroupRates(),userAPI.getMyAgentSettlements(ledgerPageSize),userAPI.getMyAgentTotals()])
    agentRates.value = rates
    agentLedger.value = ledger
    agentTotals.value = totals
    hasMoreLedger.value = ledger.length >= ledgerPageSize
    for(const rate of rates) sellDrafts[rate.group_id]=rate.sell_multiplier
  } catch(error) { appStore.showError(extractApiErrorMessage(error,t('agentReseller.loadFailed'))) }
}

async function loadMoreLedger(): Promise<void> {
  const last = agentLedger.value.at(-1)
  if (!last || !hasMoreLedger.value || savingAgent.value) return
  savingAgent.value = true
  try {
    const records = await userAPI.getMyAgentSettlements(ledgerPageSize, last.id)
    if (agentLedger.value.at(-1)?.id !== last.id) return
    agentLedger.value.push(...records)
    hasMoreLedger.value = records.length >= ledgerPageSize
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('agentReseller.loadFailed')))
  } finally {
    savingAgent.value = false
  }
}
async function saveAgentRate(groupId:number):Promise<void>{
  if(savingAgent.value)return
  savingAgent.value=true
  try { await userAPI.updateMyAgentSellMultiplier(groupId,Number(sellDrafts[groupId])); appStore.showSuccess(t('agentReseller.saved')); await loadAgentData() }
  catch(error){appStore.showError(extractApiErrorMessage(error,t('agentReseller.saveFailed')))}
  finally{savingAgent.value=false}
}

async function copyCode(): Promise<void> {
  if (!detail.value?.aff_code) return
  await copyToClipboard(detail.value.aff_code, t('affiliate.codeCopied'))
}

async function copyInviteLink(): Promise<void> {
  if (!inviteLink.value) return
  await copyToClipboard(inviteLink.value, t('affiliate.linkCopied'))
}

async function transferQuota(): Promise<void> {
  if (!detail.value || detail.value.aff_quota <= 0 || transferring.value) return
  transferring.value = true
  try {
    const resp = await userAPI.transferAffiliateQuota()
    appStore.showSuccess(t('affiliate.transfer.success', { amount: formatCurrency(resp.transferred_quota) }))
    await Promise.all([
      loadAffiliateDetail(true),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.transferFailed')))
  } finally {
    transferring.value = false
  }
}

onMounted(() => {
  void loadAffiliateDetail()
})
</script>

<style scoped>
.invite { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--ritel-gap); }
.invite-share { position: relative; display: grid; grid-column: span 8; align-content: start; gap: 18px; overflow: hidden; padding: 30px 32px 32px; border-radius: 40px; background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); isolation: isolate; }
.invite-share:last-of-type, .invite-share:not(:has(+ .invite-earnings)) { grid-column: 1 / -1; }
.invite-heart { position: absolute; z-index: -1; top: -46px; right: -34px; width: 240px; height: 240px; background: var(--ritel-violet-mid); clip-path: var(--ritel-shape-heart); opacity: .6; transform: rotate(14deg); }
.invite-rate { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 16px; font-weight: 600; }
.invite-rate strong { font-size: clamp(3.5rem, 7vw, 6rem); line-height: 1; letter-spacing: -.03em; }
.invite-gift summary { width: fit-content; padding-block: 8px; cursor: pointer; }
.invite-gift details p + p { margin-top: 6px; font-size: .9375rem; }
.invite-field { display: grid; gap: 6px; }
.invite-field > span { font-weight: 600; }
.invite-field > div { padding: 8px 8px 8px 22px; border-radius: 32px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.invite-second { background: var(--ritel-violet-mid); color: var(--ritel-on-violet-container); }
.invite-earnings { display: flex; grid-column: span 4; flex-direction: column; padding: 30px 28px 28px; border-radius: 40px; background: var(--ritel-surface-1); }
.invite-amount { font-size: clamp(2.5rem, 4.4vw, 3.75rem); line-height: 1.2; letter-spacing: -.03em; overflow-wrap: anywhere; }
.invite-earnings dl { display: grid; gap: 8px; margin-block: 18px 24px; margin-bottom: auto; }
.invite-earnings dl div { display: flex; justify-content: space-between; gap: 16px; }
.invite-earnings dt { color: var(--ritel-muted); }
.invite-earnings dd { font-weight: 600; font-variant-numeric: tabular-nums; }
.invite-earnings .btn { margin-top: 24px; }
.invite-wide { grid-column: 1 / -1; min-width: 0; }
.invite-wide:not(.card) { margin-top: 12px; }
.invite-agent { display: grid; gap: 20px; }
.invite-agent > * { min-width: 0; }
.invite-agent header { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 14px 40px; }
.agent-totals { display: flex; flex-wrap: wrap; gap: 10px 36px; }
.agent-totals dt { color: var(--ritel-muted); font-size: .9375rem; }
.agent-totals dd { font-size: 1.5rem; }
.agent-rate { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)) auto; align-items: center; gap: 12px 24px; padding: 12px 16px 12px 22px; }
.agent-rate strong { overflow-wrap: anywhere; font-weight: 600; }
.agent-rate span { font-weight: 600; font-variant-numeric: tabular-nums; }
.agent-rate small { display: block; color: var(--ritel-muted); font-size: .875rem; font-weight: 400; }
.agent-rate .input { min-height: 44px; }
@media (max-width: 1100px) { .invite-share, .invite-earnings { grid-column: 1 / -1; } }
@media (max-width: 767px) {
  .invite-share { padding: 26px 20px 20px; border-radius: 32px; }
  .invite-heart { width: 170px; height: 170px; }
  .invite-field > div { padding: 16px 8px 8px; border-radius: 26px; }
  .invite-field code { padding-inline: 12px; }
  .invite-earnings { padding: 24px 22px; border-radius: 32px; }
  .agent-rate { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; padding: 16px; }
  .agent-rate strong { grid-column: span 2; }
  .agent-rate .btn { grid-column: 3; grid-row: 1; }
}
</style>
