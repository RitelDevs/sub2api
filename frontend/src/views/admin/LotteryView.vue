<template>
  <AppLayout :title="t('lottery.adminTitle')">
    <template #actions>
      <RefreshButton :label="t('lottery.refresh')" :spinning="loading" :disabled="loading || saving || historyLoading" @click="load" />
      <button type="button" class="btn btn-primary" @click="editPool()">
        <Icon name="plus" size="sm" />{{ t('lottery.addPool') }}
      </button>
    </template>
    <div class="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <section class="card card-tone-primary flex items-center justify-between gap-4 p-5 sm:p-7">
        <div class="min-w-0">
          <AppHeading id="lottery-enabled-label">{{ t('lottery.siteEnabled') }}</AppHeading>
          <p class="mt-1 text-sm">{{ t(!settingsLoaded ? 'lottery.loading' : enabled ? 'lottery.siteEnabledNote' : 'lottery.siteDisabledNote') }}</p>
        </div>
        <Toggle :model-value="enabled" :disabled="saving || loading || !settingsLoaded" aria-labelledby="lottery-enabled-label" @update:model-value="saveEnabled" />
      </section>
      <div v-if="error && !poolDialog && !prizeDialog && !deleteTarget" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-surface p-4">
        <span class="text-[var(--ritel-danger)]">{{ error }}</span>
        <button class="btn btn-secondary" :disabled="loading" @click="load">{{ t('common.retry') }}</button>
      </div>
      <SegmentedControl v-model="tab" :options="tabs.map(value => ({ value, label: t(`lottery.${value}`) }))" :label="t('lottery.adminTitle')" />
      <template v-if="tab === 'pools'">
        <div v-if="loading && !pools.length" class="flex justify-center py-10"><LoadingSpinner /></div>
        <EmptyState v-else-if="!pools.length && !error" :title="t('lottery.empty')" />
        <section v-for="pool in pools" :key="pool.id" class="card space-y-4 p-4 sm:p-6">
          <header class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <AppHeading>{{ pool.name }}</AppHeading>
              <p class="mt-1 text-sm text-ink-muted">{{ t(lotteryRuleKey(pool), lotteryRuleParams(pool)) }}</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <span class="badge" :class="pool.grant_enabled ? 'badge-success' : 'badge-gray'">{{ t(pool.grant_enabled ? 'lottery.grantEnabled' : 'lottery.grantStopped') }}</span>
                <span class="badge" :class="pool.draw_enabled ? 'badge-success' : 'badge-warning'">{{ t(pool.draw_enabled ? 'lottery.drawEnabled' : 'lottery.paused') }}</span>
              </div>
            </div>
            <div class="flex flex-wrap gap-1">
              <button class="btn btn-tonal" @click="editPrize(pool)"><Icon name="plus" size="sm" />{{ t('lottery.addPrize') }}</button>
              <button class="btn btn-ghost btn-icon" :title="t('lottery.editPool')" :aria-label="t('lottery.editPool')" @click="editPool(pool)"><Icon name="edit" /></button>
              <button class="btn btn-ghost btn-icon text-[var(--ritel-danger)]" :title="t('lottery.deletePool')" :aria-label="`${t('lottery.deletePool')}: ${pool.name}`" @click="requestDelete(pool)"><Icon name="trash" /></button>
            </div>
          </header>
          <ul v-if="pool.prizes.length" class="segmented" :aria-label="t('lottery.prizes')">
            <li v-for="prize in pool.prizes" :key="prize.id" class="grid items-center gap-2 px-4 py-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] lg:gap-5">
              <div class="min-w-0">
                <strong>{{ prize.name }}</strong>
                <p class="text-sm text-ink-muted">{{ reward(prize) }}</p>
              </div>
              <dl class="grid grid-cols-3 gap-2 tabular-nums">
                <div><dt class="text-xs text-ink-muted">{{ t('lottery.weight') }}</dt><dd>{{ prize.weight }}</dd></div>
                <div><dt class="text-xs text-ink-muted">{{ t('lottery.probability') }}</dt><dd>{{ percent(prize.probability) }}</dd></div>
                <div><dt class="text-xs text-ink-muted">{{ t('lottery.stock') }}</dt><dd>{{ prize.stock === -1 ? t('lottery.unlimited') : prize.stock }}</dd></div>
              </dl>
              <div class="flex flex-wrap items-center gap-1">
                <span class="badge mr-auto" :class="prize.available ? 'badge-success' : 'badge-gray'">{{ t(!prize.enabled ? 'common.disabled' : prize.available ? 'lottery.enabled' : 'lottery.unavailable') }}</span>
                <button class="btn btn-ghost btn-icon" :title="t('lottery.editPrize')" :aria-label="`${t('lottery.editPrize')}: ${prize.name}`" @click="editPrize(pool, prize)"><Icon name="edit" size="sm" /></button>
                <button class="btn btn-ghost btn-icon text-[var(--ritel-danger)]" :title="t('lottery.deletePrize')" :aria-label="`${t('lottery.deletePrize')}: ${prize.name}`" @click="requestDelete(pool, prize)"><Icon name="trash" size="sm" /></button>
              </div>
            </li>
          </ul>
          <EmptyState v-else :title="t('lottery.noPrizes')" />
        </section>
      </template>
      <template v-else>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="searchHistory">
          <label class="min-w-0 basis-full sm:basis-64"><span class="input-label">{{ t('lottery.pools') }}</span>
            <select v-model="filterPool" class="input">
              <option :value="0">{{ t('lottery.allPools') }}</option>
              <option v-for="pool in pools" :key="pool.id" :value="pool.id">{{ pool.name }}</option>
            </select>
          </label>
          <label class="min-w-0 flex-1 sm:max-w-48"><span class="input-label">{{ t('lottery.userID') }}</span><input v-model.number="filterUser" type="number" min="1" class="input" /></label>
          <button class="btn btn-secondary"><Icon name="search" size="sm" />{{ t('common.search') }}</button>
          <div ref="historyTools" class="ml-auto" />
        </form>
        <DataTable :key="tab" :columns="historyColumns" :data="historyRows" :toolbar-target="historyTools" :column-order-key="`table-columns:lottery-${tab}:v1`" :loading="historyLoading">
          <template #cell-time="{ row }">{{ date(row.created_at) }}</template>
          <template #cell-user="{ row }">
            <template v-if="tab === 'invitations'">
              <p>{{ t('lottery.inviter') }} #{{ row.inviter_id }}</p>
              <p class="text-sm text-ink-muted">{{ row.invitee_id ? `${t('lottery.invitee')} #${row.invitee_id}` : t('lottery.anonymousVisit') }}</p>
            </template>
            <template v-else>#{{ row.user_id }}</template>
          </template>
          <template #cell-pools="{ row }">{{ row.prize?.pool_name || poolName(row.pool_id) }}</template>
          <template #cell-reward="{ row }"><strong>{{ row.prize.name }}</strong><p class="whitespace-pre-wrap text-sm text-ink-muted">{{ reward(row.prize) }}</p></template>
          <template #cell-visitOrigin="{ row }"><p class="font-mono text-xs">{{ row.ip_address }}</p>{{ countryName(row.country) }}</template>
          <template #cell-progress="{ row }">{{ money(row.amount) }} USD</template>
          <template #cell-inviteStatus="{ row }">
            <span class="badge" :class="row.qualified ? 'badge-success' : 'badge-gray'">{{ t(row.qualified ? 'lottery.qualified' : 'lottery.pendingQualification') }}</span>
            <p class="mt-1 text-sm text-ink-muted">{{ t('lottery.awardStatus', { inviter: t(row.inviter_awarded ? 'lottery.issued' : 'lottery.notIssued'), invitee: t(row.invitee_awarded ? 'lottery.issued' : 'lottery.notIssued') }) }}</p>
          </template>
          <template #cell-source="{ row }">
            {{ t(`lottery.${row.action === 'draw' ? 'drawAction' : row.action}`) }}
            <p class="text-sm text-ink-muted">{{ t(`lottery.${row.source_type}Source`) }} #{{ row.source_id }}</p>
          </template>
          <template #cell-amount="{ row }">{{ money(row.amount) }}</template>
          <template #cell-delta="{ row }"><strong :class="row.ticket_delta > 0 ? 'text-[var(--ritel-leaf-deep)]' : row.ticket_delta < 0 ? 'text-[var(--ritel-danger)]' : ''">{{ row.ticket_delta > 0 ? '+' : '' }}{{ row.ticket_delta }}</strong></template>
          <template #empty><EmptyState v-if="!error" :title="t('lottery.noRecords')" /></template>
        </DataTable>
        <div
          v-if="total > 20"
          class="flex flex-wrap items-center justify-between gap-2 text-sm"
        >
          <button
            class="btn btn-secondary"
            :disabled="historyLoading || page <= 1"
            @click="changeHistoryPage(-1)"
          >
            {{ t('lottery.previous') }}</button
          ><span>{{ t('lottery.page', { page, total }) }}</span
          ><button
            class="btn btn-secondary"
            :disabled="historyLoading || page * 20 >= total"
            @click="changeHistoryPage(1)"
          >
            {{ t('lottery.next') }}
          </button>
        </div>
      </template>
      <BaseDialog
        :show="poolDialog"
        :title="t(poolID ? 'lottery.editPool' : 'lottery.addPool')"
        :show-close-button="!saving"
        @close="poolDialog = false"
      >
        <form
          id="lottery-pool-form"
          class="space-y-4"
          @submit.prevent="savePool"
        >
          <fieldset :disabled="saving" class="space-y-4">
            <label class="block"
              ><span class="input-label">{{ t('lottery.name') }}</span
              ><input
                v-model="poolForm.name"
                maxlength="100"
                required
                class="input mt-1" /></label
            ><label class="block"
              ><span class="input-label">{{ t('lottery.mode') }}</span
              ><select
                v-model="poolForm.mode"
                class="input mt-1"
                :disabled="locked"
              >
                <option value="single">{{ t('lottery.single') }}</option>
                <option value="cumulative">
                  {{ t('lottery.cumulative') }}
                </option>
                <option value="invite_visit">{{ t('lottery.invite_visit') }}</option>
                <option value="invite_signup">{{ t('lottery.invite_signup') }}</option>
                <option value="invite_recharge">{{ t('lottery.invite_recharge') }}</option>
              </select></label
            ><label v-if="!isInvitationPool(poolForm) || poolForm.mode === 'invite_recharge'" class="block"
              ><span class="input-label">{{ t('lottery.threshold') }}</span
              ><input
                v-model.number="poolForm.threshold"
                type="number"
                min="0.01"
                max="1000000000"
                step="0.00000001"
                required
                class="input mt-1"
                :disabled="locked"
            /></label>
            <template v-if="isInvitationPool(poolForm)">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label><span class="input-label">{{ t('lottery.rewardTo') }}</span><select v-model="inviteForm.reward_to" class="input mt-1" :disabled="locked" data-testid="invite-recipient"><option value="inviter">{{ t('lottery.inviterOnly') }}</option><option value="both">{{ t('lottery.both') }}</option></select></label>
                <label><span class="input-label">{{ t('lottery.inviteTickets') }}</span><input v-model.number="inviteForm.tickets" type="number" min="1" max="100" step="1" required :disabled="locked" class="input mt-1" /></label>
              </div>
              <p class="text-xs leading-5 text-ink-muted">{{ t('lottery.inviteOnce') }} <span v-if="poolForm.mode === 'invite_visit' && inviteForm.reward_to === 'both'">{{ t('lottery.visitRecipientNote') }}</span></p>
              <section class="space-y-4 rounded-[22px] bg-surface-2 p-4">
                <AppHeading as="h3" variant="subsection">{{ t('lottery.visitProtection') }}</AppHeading>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label><span class="input-label">{{ t('lottery.ipDailyLimit') }}</span><input v-model.number="inviteForm.ip_daily_limit" type="number" min="1" max="100" step="1" required class="input mt-1" data-testid="invite-ip-limit" /></label>
                  <label><span class="input-label">{{ t('lottery.inviterDailyLimit') }}</span><input v-model.number="inviteForm.daily_limit" type="number" min="1" max="1000" step="1" required class="input mt-1" /></label>
                </div>
                <p class="text-xs leading-5 text-ink-muted">{{ t('lottery.visitLimitNote') }}</p>
                <label class="block"><span class="input-label">{{ t('lottery.blockedIPs') }}</span><textarea v-model="blockedIPs" rows="3" class="input mt-1 font-mono text-xs" placeholder="203.0.113.8&#10;198.51.100.0/24&#10;2001:db8::/32" data-testid="invite-blocked-ips"></textarea></label>
                <label class="block"><span class="input-label">{{ t('lottery.blockedCountries') }}</span><input v-model="blockedCountries" class="input mt-1" placeholder="CN, US, JP" data-testid="invite-blocked-countries" /></label>
                <p v-if="countryLabels" class="break-words text-xs text-ink-muted">{{ countryLabels }}</p>
                <label class="flex items-start gap-2 text-sm"><input v-model="inviteForm.deny_unknown_country" type="checkbox" class="mt-1" data-testid="invite-deny-unknown" /><span>{{ t('lottery.denyUnknownCountry') }}</span></label>
                <p class="text-xs leading-5 text-ink-muted">{{ t('lottery.countryNote') }}</p>
              </section>
            </template>
            <p v-if="locked" class="text-xs text-[var(--ritel-orange-deep)]">
              {{ t('lottery.ruleLocked') }}
            </p>
            <label class="block"
              ><span class="input-label">{{ t('lottery.sort') }}</span
              ><input
                v-model.number="poolForm.sort_order"
                type="number"
                step="1"
                class="input mt-1"
            /></label>
            <div v-if="poolID" class="flex flex-wrap gap-5">
              <label class="flex items-center gap-2 text-sm"
                ><input v-model="poolForm.grant_enabled" type="checkbox" />{{
                  t('lottery.grantEnabled')
                }}</label
              ><label class="flex items-center gap-2 text-sm"
                ><input v-model="poolForm.draw_enabled" type="checkbox" />{{
                  t('lottery.drawEnabled')
                }}</label
              >
            </div>
          </fieldset>
          <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">
            {{ error }}
          </p>
        </form>
        <template #footer
          ><button
            class="btn btn-secondary"
            :disabled="saving"
            @click="poolDialog = false"
          >
            {{ t('lottery.cancel') }}</button
          ><button
            class="btn btn-primary"
            form="lottery-pool-form"
            type="submit"
            :disabled="saving"
          >
            {{ t('lottery.save') }}
          </button></template
        >
      </BaseDialog>
      <BaseDialog
        :show="prizeDialog"
        :title="t(prizeID ? 'lottery.editPrize' : 'lottery.addPrize')"
        :show-close-button="!saving"
        @close="prizeDialog = false"
      >
        <form
          id="lottery-prize-form"
          class="space-y-4"
          @submit.prevent="savePrize"
        >
          <fieldset :disabled="saving" class="space-y-4">
            <label class="block"
              ><span class="input-label">{{ t('lottery.name') }}</span
              ><input
                v-model="prizeForm.name"
                required
                maxlength="100"
                class="input mt-1" /></label
            ><label class="block"
              ><span class="input-label">{{ t('lottery.reward') }}</span
              ><select v-model="prizeForm.kind" class="input mt-1">
                <option value="balance">{{ t('lottery.balance') }}</option>
                <option value="subscription">
                  {{ t('lottery.subscription') }}
                </option>
                <option value="text">{{ t('lottery.text') }}</option>
              </select></label
            ><label v-if="prizeForm.kind === 'balance'" class="block"
              ><span class="input-label">{{ t('lottery.amount') }}</span
              ><input
                v-model.number="prizeForm.amount"
                type="number"
                min="0.00000001"
                max="1000000000"
                step="0.00000001"
                required
                class="input mt-1" /></label
            ><label v-else-if="prizeForm.kind === 'subscription'" class="block"
              ><span class="input-label">{{ t('lottery.plan') }}</span
              ><select v-model="prizeForm.plan_id" required class="input mt-1">
                <option :value="0" disabled>{{ t('lottery.plan') }}</option>
                <option
                  v-if="
                    oldPrize?.plan_id &&
                    !plans.some((p) => p.id === oldPrize?.plan_id)
                  "
                  :value="oldPrize.plan_id"
                >
                  {{ oldPrize.plan_name }}
                </option>
                <option v-for="plan in plans" :key="plan.id" :value="plan.id">
                  {{ plan.name }}
                </option></select
              ><span
                v-if="
                  oldPrize?.kind === 'subscription' &&
                  oldPrize.plan_id === prizeForm.plan_id
                "
                class="mt-1 block text-xs text-ink-muted"
                >{{
                  t('lottery.snapshot', {
                    plan: oldPrize.plan_name,
                    days: oldPrize.validity_days,
                  })
                }}</span
              ></label
            ><label v-else class="block"
              ><span class="input-label">{{ t('lottery.textContent') }}</span
              ><textarea
                v-model="prizeForm.text"
                required
                maxlength="4000"
                rows="4"
                class="input mt-1"
              ></textarea>
            </label>
            <div class="grid grid-cols-2 gap-4">
              <label
                ><span class="input-label">{{ t('lottery.weight') }}</span
                ><input
                  v-model.number="prizeForm.weight"
                  type="number"
                  min="1"
                  max="1000000"
                  step="1"
                  required
                  class="input mt-1" /></label
              ><label
                ><span class="input-label">{{ t('lottery.sort') }}</span
                ><input
                  v-model.number="prizeForm.sort_order"
                  type="number"
                  step="1"
                  class="input mt-1"
              /></label>
            </div>
            <label class="flex items-center gap-2 text-sm"
              ><input v-model="unlimited" type="checkbox" />{{
                t('lottery.unlimited')
              }}</label
            ><label v-if="!unlimited" class="block"
              ><span class="input-label">{{ t('lottery.stock') }}</span
              ><input
                v-model.number="prizeForm.stock"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                required
                class="input mt-1" /></label
            ><label class="flex items-center gap-2 text-sm"
              ><input v-model="prizeForm.enabled" type="checkbox" />{{
                t('lottery.enabled')
              }}</label
            >
          </fieldset>
          <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">
            {{ error }}
          </p>
        </form>
        <template #footer
          ><button
            class="btn btn-secondary"
            :disabled="saving"
            @click="prizeDialog = false"
          >
            {{ t('lottery.cancel') }}</button
          ><button
            class="btn btn-primary"
            form="lottery-prize-form"
            type="submit"
            :disabled="saving"
          >
            {{ t('lottery.save') }}
          </button></template
        >
      </BaseDialog>
      <BaseDialog :show="!!deleteTarget" :title="t(deleteTarget?.prize ? 'lottery.deletePrize' : 'lottery.deletePool')" width="narrow" :show-close-button="!saving" @close="!saving && (deleteTarget = null)">
        <p class="break-words font-semibold">{{ deleteTarget?.prize?.name || deleteTarget?.pool.name }}</p>
        <p class="mt-3 text-sm leading-relaxed text-ink-muted">{{ t(deleteTarget?.prize ? 'lottery.deletePrizeNote' : 'lottery.deletePoolNote') }}</p>
        <p v-if="error" role="alert" class="mt-3 text-sm text-[var(--ritel-danger)]">{{ error }}</p>
        <template #footer>
          <button class="btn btn-secondary" :disabled="saving" @click="deleteTarget = null">{{ t('lottery.cancel') }}</button>
          <button class="btn btn-danger" data-testid="confirm-lottery-delete" :disabled="saving" @click="confirmDelete"><Icon name="trash" size="sm" class="mr-2" />{{ t('lottery.confirmDelete') }}</button>
        </template>
      </BaseDialog>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useAppStore } from '@/stores/app'
import { useLotteryStore } from '@/stores/lottery'
import {
  adminLotteryAPI,
  type LotteryPool,
  type LotteryPrize,
  type LotteryDraw,
  type LotteryLedger,
  type LotteryInviteConfig,
  type LotteryInvitation,
  isInvitationPool, lotteryRuleKey, lotteryRuleParams,
  type PoolInput,
  type PrizeInput,
} from '@/api/lottery'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { SubscriptionPlan } from '@/types/payment'

const { t, te, locale } = useI18n()
const app = useAppStore()
const lottery = useLotteryStore()
const enabled = ref(false)
const settingsLoaded = ref(false)
const deleteTarget = ref<{ pool: LotteryPool; prize?: LotteryPrize } | null>(null)
const tabs = ['pools', 'records', 'ledger', 'invitations'] as const
const tab = ref<(typeof tabs)[number]>('pools')
const pools = ref<LotteryPool[]>([]),
  plans = ref<SubscriptionPlan[]>([])
const loading = ref(false),
  saving = ref(false),
  error = ref('')
const poolDialog = ref(false),
  prizeDialog = ref(false),
  locked = ref(false)
const poolID = ref<number | null>(null),
  prizeID = ref<number | null>(null),
  prizePoolID = ref(0)
const oldPrize = ref<LotteryPrize | null>(null)
const poolForm = reactive<PoolInput>({
  name: '',
  mode: 'single',
  threshold: 100,
  grant_enabled: false,
  draw_enabled: false,
  sort_order: 0,
})
const defaultInviteConfig = (): LotteryInviteConfig => ({ reward_to: 'inviter', tickets: 1, daily_limit: 10, ip_daily_limit: 1, blocked_ips: [], blocked_countries: [], deny_unknown_country: true })
const inviteForm = reactive(defaultInviteConfig())
const blockedIPs = ref(''), blockedCountries = ref('')
const splitRules = (value: string) => [...new Set(value.split(/[\s,;，；]+/).filter(Boolean))]
function countryName(code: string) {
  if (!code) return t('lottery.unknownCountry')
  try { return `${new Intl.DisplayNames([locale.value], { type: 'region' }).of(code)} (${code})` }
  catch { return code }
}
const countryLabels = computed(() => splitRules(blockedCountries.value).map(code => countryName(code.toUpperCase())).join(' · '))
const prizeForm = reactive<PrizeInput>({
  name: '',
  kind: 'balance',
  weight: 1,
  stock: -1,
  enabled: true,
  sort_order: 0,
  amount: 1,
  plan_id: 0,
  text: '',
})
const unlimited = computed({
  get: () => prizeForm.stock === -1,
  set: (value) => {
    prizeForm.stock = value ? -1 : 10
  },
})
const records = ref<LotteryDraw[]>([]),
  ledger = ref<LotteryLedger[]>([])
const invitations = ref<LotteryInvitation[]>([])
const page = ref(1),
  total = ref(0),
  filterPool = ref(0),
  filterUser = ref<number | ''>('')
let writeKey = '',
  writePayload = ''
const historyTools = ref<HTMLElement | null>(null)
const historyLoading = ref(false)
const historyColumns = computed(() => {
  const extra = tab.value === 'records' ? ['reward'] : tab.value === 'ledger'
    ? ['source', 'amount', 'delta'] : ['visitOrigin', 'progress', 'inviteStatus']
  return ['time', 'user', 'pools', ...extra].map(key => ({ key, label: t(`lottery.${key}`) }))
})
const historyRows = computed(() => tab.value === 'records' ? records.value : tab.value === 'ledger' ? ledger.value : invitations.value)
function reward(prize: LotteryPrize) {
  if (prize.kind === 'balance') return `${money(prize.amount)} USD`
  if (prize.kind === 'subscription') return t('lottery.snapshot', { plan: prize.plan_name, days: prize.validity_days })
  return prize.text
}
let historyGeneration = 0
const money = (n: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 8 }).format(n)
const percent = (n: number) =>
  new Intl.NumberFormat(locale.value, {
    style: 'percent',
    maximumFractionDigits: 4,
  }).format(n)
const date = (s: string) => formatTimestamp(s)
const poolName = (id: number) =>
  pools.value.find((p) => p.id === id)?.name || `#${id}`
function showError(e: unknown) {
  const err = e as { reason?: string; message?: string }
  const key = `lottery.errors.${err.reason}`
  error.value = te(key) ? t(key) : err.message || t('lottery.error')
}
function keyFor(input: unknown) {
  const serialized = JSON.stringify(input)
  if (!writeKey || writePayload !== serialized) {
    writeKey = crypto.randomUUID()
    writePayload = serialized
  }
  return writeKey
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const config = await adminLotteryAPI.settings()
    enabled.value = config.enabled
    settingsLoaded.value = true
    pools.value = await adminLotteryAPI.pools()
    if (tab.value !== 'pools') await loadHistory()
  } catch (e) {
    showError(e)
  } finally {
    loading.value = false
  }
}
async function saveEnabled(value: boolean) {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const config = await adminLotteryAPI.saveSettings(value, keyFor({ enabled: value }))
    enabled.value = config.enabled
    writeKey = ''
    if (app.cachedPublicSettings) app.cachedPublicSettings.lottery_enabled = config.enabled
    await app.fetchPublicSettings(true)
    await lottery.refresh(true)
  } catch (e) {
    showError(e)
  } finally {
    saving.value = false
  }
}
function requestDelete(pool: LotteryPool, prize?: LotteryPrize) {
  error.value = ''
  writeKey = ''
  deleteTarget.value = { pool, prize }
}
async function confirmDelete() {
  if (!deleteTarget.value || saving.value) return
  const { pool, prize } = deleteTarget.value
  saving.value = true
  error.value = ''
  try {
    const key = keyFor({ deletePool: pool.id, prize: prize?.id })
    if (prize) await adminLotteryAPI.deletePrize(pool.id, prize.id, key)
    else await adminLotteryAPI.deletePool(pool.id, key)
    deleteTarget.value = null
    await load()
    await lottery.refresh(true)
  } catch (e) {
    showError(e)
  } finally {
    saving.value = false
  }
}
async function loadHistory() {
  const generation = ++historyGeneration
  historyLoading.value = tab.value !== 'pools'
  error.value = ''
  records.value = []
  ledger.value = []
  invitations.value = []
  try {
    if (tab.value === 'records') {
      const r = await adminLotteryAPI.records(
        page.value,
        filterPool.value || undefined,
        filterUser.value || undefined,
      )
      if (generation === historyGeneration) {
        records.value = r.items
        total.value = r.total
      }
    } else if (tab.value === 'ledger') {
      const r = await adminLotteryAPI.ledger(
        page.value,
        filterPool.value || undefined,
        filterUser.value || undefined,
      )
      if (generation === historyGeneration) {
        ledger.value = r.items
        total.value = r.total
      }
    } else if (tab.value === 'invitations') {
      const r = await adminLotteryAPI.invitations(page.value, filterPool.value || undefined, filterUser.value || undefined)
      if (generation === historyGeneration) { invitations.value = r.items; total.value = r.total }
    }
  } catch (e) {
    if (generation === historyGeneration) showError(e)
  } finally {
    if (generation === historyGeneration) historyLoading.value = false
  }
}
function searchHistory() {
  page.value = 1
  void loadHistory()
}
function changeHistoryPage(delta: number) {
  page.value += delta
  void loadHistory()
}
function editPool(pool?: LotteryPool) {
  error.value = ''
  writeKey = ''
  poolID.value = pool?.id ?? null
  locked.value = !!pool?.rule_locked
  Object.assign(inviteForm, defaultInviteConfig(), pool?.invite_config)
  blockedIPs.value = (inviteForm.blocked_ips || []).join('\n')
  blockedCountries.value = (inviteForm.blocked_countries || []).join(', ')
  Object.assign(poolForm, {
    name: pool?.name ?? '',
    mode: pool?.mode ?? 'single',
    threshold: pool?.threshold ?? 100,
    grant_enabled: pool?.grant_enabled ?? false,
    draw_enabled: pool?.draw_enabled ?? false,
    sort_order: pool?.sort_order ?? 0,
  })
  poolDialog.value = true
}
async function editPrize(pool: LotteryPool, prize?: LotteryPrize) {
  error.value = ''
  writeKey = ''
  prizePoolID.value = pool.id
  prizeID.value = prize?.id ?? null
  oldPrize.value = prize ?? null
  Object.assign(prizeForm, {
    name: prize?.name ?? '',
    kind: prize?.kind ?? 'balance',
    weight: prize?.weight ?? 1,
    stock: prize?.stock ?? -1,
    enabled: prize?.enabled ?? true,
    sort_order: prize?.sort_order ?? 0,
    amount: prize?.amount ?? 1,
    plan_id: prize?.plan_id ?? 0,
    text: prize?.text ?? '',
    updated_at: prize?.updated_at,
  })
  prizeDialog.value = true
  try {
    plans.value = (await adminPaymentAPI.getPlans()).data.filter(
      (p) => p.for_sale,
    )
  } catch (e) {
    showError(e)
  }
}
async function savePool() {
  saving.value = true
  error.value = ''
  try {
    const input: PoolInput = { ...poolForm, invite_config: isInvitationPool(poolForm) ? { ...inviteForm, blocked_ips: splitRules(blockedIPs.value), blocked_countries: splitRules(blockedCountries.value).map(code => code.toUpperCase()) } : undefined }
    await adminLotteryAPI.savePool(
      poolID.value,
      input,
      keyFor({ id: poolID.value, ...input }),
    )
    poolDialog.value = false
    await load()
  } catch (e) {
    showError(e)
  } finally {
    saving.value = false
  }
}
async function savePrize() {
  saving.value = true
  error.value = ''
  try {
    await adminLotteryAPI.savePrize(
      prizePoolID.value,
      prizeID.value,
      { ...prizeForm },
      keyFor({ pool: prizePoolID.value, id: prizeID.value, ...prizeForm }),
    )
    prizeDialog.value = false
    await load()
  } catch (e) {
    showError(e)
  } finally {
    saving.value = false
  }
}
watch(tab, () => {
  page.value = 1
  total.value = 0
  void loadHistory()
})
onMounted(load)
</script>
