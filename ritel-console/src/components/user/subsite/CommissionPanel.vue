<template>
  <section class="grid min-w-0 gap-4" data-testid="commission-wallet">
    <div class="flex items-center gap-2">
      <AppHeading as="h2" variant="section">{{ label('title') }}</AppHeading>
      <NewFeatureBadge v-if="admin" :notice-id="NEW_FEATURE_NOTICES.subsiteCommission" :user-id="auth.user?.id" />
    </div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="search">
      <label v-if="admin" class="min-w-0 flex-1 basis-48">
        <span class="sr-only">{{ label('sites') }}</span>
        <select v-model="siteId" name="subsite_id" class="input" :disabled="busy" @change="selectSite">
          <option :value="0">{{ label('sites') }}</option>
          <option v-for="row in sites" :key="row.id" :value="row.id">#{{ row.id }} {{ row.site_name }}</option>
        </select>
      </label>
      <label class="min-w-0 flex-1 basis-44">
        <span class="sr-only">{{ label('sources') }}</span>
        <select v-model="source" name="source" class="input" :disabled="busy">
          <option value="">{{ label('sources') }}</option>
          <option v-for="kind in sources" :key="kind" :value="kind">{{ label(kind) }}</option>
        </select>
      </label>
      <label v-if="admin" class="min-w-0 max-sm:w-full">
        <span class="input-label">{{ label('start') }}</span><input v-model="start" type="datetime-local" class="input" :disabled="busy" />
      </label>
      <label v-if="admin" class="min-w-0 max-sm:w-full">
        <span class="input-label">{{ label('end') }}</span><input v-model="end" type="datetime-local" class="input" :disabled="busy" />
      </label>
      <label class="flex min-h-11 items-center gap-2"><input v-model="frozen" type="checkbox" :disabled="busy" />{{ label('onlyFrozen') }}</label>
      <button class="btn btn-secondary" :disabled="busy">{{ label('search') }}</button>
    </form>
    <p v-if="error" role="alert" class="input-error-text">
      {{ error }}<button v-if="!wallet" type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="search">{{ t('common.retry') }}</button>
    </p>
    <LoadingSpinner v-if="busy && !wallet" class="mx-auto" />
    <template v-if="siteId && wallet">
      <dl class="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
        <div v-for="key in metrics" :key="key" class="rounded-3xl p-4" :class="key === 'available' ? 'card-tone-primary' : 'bg-surface'">
          <dt class="text-sm">{{ label(key) }}</dt>
          <dd class="ritel-number-display mt-1 break-all text-2xl">${{ wallet[key] }}</dd>
        </div>
      </dl>
      <p class="text-sm text-ink-muted">{{ label('hint') }}</p>
      <form v-if="admin || site?.status === 'active'" class="flex flex-wrap items-end gap-3" @submit.prevent="submit">
        <label v-if="!admin" class="min-w-0 max-sm:w-full">
          <span class="input-label">{{ label('type') }}</span>
          <select v-model="action" name="action" class="input" :disabled="busy">
            <option value="transfer_balance">{{ label('transfer_balance') }}</option>
            <option value="redeem_issue">{{ label('redeem_issue') }}</option>
          </select>
        </label>
        <label class="min-w-0 flex-1 basis-40">
          <span class="input-label">{{ label('amount') }}</span>
          <input v-model.trim="amount" name="amount" inputmode="decimal" required class="input" :disabled="busy" />
        </label>
        <label v-if="admin" class="min-w-0 flex-1 basis-60">
          <span class="input-label">{{ label('reason') }}</span>
          <input v-model.trim="reason" name="reason" required maxlength="500" class="input" :disabled="busy" />
        </label>
        <button class="btn btn-primary" :disabled="busy || !validAmount">{{ label(action) }}</button>
      </form>
      <output v-if="receipt" class="break-all font-mono">{{ receipt }}</output>
      <form v-if="currentSite?.status === 'active' && (admin || site?.rebate_mode === 'self')" class="flex flex-wrap items-end gap-3" @submit.prevent="upstream">
        <label v-if="admin" class="min-w-0 max-sm:w-full">
          <span class="input-label">{{ label('type') }}</span>
          <select v-model="mode" class="input" name="rebate_mode" :disabled="busy">
            <option value="resale">{{ label('resale') }}</option>
            <option value="self">{{ label('self') }}</option>
          </select>
        </label>
        <label v-else class="min-w-0 flex-1 basis-44">
          <span class="input-label">{{ label('group') }}</span>
          <input v-model.trim="groupName" required maxlength="70" class="input" :disabled="busy" />
        </label>
        <label v-if="mode === 'self'" class="min-w-0 flex-1 basis-44">
          <span class="input-label">{{ label('account') }}</span>
          <input v-model.number="account" name="account_id" :required="!admin" type="number" min="1" class="input" :disabled="busy" />
        </label>
        <button class="btn btn-secondary" :disabled="busy">{{ label(admin ? 'configure' : 'create') }}</button>
      </form>
    </template>
    <DataTable v-if="wallet" :columns="columns" :data="wallet.entries ?? []" row-key="id" :loading="busy">
      <template #cell-time="{ row }">{{ formatTimestamp(row.created_at) }}<span v-if="admin"> · #{{ row.subsite_id }}</span></template>
      <template #cell-type="{ row }">
        {{ label(row.source) }}
        <span v-if="row.rebate_mode" class="cell-note">{{ label(row.rebate_mode) }} {{ row.rebate_mode === 'self' && row.platform_percent != null ? `${row.platform_percent}%` : '' }}</span>
      </template>
      <template #cell-amount="{ row }"><span class="tabular-nums">{{ ['transfer_balance', 'redeem_issue'].includes(row.source) ? '−' : '' }}{{ row.amount }}</span></template>
      <template #cell-unlock="{ row }">{{ row.frozen && row.unlock_at ? formatTimestamp(row.unlock_at) : '—' }}</template>
      <template #cell-reference="{ row }">
        <div class="grid min-w-0 gap-2 whitespace-normal [overflow-wrap:anywhere]">
          <span>{{ row.request_id || row.operation_id }} {{ row.reason }}
            <span v-if="admin && row.actor_id"> · {{ label('actor') }} #{{ row.actor_id }}</span>
            <span v-if="admin && row.settlement_id"> · {{ label('sale') }} #{{ row.settlement_id }}</span>
          </span>
          <form v-if="admin && siteId && row.settlement_id" class="flex flex-wrap gap-2" @submit.prevent="requestRefund(row)">
            <label class="min-w-0 flex-1 basis-44">
              <span class="sr-only">{{ label('refundID') }}</span>
              <input v-model.trim="refunds[row.id]" class="input" :placeholder="label('refundID')" :disabled="busy" required minlength="8" maxlength="128" />
            </label>
            <button class="btn btn-secondary" :disabled="busy">{{ label('refund_reversal') }}</button>
          </form>
        </div>
      </template>
      <template #empty><EmptyState :title="t('common.noData')" /></template>
    </DataTable>
    <div v-if="page > 1 || wallet?.more" class="flex items-center justify-end gap-3">
      <button type="button" class="btn btn-secondary" :disabled="busy || page <= 1" @click="navigate(page - 1)">{{ label('prev') }}</button>
      {{ page }}
      <button type="button" class="btn btn-secondary" :disabled="busy || !wallet?.more" @click="navigate(page + 1)">{{ label('next') }}</button>
    </div>
    <ConfirmDialog v-if="refund" :show="true" danger :title="label('refund_reversal')" :message="label('confirmRefund')"
      :confirm-text="label('refund_reversal')" :busy="busy" @cancel="refund = null" @confirm="reverse" />
    <TotpStepUpDialog v-if="admin" :controller="stepUp" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'
import { reverseAgentUsage } from '@/api/admin/affiliates'
import type { Subsite } from '@/api/subsites'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { useAuthStore } from '@/stores'
import { extractTeamErrorMessage } from '@/utils/teamFormat'
import { formatTimestamp } from '@/utils/consoleDisplay'

const props = defineProps<{ site?: Subsite; sites?: Subsite[] }>()
const emit = defineEmits<{ changed: [] }>()
const admin = !props.site
const auth = useAuthStore()
const stepUp = useStepUp()
const { t } = useI18n()
const label = (key: string) => t(`companySites.wallet.${key}`)
const metrics = ['frozen', 'available', 'lifetime', 'debt'] as const
const sources = ['usage', 'image', 'refund_reversal', 'unfreeze', 'transfer_balance', 'redeem_issue', 'admin_adjust']
const columns = computed(() => ['time', 'type', 'amount', 'unlock', 'reference'].map(key => ({ key, label: label(key) })))
interface Entry {
  id: number
  subsite_id: number
  source: string
  created_at: string
  amount: string
  frozen: boolean
  unlock_at: string | null
  request_id: string
  operation_id: string
  reason: string
  actor_id: number | null
  rebate_mode: string
  platform_percent: string | null
  settlement_id: number | null
}
type Wallet = Record<typeof metrics[number], string> & { entries: Entry[] | null; more: boolean }
const wallet = ref<Wallet>()
const siteId = ref(props.site?.id ?? 0)
const currentSite = computed(() => props.site ?? props.sites?.find(site => site.id === siteId.value))
const mode = ref(props.site?.rebate_mode ?? 'resale')
const source = ref('')
const start = ref('')
const end = ref('')
const amount = ref('')
const reason = ref('')
const account = ref<number | ''>('')
const groupName = ref('')
const receipt = ref('')
const error = ref('')
const frozen = ref(false)
const busy = ref(false)
const page = ref(1)
const action = ref(admin ? 'admin_adjust' : 'transfer_balance')
const refunds = ref<Record<number, string>>({})
const refund = ref<{ row: number; owner: number; settlement: number; operation: string } | null>(null)
let pending: { payload: string; id: string } | undefined
const validAmount = computed(() => /^-?\d{1,12}(\.\d{1,8})?$/.test(amount.value) && Number(amount.value) !== 0 &&
  (admin ? !!reason.value : Number(amount.value) > 0))

async function run(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await work() } catch (cause) {
    if (!isStepUpCancelled(cause)) error.value = extractTeamErrorMessage(cause, t('common.error'))
  } finally { busy.value = false }
}
function filters() {
  return {
    source: source.value, frozen: frozen.value,
    start: start.value ? new Date(start.value).toISOString() : undefined,
    end: end.value ? new Date(end.value).toISOString() : undefined,
  }
}
let applied = filters()
async function load(target: number, query = applied) {
  const path = admin ? '/admin/subsites/commissions' : `/my-sites/${siteId.value}/commissions`
  const params = { ...query, page: target, ...(admin ? { subsite_id: siteId.value } : {}) }
  const { data } = await apiClient.get<Wallet>(path, { params })
  wallet.value = data
  applied = query
  page.value = target
}
const search = () => run(() => load(1, filters()))
const navigate = (target: number) => run(() => load(target))
function selectSite() {
  wallet.value = undefined
  mode.value = currentSite.value?.rebate_mode ?? 'resale'
  account.value = amount.value = reason.value = receipt.value = ''
  refunds.value = {}
  refund.value = null
  page.value = 1
  void search()
}
function requestRefund(row: Entry) {
  const owner = currentSite.value?.owner_user_id
  const operation = refunds.value[row.id]
  if (!admin || !owner || row.subsite_id !== siteId.value || !row.settlement_id || !operation || operation.length < 8) return
  refund.value = { row: row.id, owner, settlement: row.settlement_id, operation }
}
const reverse = () => run(async () => {
  const target = refund.value
  if (!target) return
  refund.value = null
  await stepUp.run(() => reverseAgentUsage(target.owner, target.settlement, target.operation))
  delete refunds.value[target.row]
  receipt.value = label('done')
  await load(1)
})
const submit = () => run(async () => {
  if (!validAmount.value || !siteId.value || !wallet.value || (!admin && props.site?.status !== 'active')) return
  const body = { source: action.value, amount: amount.value, reason: reason.value }
  const payload = JSON.stringify([siteId.value, body])
  if (pending?.payload !== payload) pending = { payload, id: crypto.randomUUID() }
  const request = { ...body, operation_id: pending.id }
  const path = `${admin ? '/admin/subsites' : '/my-sites'}/${siteId.value}/commissions`
  const send = () => apiClient.post<{ code: string }>(path, request)
  const result = admin ? await stepUp.run(send) : await send()
  receipt.value = result.data.code || label('done')
  pending = undefined
  amount.value = reason.value = ''
  await load(1)
})
const upstream = () => run(async () => {
  if (currentSite.value?.status !== 'active') return
  if (admin) {
    const body = { rebate_mode: mode.value, account_id: mode.value === 'self' ? account.value || 0 : 0 }
    await stepUp.run(() => apiClient.put(`/admin/subsites/${siteId.value}/upstream`, body))
  } else {
    if (!groupName.value || !account.value || props.site?.rebate_mode !== 'self') return
    await apiClient.post(`/my-sites/${siteId.value}/upstream-groups`, { name: groupName.value, account_id: account.value })
  }
  account.value = groupName.value = ''
  receipt.value = label('done')
  emit('changed')
})
onMounted(search)
</script>
