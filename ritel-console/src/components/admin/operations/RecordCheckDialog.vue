<template>
  <BaseDialog show :title="t(income ? 'accountOps.desk.checkIncome' : 'accountOps.desk.checkCost')" close-on-click-outside @close="emit('close')">
    <div class="space-y-5 text-sm [overflow-wrap:anywhere]">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold">{{ income ? maskedAccount(income) : cost?.channel_name }} · {{ maskedReference(entry.row.id) }}</span>
        <StatusBadge status="readonly" :label="t('accountOps.desk.readOnly')" />
      </header>
      <div class="rounded-[26px] bg-surface-2 p-4">
        <dl class="grid gap-3 min-[380px]:grid-cols-2">
          <div v-for="side in sides" :key="side.label" class="min-w-0">
            <dt class="text-ink-muted">{{ side.label }} · {{ t(side.selected ? 'accountOps.desk.selected' : 'accountOps.desk.fetched') }}</dt>
            <dd class="ritel-number-display mt-2 text-xl tabular-nums" :data-testid="side.id">
              {{ side.row ? amount(side.row) : '—' }}
            </dd>
            <dd v-if="side.row && 'source' in side.row" class="mt-2 space-y-1">
              <div>{{ t(`userRecharges.bases.${side.row.amount_basis}`) }}</div>
              <StatusBadge :status="side.row.status" :tone="statusTones.get(side.row.status)" :label="statusTones.has(side.row.status) ? t(`userRecharges.states.${side.row.status}`) : t('userRecharges.unknown')" />
              <div v-if="side.row.refund_amount != null">{{ t(refundLabel(side.row.status), { amount: rechargeAmount(side.row.refund_amount), currency: side.row.refund_currency || t('userRecharges.unknown') }) }}</div>
            </dd>
          </div>
        </dl>
        <div class="mt-4 flex flex-wrap items-center gap-2" aria-live="polite">
          <span v-if="!exact" role="status">{{ t('accountOps.desk.impreciseId') }}</span>
          <template v-else-if="loading"><LoadingSpinner size="sm" />{{ t('common.loading') }}</template>
          <span v-else-if="failed" role="alert" class="text-[var(--ritel-danger)]">{{ t('accountOps.desk.lookupFailed') }}</span>
          <StatusBadge v-else-if="match" status="matched" tone="info" :label="t('accountOps.desk.sameId')" />
          <span v-else>{{ t(entry.ledger && cost ? 'accountOps.desk.recentMiss' : 'accountOps.desk.windowMiss') }}</span>
          <button v-if="exact && !loading" class="btn btn-ghost btn-sm min-h-11" type="button" @click="load">{{ t(failed ? 'common.retry' : 'accountOps.desk.recheck') }}</button>
        </div>
      </div>
      <dl class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-2">
        <dt>{{ t('userRecharges.time') }}</dt><dd>{{ formatTimestamp(entry.row.recharged_at) }} · {{ timezone }}</dd>
        <template v-if="income">
          <dt>{{ t('userRecharges.source') }}</dt><dd>{{ t(`userRecharges.sources.${income.source}`) }} · {{ t(`userRecharges.kinds.${income.kind}`) }}</dd>
          <dt>{{ t('userRecharges.method') }}</dt><dd>{{ t(`userRecharges.methods.${income.method}`) }}</dd>
          <template v-if="income.credited_amount != null">
            <dt>{{ t('accountOps.desk.credited') }}</dt><dd class="tabular-nums">¥ {{ rechargeAmount(income.credited_amount) }}</dd>
          </template>
        </template>
        <template v-else-if="cost">
          <dt>{{ t('profitOps.costRecords.method') }}</dt><dd>{{ t(`profitOps.costRecords.methods.${cost.payment_method}`) }}</dd>
          <dt>{{ t('accountOps.desk.recordedAt') }}</dt><dd>{{ formatTimestamp(cost.created_at) }}</dd>
        </template>
      </dl>
      <p v-if="!income || hasRefund(income) || (match && 'source' in match && hasRefund(match))" class="text-ink-muted">
        {{ t(income ? 'accountOps.desk.gross' : 'accountOps.desk.noFx') }}
      </p>
      <div v-if="exact">
        <button class="btn btn-secondary" type="button" data-testid="reveal-entry" :aria-expanded="revealed" @click="revealed = !revealed">
          {{ t(revealed ? 'accountOps.desk.hide' : income ? 'accountOps.desk.reveal' : 'accountOps.desk.revealId') }}
        </button>
        <div v-if="revealed" class="mt-3" data-testid="entry-identity">
          <p>{{ t('accountOps.desk.ref', { id: entry.row.id }) }}</p>
          <p v-if="income">{{ income.user_account || t('userRecharges.deletedUser', { id: income.user_id }) }} · {{ income.user_name }} <span v-if="income.user_account">#{{ income.user_id }}</span></p>
        </div>
      </div>
    </div>
    <template #footer><button type="button" class="btn btn-primary" @click="emit('close')">{{ t('common.close') }}</button></template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'
import { rechargeAmount } from './rechargeDisplay'
import { counterpart, hasExactIdentity, hasRefund, maskedAccount, maskedReference, refundLabel, statusTones, type Entry } from './reconciliation'

const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const timezone = browserTimezone()
// The selected row is a snapshot. A polling response cannot change the comparison target.
const exact = hasExactIdentity(props.entry.row)
const income = 'source' in props.entry.row ? props.entry.row : null
const cost = 'channel_id' in props.entry.row ? props.entry.row : null
const revealed = ref(false)
const loading = ref(false)
const failed = ref(false)
const match = shallowRef<Entry['row']>()
const controller = new AbortController()
const sides = computed(() => [
  { id: 'original-value', selected: !props.entry.ledger, label: t(income ? 'accountOps.desk.income' : 'accountOps.desk.original'), row: props.entry.ledger ? match.value : props.entry.row },
  { id: 'book-value', selected: props.entry.ledger, label: t('accountOps.desk.book'), row: props.entry.ledger ? props.entry.row : match.value },
])
function amount(row: Entry['row']) {
  if ('included' in row && row.included === false) return t(row.amount == null ? 'fundsLedger.notCounted' : 'accountOps.desk.notIncluded')
  return row.amount == null ? t('userRecharges.unknown') : `${rechargeAmount(row.amount)} ${row.currency ?? ''}`
}
async function load() {
  if (!exact || loading.value) return
  loading.value = true
  failed.value = false
  match.value = undefined
  try {
    const record = await counterpart(props.entry, controller.signal)
    if (!controller.signal.aborted) match.value = record
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally { loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => controller.abort())
</script>
