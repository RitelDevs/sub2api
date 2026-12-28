<template>
  <BaseDialog :show="show" :title="t(pending ? 'accountOps.desk.review' : 'accountOps.desk.register')" :close-on-escape="!saving" :close-on-click-outside="!saving" :show-close-button="!saving" @close="close">
    <form id="channel-recharge-form" class="space-y-4" autocomplete="off" @submit.prevent="review">
      <p class="text-sm text-ink-muted">{{ t('accountOps.desk.manualOnly') }}</p>
      <label class="block text-sm">{{ t('profitOps.costRecords.channel') }}
        <select v-if="!channel && !pending" :value="walletIssue === 'walletChanged' ? '' : chosenWallet?.id ?? ''"
          class="input mt-1 w-full" required data-testid="choose-wallet" @change="chooseWallet">
          <option disabled value="">{{ t('accountOps.desk.choose') }}</option>
          <option v-for="item in wallets" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
        <input v-else :value="pending?.wallet.name ?? channel?.name ?? ''" readonly class="input mt-1 w-full bg-surface-2" data-testid="recharge-channel-name" />
      </label>
      <fieldset v-show="!pending" class="min-w-0 space-y-4" :disabled="saving || !!pending">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-sm">{{ t('profitOps.costRecords.amount') }}
            <input ref="amountInput" v-model="amount" class="input mt-1 w-full" type="text" inputmode="decimal" maxlength="15" placeholder="0.00" required data-testid="recharge-amount" />
          </label>
          <label class="block text-sm">{{ t('profitOps.costRecords.currency') }}
            <select v-model="currency" class="input mt-1 w-full" data-testid="recharge-currency">
              <option value="CNY">{{ t('profitOps.costRecords.CNY') }}</option>
              <option value="USD">{{ t('profitOps.costRecords.USD') }}</option>
            </select>
          </label>
        </div>
        <label class="block text-sm">{{ t('profitOps.costRecords.method') }}
          <select v-model="method" class="input mt-1 w-full" data-testid="recharge-method">
            <option v-for="value in CHANNEL_PAYMENT_METHODS" :key="value" :value="value">{{ t('profitOps.costRecords.methods.' + value) }}</option>
          </select>
        </label>
        <label class="block text-sm">{{ t('profitOps.costRecords.time') }}
          <input v-model="rechargedAt" class="input mt-1 w-full min-w-0" type="datetime-local" step="1" required data-testid="recharge-time" />
        </label>
        <p class="text-sm text-ink-muted">{{ t('profitOps.costRecords.timezone', { timezone }) }}</p>
      </fieldset>
      <div v-if="pending" ref="summary" tabindex="-1" class="space-y-2 rounded-[26px] bg-surface-2 p-5" data-testid="cost-review">
        <p class="ritel-number-display text-2xl tabular-nums [overflow-wrap:anywhere]">{{ pending.draft.amount }} {{ pending.draft.currency }}</p>
        <p>{{ t(`profitOps.costRecords.methods.${pending.draft.payment_method}`) }} · {{ formatTimestamp(pending.draft.recharged_at) }}</p>
        <p class="text-sm text-ink-muted">{{ timezone }}</p>
        <p v-if="pending.draft.currency === 'USD'" class="text-sm">{{ t('accountOps.desk.noFx') }}</p>
      </div>
      <div v-if="walletIssue" role="status" class="flex flex-wrap items-center gap-2 text-sm" data-testid="wallet-check">
        {{ t(`accountOps.desk.${walletIssue}`) }}
        <button v-if="walletIssue === 'walletFailed'" class="btn btn-secondary" data-testid="retry-draft-wallets" type="button" @click="emit('retryWallets')">{{ t('common.retry') }}</button>
      </div>
      <p v-if="error && (!walletIssue || attempted)" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ error }}</p>
    </form>
    <template #footer>
      <button v-if="pending && !attempted" type="button" class="btn btn-secondary" data-testid="edit-cost" @click="edit">{{ t('common.edit') }}</button>
      <button v-else type="button" class="btn btn-secondary" :disabled="saving" @click="close">{{ t('profitOps.costRecords.close') }}</button>
      <button v-if="conflict" type="button" class="btn btn-primary" @click="close">{{ t('accountOps.desk.history') }}</button>
      <button v-else-if="pending" type="button" data-testid="confirm-cost" class="btn btn-primary" :disabled="saving || !!walletIssue" @click="save">
        {{ t(saving ? 'profitOps.costRecords.saving' : attempted ? 'profitOps.costRecords.retrySave' : 'accountOps.desk.confirm') }}
      </button>
      <button v-else type="submit" form="channel-recharge-form" class="btn btn-primary" :disabled="!target || !!walletIssue || removed">{{ t('accountOps.desk.review') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'
import { localRechargeTime } from './rechargeDisplay'
import { extractApiErrorCode } from '@/utils/apiError'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { CHANNEL_PAYMENT_METHODS, createChannelCostRecord, type ChannelPaymentMethod, type ChannelCostDraft, type ChannelCostRecord } from '@/api/admin/channelCostRecords'
import type { Wallet, WalletState } from './reconciliation'

const props = defineProps<{ show: boolean; channel: Wallet | null; wallets?: Wallet[]; walletState?: WalletState }>()
const emit = defineEmits<{ close: []; saved: [record: ChannelCostRecord]; locked: [value: boolean]; selected: [wallet: Wallet]; conflict: []; retryWallets: [] }>()
const chosenWallet = shallowRef<Wallet>()
function chooseWallet(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  const wallet = props.wallets?.find(item => item.id === id)
  chosenWallet.value = wallet && { id, name: wallet.name, provider_id: wallet.provider_id }
}
const target = computed(() => props.channel ?? chosenWallet.value)
const attempted = ref(false)
const conflict = ref(false)
const summary = ref<HTMLElement>()
const amountInput = ref<HTMLInputElement>()
let disposed = false
onBeforeUnmount(() => { disposed = true })
const { t } = useI18n()
const amount = ref(''), currency = ref<'CNY' | 'USD'>('CNY'), method = ref<ChannelPaymentMethod>('wechat')
const rechargedAt = ref(''), error = ref(''), saving = ref(false)
const pending = shallowRef<{ wallet: Wallet; draft: ChannelCostDraft } | null>(null)
const removed = ref(false)
const walletIssue = computed(() => {
  // Keep an uncertain write pinned, but revalidate the wallet before any retry.
  if (removed.value) return null
  if (props.walletState === 'loading') return 'walletLoading'
  if (props.walletState === 'failed') return 'walletFailed'
  const fixed = pending.value?.wallet ?? target.value
  if (fixed && props.wallets && !props.wallets.some(item =>
    item.id === fixed.id && item.name === fixed.name && item.provider_id === fixed.provider_id)) return 'walletChanged'
  return null
})
const timezone = browserTimezone()
watch([() => props.show, () => props.channel?.id], ([show]) => {
  if (!show || pending.value) return
  rechargedAt.value = localRechargeTime(new Date())
  amount.value = ''; currency.value = 'CNY'; method.value = 'wechat'; error.value = ''
}, { immediate: true })
function close() {
  if (saving.value) return
  if (conflict.value) emit('conflict')
  else emit('close')
}
function edit() {
  if (walletIssue.value === 'walletChanged' && !props.channel) chosenWallet.value = undefined
  pending.value = null
  void nextTick(() => amountInput.value?.focus())
}
async function review() {
  if (pending.value || !props.show || !target.value || walletIssue.value || removed.value) return
  error.value = ''
  const at = new Date(rechargedAt.value)
  if (!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(amount.value) || !/[1-9]/.test(amount.value) ||
    !Number.isFinite(at.getTime()) || at.getFullYear() < 2000 || at.getTime() > Date.now() + 300_000) {
    error.value = t('profitOps.costRecords.invalid'); return
  }
  pending.value = {
    wallet: { id: target.value.id, name: target.value.name, provider_id: target.value.provider_id },
    draft: {
      request_id: crypto.randomUUID(),
      amount: amount.value,
      currency: currency.value,
      payment_method: method.value,
      recharged_at: at.toISOString(),
    },
  }
  await nextTick()
  summary.value?.focus()
}
async function save() {
  if (saving.value || conflict.value || !props.show || !pending.value) return
  if (walletIssue.value) return
  const { wallet, draft } = pending.value
  const channelId = wallet.id
  error.value = ''
  attempted.value = true
  emit('selected', wallet)
  saving.value = true; emit('locked', true)
  try {
    const record = await createChannelCostRecord(channelId, draft)
    if (disposed) return
    if (record.channel_id !== channelId || !record.id || !record.recharged_at || !record.amount) throw new Error('Invalid receipt')
    pending.value = null; emit('locked', false); emit('saved', record)
  } catch (cause) {
    if (disposed) return
    const e = cause as { status?: number; response?: { status?: number } }
    const status = e.response?.status ?? e.status
    const notFound = status === 404 && extractApiErrorCode(cause) === 'UPSTREAM_CHANNEL_NOT_FOUND'
    if (status === 400 || notFound) {
      removed.value = notFound
      attempted.value = false
      pending.value = null; emit('locked', false)
      error.value = t(notFound ? 'accountOps.desk.walletUnavailable' : 'profitOps.costRecords.invalid')
    } else if (status === 409) {
      // This ID belongs to an already saved, different payload. A fresh attempt
      // requires reviewing the ledger first, rather than silently generating an ID.
      conflict.value = true
      error.value = t('accountOps.desk.conflict')
    } else { error.value = t('profitOps.costRecords.saveError') }
  } finally { saving.value = false }
}
</script>
