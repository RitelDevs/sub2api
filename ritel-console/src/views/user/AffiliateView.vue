<template>
  <AppLayout :title="local('title')">
    <template #actions>
      <RefreshButton v-if="detail" :spinning="refreshing" :disabled="refreshing || transferring || !!prices?.saving" @click="refresh" />
      <button v-if="detail && view === 'invites'" type="button" class="btn btn-primary" :disabled="!inviteLink" @click="copyToClipboard(inviteLink, t('affiliate.linkCopied'))">
        <Icon name="link" size="sm" />{{ t('affiliate.copyLink') }}
      </button>
    </template>
    <LoadingSpinner v-if="loading && !detail" class="mx-auto my-24" />
    <EmptyState v-else-if="!detail" icon="exclamationTriangle" shape="gem" tone="orange" :title="t('affiliate.loadFailed')" :action-text="t('common.retry')" @action="loadAffiliateDetail" />
    <div v-else class="open-page">
      <SegmentedControl v-if="detail.is_agent" v-model="view" class="affiliate-views" :options="views" :label="local('views')" test-id-prefix="affiliate" />
      <template v-if="view === 'invites'">
        <div class="invite-summary">
          <section class="card card-body card-tone-violet invite-share" :aria-label="t('affiliate.inviteLink')">
            <div class="flex items-start justify-between gap-3">
              <p v-if="showRechargeRebate" class="flex min-w-0 flex-wrap items-baseline gap-x-3 font-semibold">
                <span class="ritel-number-display invite-value">{{ rate }}</span>{{ t('affiliate.stats.rebateRate') }}
              </p>
              <AppHeading v-else as="h2">{{ local('invites') }}</AppHeading>
              <BrandShape shape="heart" tone="violet" :size="56"><Icon name="gift" size="lg" /></BrandShape>
            </div>
            <div class="invite-field">
              <span class="font-medium">{{ t('affiliate.inviteLink') }}</span>
              <code class="select-all break-all text-sm">{{ inviteLink }}</code>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="invite-field min-w-0 flex-1 basis-36">
                <span class="font-medium">{{ t('affiliate.yourCode') }}</span>
                <code class="select-all break-all font-semibold">{{ detail.aff_code }}</code>
              </div>
              <button type="button" class="btn btn-secondary btn-md" :disabled="!detail.aff_code" @click="copyToClipboard(detail.aff_code, t('affiliate.codeCopied'))">
                <Icon name="copy" size="sm" />{{ t('affiliate.copyCode') }}
              </button>
            </div>
          </section>

          <section v-if="showEarnings" class="card card-body invite-earnings" :aria-label="t('affiliate.stats.availableQuota')">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-medium">{{ t('affiliate.stats.availableQuota') }}</p>
                <p class="invite-value ritel-number-display">{{ money(detail.aff_quota) }}</p>
              </div>
              <button v-if="detail.aff_quota > 0" type="button" class="btn btn-tonal" data-testid="affiliate-transfer" :disabled="transferring || loading" :aria-busy="transferring" @click="transferQuota">
                {{ transferring ? t('affiliate.transfer.transferring') : local('transfer') }}
              </button>
              <p v-else-if="detail.aff_quota < 0" class="text-sm text-[var(--ritel-orange-deep)]">
                {{ t('affiliate.transfer.debt', { amount: money(-detail.aff_quota) }) }}
              </p>
              <p v-else class="text-sm text-ink-muted">{{ t('affiliate.transfer.empty') }}</p>
            </div>
            <dl class="mt-auto grid gap-2 pt-5">
              <div v-if="detail.aff_frozen_quota > 0"><dt>{{ t('affiliate.stats.frozenQuota') }}</dt><dd>{{ money(detail.aff_frozen_quota) }}</dd></div>
              <template v-if="showRechargeRebate">
                <div><dt>{{ t('affiliate.stats.totalQuota') }}</dt><dd>{{ money(detail.aff_history_quota) }}</dd></div>
                <div><dt>{{ t('affiliate.stats.invitedUsers') }}</dt><dd>{{ (detail.aff_count ?? 0).toLocaleString() }}</dd></div>
              </template>
            </dl>
          </section>
        </div>
        <details v-if="showRechargeRebate && bonus > 0" data-testid="first-recharge-bonus" class="invite-gift card px-5 py-2">
          <summary class="min-h-11 font-medium">
            <span>{{ minimum > 0 ? local('threshold', { minimum: money(minimum), bonus: money(bonus) }) : t('affiliate.firstRecharge.title', { bonus: money(bonus) }) }}</span>
            <span class="text-sm text-ink-muted">{{ t('affiliate.firstRecharge.rules') }}</span>
          </summary>
          <p>{{ t(minimum > 0 ? 'affiliate.firstRecharge.withMinimum' : 'affiliate.firstRecharge.withoutMinimum', {
            minimum: money(minimum), bonus: money(bonus), rate,
          }) }}</p>
          <p class="mt-2 pb-3 text-sm text-ink-muted">{{ t('affiliate.firstRecharge.eligibility') }}</p>
        </details>
        <TablePageLayout>
          <template #filters>
            <FilterBar><AppHeading as="h2" class="px-3">{{ t('affiliate.invitees.title') }}</AppHeading></FilterBar>
          </template>
          <template #table>
            <EmptyState v-if="!detail.invitees.length" icon="users" shape="heart" tone="violet" :title="t('affiliate.invitees.empty')" />
            <div v-else data-testid="affiliate-invitees-table">
              <DataTable :data="detail.invitees" :columns="inviteeColumns" row-key="user_id" column-order-key="user-affiliate-invitees">
                <template #cell-email="{ row }">{{ row.email || '—' }}</template>
                <template #cell-username="{ row }"><strong>{{ row.username || '—' }}</strong></template>
                <template #cell-total_rebate="{ row }"><strong>{{ money(row.total_rebate) }}</strong></template>
                <template #cell-created_at="{ row }">{{ formatTimestamp(row.created_at) || '—' }}</template>
              </DataTable>
            </div>
          </template>
        </TablePageLayout>
      </template>
      <KeepAlive v-if="detail.is_agent" :key="detail.user_id">
        <AgentLedgerPanel v-if="view === 'ledger'" ref="ledger" />
        <AgentRatesPanel v-else-if="view === 'prices'" ref="prices" />
      </KeepAlive>
      <ConfirmationPrompt :confirmation="confirmation" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import AgentLedgerPanel from '@/features/user-affiliate/AgentLedgerPanel.vue'
import AgentRatesPanel from '@/features/user-affiliate/AgentRatesPanel.vue'
import { useAffiliateCopy } from '@/features/user-affiliate/affiliateCopy'
import userAPI from '@/api/user'
import type { UserAffiliateDetail } from '@/types'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useClipboard } from '@/composables/useClipboard'
import { useConfirmation } from '@/composables/useConfirmation'
import { formatAffiliateMoney as money } from '@/features/user-affiliate/affiliateMoney'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const { t: local } = useAffiliateCopy()
const app = useAppStore()
const auth = useAuthStore()
const { copyToClipboard } = useClipboard()
const view = ref<'invites' | 'ledger' | 'prices'>('invites')
const views = computed(() => (['invites', 'ledger', 'prices'] as const).map(value => ({ value, label: local(value) })))
const ledger = ref<InstanceType<typeof AgentLedgerPanel>>()
const prices = ref<InstanceType<typeof AgentRatesPanel>>()
const loading = ref(false)
const refreshing = computed(() => loading.value || ledger.value?.loading || prices.value?.loading)
const detail = ref<UserAffiliateDetail | null>(null)
const showRechargeRebate = computed(() => app.cachedPublicSettings?.affiliate_enabled !== false)
const showEarnings = computed(() => showRechargeRebate.value || (detail.value?.aff_quota ?? 0) !== 0 || (detail.value?.aff_frozen_quota ?? 0) > 0)
const bonus = computed(() => detail.value?.first_recharge_bonus ?? 0)
const minimum = computed(() => detail.value?.first_recharge_min_amount ?? 0)
const rate = computed(() => `${Math.round((detail.value?.effective_rebate_rate_percent ?? 0) * 100) / 100}%`)
const inviteLink = computed(() => detail.value?.aff_code ? `${window.location.origin}/register?aff=${encodeURIComponent(detail.value.aff_code)}` : '')
const inviteeColumns = computed(() => [
  { key: 'username', label: t('affiliate.invitees.columns.username'), primary: true },
  { key: 'email', label: t('affiliate.invitees.columns.email'), primary: true },
  ...(showRechargeRebate.value ? [{ key: 'total_rebate', label: t('affiliate.invitees.columns.rebate'), primary: true, class: 'text-right' }] : []),
  { key: 'created_at', label: t('affiliate.invitees.columns.joinedAt'), primary: true },
])
const confirmation = useConfirmation(() => ({
  active: view.value === 'invites' && !!detail.value,
  identity: [detail.value?.user_id, detail.value?.aff_quota],
}))
const transferring = confirmation.busy
let visit = 0
watch(() => auth.user?.id, (_, __, onCleanup) => {
  view.value = 'invites'
  detail.value = null
  void loadAffiliateDetail()
  onCleanup(() => { visit++ })
}, { immediate: true })

function refresh() {
  if (view.value === 'ledger') return ledger.value?.refresh()
  if (view.value === 'prices') return prices.value?.refresh()
  return loadAffiliateDetail()
}
async function loadAffiliateDetail() {
  const request = ++visit
  loading.value = true
  try {
    const result = await userAPI.getAffiliateDetail()
    if (request !== visit) return
    if (!result.is_agent) view.value = 'invites'
    detail.value = result
  } catch (error) {
    if (request === visit) app.showError(extractApiErrorMessage(error, t('affiliate.loadFailed')))
  } finally {
    if (request === visit) loading.value = false
  }
}
async function transferQuota() {
  const current = detail.value
  if (!current || current.aff_quota <= 0 || transferring.value || loading.value) return
  try {
    await confirmation.run({
      title: t('affiliate.transfer.button'), message: local('confirm', { amount: money(current.aff_quota) }), confirmText: local('transfer'),
    }, async isCurrent => {
      const result = await userAPI.transferAffiliateQuota()
      if (!isCurrent()) return
      app.showSuccess(t('affiliate.transfer.success', { amount: money(result.transferred_quota) }))
      // The transfer drains the available quota. Never offer it twice if the refresh fails.
      current.aff_quota = 0
      await Promise.all([loadAffiliateDetail(), auth.refreshUser().catch(() => undefined)])
    })
  } catch (error) {
    app.showError(extractApiErrorMessage(error, t('affiliate.transferFailed')))
  }
}
</script>

<style scoped>
.invite-summary { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: var(--ritel-gap); }
.invite-share, .invite-earnings { display: flex; min-width: 0; flex-direction: column; }
.invite-share { gap: 18px; }
.invite-share:only-child { grid-column: 1 / -1; }
.invite-value { font-size: clamp(2.5rem, 4.2vw, 3.5rem); overflow-wrap: anywhere; }
.invite-field { display: grid; gap: 4px; }
.invite-earnings dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 14px; }
.invite-earnings dt { color: var(--ritel-muted); }
.invite-earnings dd { font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.invite-gift summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 12px; }
@media (max-width: 1080px) {
  .invite-summary { grid-template-columns: minmax(0, 1fr); }
  .invite-share { gap: 12px; }
  .invite-gift summary { padding-block: 6px; }
}
@media (max-width: 380px) {
  .affiliate-views :deep(button[role=radio]) { flex: 1 0 auto; padding-inline: 8px; font-size: .9375rem; }
}
</style>
