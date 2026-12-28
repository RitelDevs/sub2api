<template>
  <component :is="embedded ? 'div' : AppLayout">
    <div class="account-ops space-y-5">
      <SmartOpsNav v-if="!embedded" />
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" :aria-label="t('accountOps.pageSections')" :class="embedded ? 'flex flex-wrap gap-2' : 'button-group is-scrollable'">
          <button v-for="tab in tabs" :id="`ops-tab-${tab}`" :key="tab" type="button" role="tab" :class="{ chip: embedded }" :data-on="activeTab === tab" :aria-selected="activeTab === tab"
            :aria-controls="`ops-panel-${tab}`" :tabindex="activeTab === tab ? 0 : -1"
            :data-testid="`account-ops-tab-${tab}`" @click="selectTab(tab)"
            @keydown="tabKey($event, tab)">{{ t(tabLabels[tab]) }}</button>
        </div>
        <div v-if="notificationTab" class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-3 text-sm font-medium"><span id="account-ops-enabled-label">{{ t('accountOps.enabled') }}</span>
            <Toggle :model-value="enabledDraft" aria-labelledby="account-ops-enabled-label"
              :disabled="!remote || loading || mutating || globalSaving" class="disabled:cursor-wait disabled:opacity-50"
              data-testid="notifications-enabled" @update:model-value="toggleNotifications" />
          </div>
          <RefreshButton :label="t('qualityOps.refresh')" :spinning="loading" :disabled="loading || thresholdLoading || mutating || globalSaving" @click="refresh" />
        </div>
      </div>
      <div v-if="financeEnabled && (activeTab === 'settings' || activeTab === 'costs') && walletState !== 'ready' && (walletState === 'failed' || !thresholdReady)"
        class="flex flex-wrap items-center gap-3 text-sm" role="status">
        {{ t(walletState === 'failed' ? 'accountOps.desk.walletFailed' : 'accountOps.desk.walletLoading') }}
        <button v-if="walletState === 'failed'" class="btn btn-secondary" data-testid="retry-wallets" type="button" @click="retryWallets">{{ t('common.retry') }}</button>
      </div>
      <div v-if="panelError" role="alert" class="flex flex-wrap items-center justify-between gap-2 rounded-[18px] bg-surface-2 p-4 text-sm text-[var(--ritel-danger)]">
        <span class="min-w-0 break-words">{{ panelError }}</span>
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('common.retry') }}</button>
      </div>
      <div v-else-if="activeTab === 'settings' && !remote && loading" class="skeleton h-32" role="status" :aria-label="t('common.loading')" />
      <section v-if="activeTab === 'records'" id="ops-panel-records" role="tabpanel" aria-labelledby="ops-tab-records"
        class="overflow-hidden rounded-[26px] bg-surface-2">
        <div class="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 class="text-base font-semibold">{{ t('accountOps.recordsTab') }}</h2>
            <p class="mt-1 text-xs text-ink-muted">{{ t('accountOps.recordsOnceHint') }}</p>
          </div>
          <div class="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap"><input v-model="query" class="input col-span-2 text-sm sm:w-48" :placeholder="t('accountOps.search')"
              :aria-label="t('accountOps.search')" /><select v-model="kind" class="input min-w-0 max-w-full text-sm sm:w-auto"
              :aria-label="t('accountOps.alertTypes')">
              <option value="all">{{ t('accountOps.allTypes') }}</option>
              <option v-for="value in alertKinds" :key="value" :value="value">{{ t(`accountOps.${value}`) }}</option>
            </select><select v-model="phase" class="input min-w-0 max-w-full text-sm sm:w-auto" :aria-label="t('accountOps.eventPhase')">
              <option value="all">{{ t('accountOps.allPhases') }}</option>
              <option value="alert">{{ t('accountOps.phases.alert') }}</option>
              <option value="recovery">{{ t('accountOps.phases.recovery') }}</option>
            </select></div>
        </div>
        <p v-if="remote?.dropped_signals || remote?.storage_failures" role="alert" class="p-4 text-sm text-[var(--ritel-gold-deep)]">
          {{ t('accountOps.captureIssue') }}</p>
        <div class="overflow-x-auto" data-testid="account-events-scroll" :aria-busy="loading">
          <table v-if="filteredEvents.length" class="events-table w-full text-left text-sm">
            <thead class="bg-surface-2 text-xs text-ink-muted">
              <tr>
                <th class="px-5 py-3">{{ t('qualityOps.accounts') }}</th>
                <th class="px-4 py-3">{{ t('accountOps.eventPhase') }}</th>
                <th class="px-4 py-3">{{ t('accountOps.eventValue') }}</th>
                <th class="px-4 py-3">{{ t('accountOps.occurredAt') }}</th>
                <th class="px-5 py-3">{{ t('accountOps.mailStatus') }}</th>
                <th class="px-5 py-3">{{ t('accountOps.deliveryDetails') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="event in filteredEvents" :key="eventKey(event)" class="align-top"
                data-testid="notification-record">
                <td class="px-5 py-4">
                  <p class="font-medium">{{ event.group_name || event.account_name }}</p>
                  <p class="mt-1 text-xs text-ink-muted">#{{ event.account_id }} · {{ t(`accountOps.${event.kind}`) }}</p>
                </td>
                <td class="px-4 py-4"><span class="rounded-full px-2 py-1 text-xs"
                    :class="event.phase === 'recovery' ? 'badge-success' : 'badge-warning'">{{ t(event.phase ? `accountOps.phases.${event.phase}` : 'accountOps.failureSignal') }}</span>
                </td>
                <td class="px-4 py-4 text-xs"><template v-if="event.kind === 'balance_threshold'">{{ event.details?.balance }}
                    {{ event.details?.unit }}<span class="mt-1 block text-ink-muted">{{ t('accountOps.thresholdValue') }}
                      {{ event.details?.threshold }} {{ event.details?.unit }}</span></template><template
                    v-else-if="event.kind === 'quota_threshold'">{{ event.details?.used_percent }}% · {{ event.details?.window }}<span
                      class="mt-1 block text-ink-muted">{{ t('accountOps.thresholdValue') }}
                      {{ event.details?.threshold_percent }}%</span></template><template v-else>HTTP {{ event.http_status }}<span
                      class="mt-1 block text-ink-muted">{{ t(`accountOps.signals.${event.signal}`) }}</span></template></td>
                <td class="whitespace-nowrap px-4 py-4 text-xs text-ink-muted">{{ date(event.first_seen) }}</td>
                <td class="px-5 py-4">
                  <p class="whitespace-nowrap text-xs"
                    :class="event.state === 'failed' ? 'text-[var(--ritel-danger)]' : event.state === 'sent' ? 'text-[var(--ritel-leaf-deep)]' : 'text-ink-muted'">
                    {{ t(event.notification_enabled === false ? 'accountOps.policyRecord' : `accountOps.states.${event.state}`) }}</p>
                  <p v-if="event.state === 'failed'" class="mt-2 text-xs text-ink-muted">
                    {{ t(event.attempts < 3 ? 'accountOps.retryAt' : 'accountOps.retryStopped', { time: date(event.next_send_at) }) }}</p>
                </td>
                <td class="px-5 py-4"><AccountOpsDeliveryDetails :deliveries="event.deliveries" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="!filteredEvents.length && !listError" class="flex min-h-72 flex-col items-center justify-center gap-3 p-8 text-center text-ink-muted">
          <Icon name="bell" size="xl" />
          <p class="text-sm">{{ t(loading ? 'common.loading' : events.length ? 'accountOps.noMatchingRecords' : 'accountOps.empty') }}</p>
          <p class="max-w-lg text-xs leading-5">{{ t('accountOps.recordsEmptyHint') }}</p><button type="button"
            class="btn btn-secondary mt-1" @click="selectTab('settings')">{{ t('accountOps.settingsTab') }}</button>
        </div>
        <div class="flex items-center justify-between gap-3 px-5 py-3 text-xs text-ink-muted">
          <span>{{ t('accountOps.noRawErrors') }}</span><button v-if="hasMore" :disabled="loadingMore" class="text-[var(--ritel-primary)]"
            @click="more">{{ t(loadingMore ? 'common.loading' : 'qualityOps.loadMore') }}</button></div>
      </section>
      <section v-if="remote" v-show="activeTab === 'settings'" id="ops-panel-settings" role="tabpanel" aria-labelledby="ops-tab-settings"
        class="space-y-5">
        <AccountOpsRuleList ref="ruleList" :channel-view="embedded" :scoped="!!channelId || !!targetAccountId" :user-id="auth.user?.id" :accounts="scopedAccounts" :groups="accountGroups" :config="remote.config" :loading="thresholdLoading"
          :ready="thresholdReady" :error="thresholdError" :busy="mutating"
          @batch-edit="batchAccounts = $event" @edit-group="showGroupDialog = true" @toggle="toggleGroup" @refresh="loadAccounts()" @saved="acceptConfig">
          <template #actions><button type="button" class="btn btn-secondary" :disabled="thresholdLoading || mutating" data-testid="edit-account-groups" @click="showGroupDialog = true">{{ t('accountOps.manageGroups') }}</button></template>
          <template v-if="financeEnabled" #row-actions="{ group }">
            <div class="flex flex-wrap items-center gap-1">
              <a v-if="rechargeURL(group.id)" :href="rechargeURL(group.id)" target="_blank" rel="noopener noreferrer"
                class="btn btn-ghost btn-sm" data-testid="channel-recharge">{{ t('accountOps.desk.external') }}<Icon name="externalLink" size="sm" /></a>
              <button v-else type="button" class="btn btn-ghost btn-sm" :disabled="rechargeTargetsLoading"
                data-testid="channel-recharge" @click="loadRechargeTargets(group.id)">{{ t('accountOps.desk.reloadLink') }}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-testid="channel-recharge-record" :disabled="!rechargeRecordLocked && walletState !== 'ready'"
                @click="openRechargeRecord(group)">{{ t('accountOps.desk.register') }}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-testid="wallet-costs" @click="showCosts(group.id)">{{ t('accountOps.desk.history') }}</button>
            </div>
          </template>
          <template #global-settings>
            <AccountOpsGlobalSettings :config="remote.config" :disabled="mutating" @saving="globalSaving = $event" @saved="acceptConfig"
              @error="app.showError" />
          </template>
        </AccountOpsRuleList>
        <details :open="!remote.config.recipient && !remote.config.webhooks?.length" class="rounded-[26px] bg-surface-2"
          data-testid="account-ops-channels">
          <summary class="px-5 py-4 text-sm font-semibold">{{ t('accountOps.notificationChannels') }}<span class="ml-3 text-xs font-normal text-ink-muted">{{ remote.config.email_name || remote.config.recipient || t('accountOps.channelSummaryHint') }}</span></summary>
          <div class="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
            <div v-if="remote.config.recipient" class="rounded-[18px] p-4 bg-surface"
              data-testid="account-ops-email-channel">
              <div class="flex items-center justify-between"><span
                  class="min-w-0 truncate text-sm font-medium" :title="remote.config.email_name || t('accountOps.providers.email')">{{ remote.config.email_name || t('accountOps.providers.email') }}</span><span
                  class="text-xs text-ink-muted">{{ t(remote.config.recipient ? 'accountOps.channelConfigured' : 'accountOps.channelUnconfigured') }}</span>
              </div>
              <ul class="mt-2 space-y-1 text-xs text-ink-muted"><li v-for="recipient in emailRecipients" :key="recipient.toLowerCase()" class="break-all">{{ recipient }}</li></ul>
              <div class="mt-3 flex gap-4 text-xs"><button type="button" class="text-[var(--ritel-primary)]" data-testid="edit-email-channel"
                  @click="emailAddMode = false; showEmail = true">{{ t('common.edit') }}</button><button type="button" :disabled="mutating"
                  class="text-ink-muted hover:text-[var(--ritel-danger)] disabled:opacity-40" data-testid="delete-email-channel"
                  @click="removeEmail">{{ t('common.delete') }}</button></div>
            </div>
            <div v-for="(hook, index) in remote.config.webhooks" :key="hook.id"
              class="rounded-[18px] p-4 bg-surface">
              <div class="flex items-center justify-between gap-2"><span
                  class="min-w-0 truncate text-sm font-medium" :title="hook.name || `${t(`accountOps.providers.${hook.provider}`)} ${index + 1}`">{{ hook.name || `${t(`accountOps.providers.${hook.provider}`)} ${index + 1}` }}</span><span class="text-xs"
                  :class="hook.enabled ? 'text-[var(--ritel-leaf-deep)]' : 'text-ink-muted'">{{ t(hook.enabled ? 'accountOps.channelEnabled' : 'accountOps.channelDisabled') }}</span>
              </div>
              <p class="mt-2 text-xs text-ink-muted">
                {{ hook.name ? `${t(`accountOps.providers.${hook.provider}`)} · ` : '' }}{{ t(hook.url_configured ? 'accountOps.credentialSaved' : 'accountOps.channelUnconfigured') }}</p>
              <div class="mt-3 flex gap-4 text-xs"><button type="button" class="text-[var(--ritel-primary)]" :data-testid="`edit-webhook-${hook.id}`"
                  @click="editWebhook(hook)">{{ t('common.edit') }}</button><button type="button"
                  class="text-[var(--ritel-primary)] disabled:opacity-40" :disabled="!hook.url_configured || !!testingId"
                  :data-testid="`account-ops-webhook-test-${hook.id}`"
                  @click="testWebhook(hook.id)">{{ t(testingId === hook.id ? 'common.loading' : 'accountOps.testRobot') }}</button><button
                  type="button" class="text-ink-muted hover:text-[var(--ritel-danger)]" @click="removeWebhook(hook.id)">{{ t('common.delete') }}</button>
              </div>
            </div><button type="button"
              class="btn btn-tonal self-center p-4 text-sm disabled:opacity-40"
              :disabled="!canAddChannel" data-testid="account-ops-add-channel"
              @click="showAddChannel = true">{{ t('accountOps.addChannel') }}</button>
          </div>
        </details>

      </section>
      <template v-if="financeEnabled">
        <section v-if="visited.has('costs')" v-show="activeTab === 'costs'" id="ops-panel-costs" role="tabpanel" aria-labelledby="ops-tab-costs">
          <ChannelCostTable ref="channelCosts" :initial-channel="initialChannel" :active="activeTab === 'costs' && active"
            :wallets="wallets" :wallet-state="walletState" :receipt="showReceipt ? receipt : null" :locked="rechargeRecordLocked" :conflict="conflict" :pending-channel="rechargeGroup?.id"
            @inspect="inspect" @register="openRechargeRecord" @dismiss="showReceipt = false" @resolve="resolveConflict" />
        </section>
        <section v-if="visited.has('users')" v-show="activeTab === 'users'" id="ops-panel-users" role="tabpanel" aria-labelledby="ops-tab-users">
          <UserRechargeTable :active="activeTab === 'users' && active" :paused="!!selectedEntry" @inspect="inspect" />
        </section>
        <section v-if="visited.has('funds')" v-show="activeTab === 'funds'" id="ops-panel-funds" role="tabpanel" aria-labelledby="ops-tab-funds">
          <FundsLedgerPanel :active="activeTab === 'funds' && active" :revision="ledgerRevision" :receipt="receipt" @inspect="inspect" />
        </section>
        <RecordCheckDialog v-if="selectedEntry" :key="`check-${identity}`" :entry="selectedEntry" @close="closeInspection" />
        <ChannelRechargeDialog v-if="rechargeRecordOpen || rechargeRecordLocked" :key="identity" :show="rechargeRecordOpen && active" :channel="rechargeGroup" :wallets="wallets" :wallet-state="walletState" @retry-wallets="retryWallets"
          @close="closeRechargeRecord" @locked="rechargeRecordLocked = $event" @selected="rechargeGroup = $event" @saved="rechargeRecorded" @conflict="reviewConflict" />
        <DialogLoadError v-if="retry" @retry="retry" @close="selectedEntry ? closeInspection() : closeRechargeRecord()" />
      </template>
      <template v-if="remote && auth.user">
        <AccountOpsBatchRuleDialog :show="batchAccounts.length > 0" :accounts="batchAccounts" :config="remote.config" @close="batchAccounts = []"
          @saved="acceptBatchConfig" @error="app.showError" />
        <AccountOpsAddChannelDialog :show="showAddChannel" :email-count="emailRecipients.length"
          :webhook-count="remote.config.webhooks?.length ?? 0" :encryption-configured="remote.encryption_key_configured === true"
          @close="showAddChannel = false" @select="addChannel" />
        <AccountOpsWebhookDialog :show="showWebhook" :hook="editingHook" :encryption-configured="remote.encryption_key_configured === true"
          :testing-id="testingId" @close="showWebhook = false" @saved="acceptConfig" @error="app.showError" @test="testWebhook" />
        <AccountOpsEmailDialog :user-id="auth.user?.id" :show="showEmail" :add-recipients="emailAddMode" :config="remote.config" :smtp-configured="remote.smtp_configured"
          @close="showEmail = false" @saved="acceptConfig" @error="app.showError" />
        <AccountOpsGroupDialog :show="showGroupDialog" :groups="accountGroups" :accounts="scopedAccounts"
          @close="showGroupDialog = false" @saved="acceptGroupConfig" @error="app.showError" />
      </template>
    </div>
  </component>
</template>
<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useAccountOpsStore } from '@/stores/accountOps'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppLayout from '@/components/layout/AppLayout.vue'
import FundsLedgerPanel from '@/components/admin/operations/FundsLedgerPanel.vue'
import UserRechargeTable from '@/components/admin/operations/UserRechargeTable.vue'
import ChannelCostTable from '@/components/admin/operations/ChannelCostTable.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import type { Entry, Wallet, WalletState } from '@/components/admin/operations/reconciliation'
import { channelRuleGroups } from '@/components/admin/operations/channelRuleGroups'
import { channelRechargeLink } from '@/components/admin/operations/channelRechargeLink'
import { listChannelRechargeTargets, type ChannelCostRecord } from '@/api/admin/channelCostRecords'
import SmartOpsNav from '@/components/admin/operations/SmartOpsNav.vue'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import AccountOpsRuleList from '@/components/admin/operations/AccountOpsRuleList.vue'
import AccountOpsBatchRuleDialog from '@/components/admin/operations/AccountOpsBatchRuleDialog.vue'
import AccountOpsDeliveryDetails from '@/components/admin/operations/AccountOpsDeliveryDetails.vue'
import AccountOpsWebhookDialog from '@/components/admin/operations/AccountOpsWebhookDialog.vue'
import AccountOpsEmailDialog from '@/components/admin/operations/AccountOpsEmailDialog.vue'
import AccountOpsAddChannelDialog from '@/components/admin/operations/AccountOpsAddChannelDialog.vue'
import AccountOpsGlobalSettings from '@/components/admin/operations/AccountOpsGlobalSettings.vue'
import AccountOpsGroupDialog from '@/components/admin/operations/AccountOpsGroupDialog.vue'
import { getAccountOpsSettings, saveAccountOpsNotificationSettings, getAccountOpsEvents, getAccountOpsThresholdAccounts, getAccountOpsThresholdGroups, testAccountOpsWebhook, saveAccountOpsRuleGroups, deleteAccountOpsWebhook } from '@/api/admin/accountOps'
import type { AccountOpsConfig, AccountOpsEvent, AccountOpsThresholdAccount, AccountOpsWebhook, AccountOpsGroup, AccountOpsRuleBatchGroup } from '@/api/admin/accountOps'
import { readProfitChannelAccountIDs } from '@/api/admin/profitOperations'
import { extractApiErrorMessage } from '@/utils/apiError'
import { accountOpsRecipients, MAX_ACCOUNT_OPS_RECIPIENTS } from '@/utils/accountOpsRecipients'
const props = withDefaults(defineProps<{ embedded?: boolean; active?: boolean; channelId?: number; accountId?: number }>(), {active:true})
const { t } = useI18n(), route = useRoute(), auth = useAuthStore(), app = useAppStore()
const { remote, events, hasMore } = storeToRefs(useAccountOpsStore())
const identity = computed(() => auth.user ? `${auth.user.id}:${auth.user.role}` : '')
const financeEnabled = computed(() => props.embedded && auth.user?.role === 'admin')
const tabLabels = {
  settings: 'accountOps.settingsTab', records: 'accountOps.recordsTab', costs: 'profitOps.costRecords.title',
  users: 'accountOps.desk.income', funds: 'accountOps.desk.ledger',
}
type AccountOpsTab = keyof typeof tabLabels
const tabs = computed<AccountOpsTab[]>(() => financeEnabled.value ? ['settings', 'records', 'costs', 'users', 'funds'] : ['settings', 'records'])
const activeTab = ref<AccountOpsTab>('settings')
const visited = ref(new Set<AccountOpsTab>())
const notificationTab = computed(() => activeTab.value === 'settings' || activeTab.value === 'records')
const loading = ref(false), loadingMore = ref(false), mutating = ref(false), listError = ref('')
const configError = ref('')
const panelError = computed(() => activeTab.value === 'settings' ? configError.value : activeTab.value === 'records' ? listError.value : '')
const thresholdAccounts = ref<AccountOpsThresholdAccount[]>([]), thresholdLoading = ref(false), thresholdReady = ref(false), thresholdError = ref('')
const accountGroups = ref<AccountOpsGroup[]>([]), showGroupDialog = ref(false)
const channelCosts = ref<InstanceType<typeof ChannelCostTable> | null>(null)
const initialChannel = ref('')
const receipt = ref<ChannelCostRecord | null>(null)
const showReceipt = ref(false)
const ledgerRevision = ref(0)
const conflict = ref(false)
const selectedEntry = ref<Entry | null>(null)
const { lazy, retry } = useTaskDialogs()
const RecordCheckDialog = lazy(() => import('@/components/admin/operations/RecordCheckDialog.vue'))
const ChannelRechargeDialog = lazy(() => import('@/components/admin/operations/ChannelRechargeDialog.vue'))
const rechargeGroup = ref<Wallet | null>(null)
const rechargeRecordOpen = ref(false)
const rechargeRecordLocked = ref(false)
const rechargeTargets = ref(new Map<string, string>())
const rechargeTargetsLoading = ref(false)
const rechargeURL = (id: string) => rechargeTargets.value.get(id)
let rechargeController: AbortController | undefined

async function loadRechargeTargets(retryId?: string) {
  rechargeController?.abort()
  rechargeTargets.value.clear()
  rechargeTargetsLoading.value = false
  if (!financeEnabled.value || !props.active || !accountGroups.value.some(group => group.provider_id)) return
  const controller = new AbortController()
  rechargeController = controller
  rechargeTargetsLoading.value = true
  try {
    const targets = await listChannelRechargeTargets(controller.signal)
    if (!controller.signal.aborted) rechargeTargets.value = new Map(targets.map(item => [item.id, channelRechargeLink(item)]))
  } catch {
    // The wallet row remains usable for recording a payment or retrying the link.
  } finally {
    if (!controller.signal.aborted) {
      rechargeTargetsLoading.value = false
      if (retryId && rechargeURL(retryId)) app.showSuccess(t('profitOps.costRecords.rechargeReloaded'))
      else if (retryId) app.showError(t('profitOps.costRecords.rechargeUnavailable'))
    }
  }
}
watch(() => financeEnabled.value && props.active && JSON.stringify(accountGroups.value.map(g => [g.id, g.provider_id, g.name])),
  () => void loadRechargeTargets())
function inspect(entry: Entry) {
  if (financeEnabled.value && props.active && !selectedEntry.value) selectedEntry.value = entry
}
function closeInspection() {
  retry.value = undefined
  selectedEntry.value = null
}
watch(() => props.active, active => { if (!active && selectedEntry.value) closeInspection() })
function openRechargeRecord(group?: Wallet) {
  if (!financeEnabled.value || !props.active || rechargeRecordOpen.value) return
  if (conflict.value && rechargeGroup.value) return void showCosts(rechargeGroup.value.id)
  if (rechargeRecordLocked.value) {
    if (group && rechargeGroup.value?.id !== group.id) app.showError(t('profitOps.costRecords.pendingOther'))
  } else {
    if (walletState.value !== 'ready') return
    rechargeGroup.value = group ? { id: group.id, name: group.name, provider_id: group.provider_id } : null
  }
  rechargeRecordOpen.value = true
}
function closeRechargeRecord() {
  retry.value = undefined
  rechargeRecordOpen.value = false
  if (!rechargeRecordLocked.value) rechargeGroup.value = null
}
async function showCosts(id: string) {
  if (!financeEnabled.value) return
  const owner = identity.value
  initialChannel.value = id
  const table = channelCosts.value
  selectTab('costs')
  await nextTick()
  if (!alive || identity.value !== owner || !financeEnabled.value || activeTab.value !== 'costs' || initialChannel.value !== id) return
  document.getElementById('ops-tab-costs')?.focus()
  if (table && table === channelCosts.value) void table.showChannel(id)
}
function reviewConflict() {
  if (!rechargeGroup.value) return
  conflict.value = true
  closeRechargeRecord()
  void showCosts(rechargeGroup.value.id)
}
function resolveConflict() {
  if (!conflict.value) return
  conflict.value = rechargeRecordLocked.value = false
  closeRechargeRecord()
}
function rechargeRecorded(record: ChannelCostRecord) {
  if (!financeEnabled.value || rechargeGroup.value?.id !== record.channel_id) return
  rechargeRecordLocked.value = false
  closeRechargeRecord()
  receipt.value = record
  showReceipt.value = true
  ledgerRevision.value++
  if (activeTab.value === 'costs') void channelCosts.value?.refresh()
  else void showCosts(record.channel_id)
  app.showSuccess(t('accountOps.desk.saved'))
}
const enabledDraft = ref(false), globalSaving = ref(false), showAddChannel = ref(false)
const emailAddMode = ref(false)
const emailRecipients = computed(() => accountOpsRecipients(remote.value?.config.recipient ?? ''))
const canAddChannel = computed(() => !!remote.value && (emailRecipients.value.length < MAX_ACCOUNT_OPS_RECIPIENTS || ((remote.value.config.webhooks?.length ?? 0) < 5 && remote.value.encryption_key_configured === true)))
watch(() => remote.value?.config.enabled, enabled => { enabledDraft.value = enabled ?? false }, { immediate: true })
const ruleList = ref<InstanceType<typeof AccountOpsRuleList> | null>(null)
const batchAccounts = ref<AccountOpsThresholdAccount[]>([])
watch(thresholdAccounts, accounts => {
  if (!batchAccounts.value.length) return
  const selected = new Set(batchAccounts.value.map(account => account.account_id))
  batchAccounts.value = accounts.filter(account => selected.has(account.account_id))
})
const memberIds = ref<Set<number>>(new Set())
const membershipState = ref<WalletState>('ready')
let membershipVersion = 0
async function loadMembership() {
  const sequence = ++membershipVersion
  memberIds.value = new Set()
  if (!props.channelId) { membershipState.value = 'ready'; return }
  membershipState.value = 'loading'
  try {
    const ids = await readProfitChannelAccountIDs(props.channelId)
    if (sequence === membershipVersion) {
      memberIds.value = new Set(ids)
      membershipState.value = 'ready'
    }
  } catch (e) {
    if (sequence === membershipVersion) {
      membershipState.value = 'failed'
      app.showError(message(e))
    }
  }
}
watch([() => props.channelId, thresholdAccounts], loadMembership, { immediate: true })
const routeAccountId = computed(() => {
  const raw = Number(Array.isArray(route.query.account_id) ? route.query.account_id[0] : route.query.account_id)
  return Number.isInteger(raw) && raw > 0 ? raw : undefined
})
const targetAccountId = computed(() => props.accountId ?? routeAccountId.value)
const inScope=(id:number)=>targetAccountId.value ? id===targetAccountId.value : (!props.channelId||memberIds.value.has(id))
const scopedAccounts=computed(()=>thresholdAccounts.value.filter(a=>inScope(a.account_id)))
const walletState = computed<WalletState>(() => {
  if (thresholdLoading.value || membershipState.value === 'loading' || (loading.value && !remote.value)) return 'loading'
  return thresholdReady.value && remote.value && !thresholdError.value && membershipState.value === 'ready' ? 'ready' : 'failed'
})
function retryWallets() {
  if (!financeEnabled.value || !props.active || walletState.value !== 'failed') return
  if (!remote.value) void load()
  if (!thresholdReady.value || thresholdError.value) void loadAccounts()
  else if (membershipState.value === 'failed') void loadMembership()
}
const wallets = computed(() => financeEnabled.value && remote.value && thresholdReady.value
  ? channelRuleGroups(accountGroups.value.filter(group => group.mode === 'manual'), scopedAccounts.value, 'wallets', !!props.channelId || !!targetAccountId.value)
  : [])
const scopedThresholdAccounts = scopedAccounts
const query = ref(''), kind = ref('all'), phase = ref('all'), alertKinds = ['balance_threshold','quota_threshold','balance_low','weekly_quota']
const editingHook = ref<AccountOpsWebhook|null>(null), showWebhook = ref(false), showEmail = ref(false), testingId = ref<string|null>(null)
let version = 0, accountsVersion = 0, testSequence = 0, mutationSequence = 0, paginationSequence = 0, alive = true, timer: ReturnType<typeof setInterval>|null = null
const normalize = (c: AccountOpsConfig): AccountOpsConfig => ({ enabled:c.enabled, recipient:c.recipient,email_name:c.email_name ?? '', balance_low:c.balance_low, balance_low_disabled_account_ids:[...(c.balance_low_disabled_account_ids ?? [])], weekly_quota:c.weekly_quota, cooldown_minutes:c.cooldown_minutes, webhooks:(c.webhooks??[]).map(h=>({id:h.id,name:h.name,provider:h.provider,enabled:h.enabled,url_configured:h.url_configured===true,secret_configured:h.secret_configured===true,message_template:h.message_template})), groups:(c.groups??[]).map(g=>({id:g.id,name:g.name,...(g.provider_id ? {provider_id:g.provider_id} : {}),provider:g.provider,site:g.site,account_ids:g.account_ids ? [...g.account_ids] : []})), balance_thresholds:(c.balance_thresholds??[]).map(r=>({...r,notify_alert:r.notify_alert??true,notify_recovery:r.notify_recovery??true})), quota_thresholds:(c.quota_thresholds??[]).map(r=>({...r,notify_alert:r.notify_alert??true,notify_recovery:r.notify_recovery??true})) })
const eventKey = (e: AccountOpsEvent) => e.id ?? `${e.account_id}:${e.kind}:${e.phase??'legacy'}:${e.first_seen}`
const filteredEvents = computed(()=>events.value.filter(e=>inScope(e.account_id)&&(kind.value==='all'||kind.value===e.kind)&&(phase.value==='all'||phase.value===(e.phase??'alert'))&&`${e.group_name || ''} ${e.account_name} ${e.account_id}`.toLowerCase().includes(query.value.toLowerCase().trim())))
const date = (value: string) => formatTimestamp(value) || '—'
const message = (e: unknown) => extractApiErrorMessage(e,t('accountOps.saveFailed'))
async function loadEventsRange(previousCount: number, current: number) {
  const first = await getAccountOpsEvents(0)
  if (!alive || current !== version) return
  let merged = new Map(first.items.map(item => [eventKey(item), item]))
  let moreAvailable = first.has_more
  while (moreAvailable && merged.size < previousCount) {
    const next = await getAccountOpsEvents(merged.size)
    if (!alive || current !== version) return
    if (!next.items.length) { moreAvailable = next.has_more; break }
    const before = merged.size
    for (const item of next.items) merged.set(eventKey(item), item)
    if (merged.size === before) { moreAvailable = false; break }
    moreAvailable = next.has_more
  }
  events.value = [...merged.values()]
  hasMore.value = moreAvailable
  listError.value = ''
}
async function load() {
  if (!auth.user || mutating.value || globalSaving.value) return
  const current=++version, previousCount=events.value.length;loading.value=true
  await Promise.allSettled([
    getAccountOpsSettings().then(settings => {
      if (!alive || current !== version) return
      configError.value = ''
      remote.value = { ...settings, config: normalize(settings.config) }
    }).catch(error => {
      if (alive && current === version) configError.value = message(error)
    }),
    loadEventsRange(previousCount, current).catch(e=>{if(alive&&current===version){listError.value=message(e);app.showError(listError.value)}})
  ])
  if(alive&&current===version)loading.value=false
}
async function refresh() {
  if (mutating.value || globalSaving.value) return
  await Promise.all([load(), ...(activeTab.value === 'settings' ? [loadAccounts()] : [])])
}
async function loadAccounts(background = false) {
  if (!auth.user || (background && thresholdLoading.value)) return
  const current=++accountsVersion;thresholdLoading.value=true
  const reads = [getAccountOpsThresholdAccounts(), getAccountOpsThresholdGroups()] as const
  try{const [a, g] = await Promise.all(reads);if(alive&&current===accountsVersion){thresholdAccounts.value=a;accountGroups.value=g;thresholdReady.value=true;thresholdError.value=''}}
  catch (error) {
    if (alive && current === accountsVersion) {
      thresholdError.value = message(error)
      if (!background) app.showError(thresholdError.value)
    }
  }
  finally {
    // Report the first failure immediately, but keep the poll occupied until
    // both reads finish: Promise.all does not cancel its remaining request.
    await Promise.allSettled(reads)
    if (alive && current === accountsVersion) thresholdLoading.value = false
  }
}
function selectTab(tab: AccountOpsTab) {
  if (!tabs.value.includes(tab)) return
  activeTab.value = tab
  visited.value.add(tab)
  if (tab === 'settings' && !thresholdReady.value && !thresholdLoading.value) void loadAccounts()
}
function tabKey(event: KeyboardEvent, tab: AccountOpsTab) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const choices = tabs.value
  const offset = event.key === 'ArrowRight' ? 1 : -1
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1
    : (choices.indexOf(tab) + offset + choices.length) % choices.length
  selectTab(choices[index]!)
  document.getElementById(`ops-tab-${choices[index]}`)?.focus()
}
function acceptConfig(config: AccountOpsConfig){if(!alive||!auth.user||!remote.value)return;version++;loading.value=false;remote.value={...remote.value,config:normalize(config)};app.showSuccess(t('accountOps.settingsSaved'))}
function acceptGroupConfig(config: AccountOpsConfig) {
  if (!alive || !auth.user) return
  // Publish the committed membership before allowing another editing session.
  // Invalidate both pending account polls and previous post-save group reads.
  accountsVersion++
  thresholdLoading.value = false
  accountGroups.value = (config.groups ?? []).map(group => ({
    id: group.id, name: group.name, default_name: group.name, provider_id: group.provider_id,
    provider: group.provider || 'manual', site: group.site || '', mode: 'manual',
    account_ids: [...(group.account_ids ?? [])],
  }))
  showGroupDialog.value = false
  acceptConfig(config)
  void loadGroups()
}
async function loadGroups() {
  const current = ++accountsVersion
  try {
    const groups = await getAccountOpsThresholdGroups()
    if (alive && current === accountsVersion) accountGroups.value = groups
  } catch (e) {
    if (alive && current === accountsVersion) app.showError(message(e))
  }
}
function acceptBatchConfig(config: AccountOpsConfig){acceptConfig(config);ruleList.value?.clearSelection()}
function editWebhook(hook:AccountOpsWebhook|null){editingHook.value=hook;showWebhook.value=true}
function addChannel(provider: 'email'|'webhook') {
  if (!remote.value) return
  if (provider === 'email') {
    if (emailRecipients.value.length >= MAX_ACCOUNT_OPS_RECIPIENTS) return
    emailAddMode.value = true
    showEmail.value = true
  } else {
    if (remote.value.encryption_key_configured !== true || (remote.value.config.webhooks?.length ?? 0) >= 5) return
    editWebhook(null)
  }
  showAddChannel.value = false
}
async function removeEmail(){await mutate(()=>saveAccountOpsNotificationSettings({recipient:'',email_name:''}))}
async function mutate(action:()=>Promise<AccountOpsConfig>){if(mutating.value)return;const current=++mutationSequence;mutating.value=true;try{const c=await action();if(alive&&current===mutationSequence)acceptConfig(c)}catch(e){if(alive&&current===mutationSequence)app.showError(message(e))}finally{if(alive&&current===mutationSequence)mutating.value=false}}
async function toggleNotifications(enabled: boolean) {
  enabledDraft.value = enabled
  await mutate(() => saveAccountOpsNotificationSettings({ enabled: enabledDraft.value }))
  enabledDraft.value = remote.value?.config.enabled ?? false
}
async function toggleGroup(_group:AccountOpsGroup, accounts:AccountOpsThresholdAccount[], enabled:boolean){
  if (!remote.value) return
  const groups: AccountOpsRuleBatchGroup[] = []
  const apiKeys = accounts.filter(account => account.type === 'apikey')
  const oauth = accounts.filter(account => account.type === 'oauth')
  if (apiKeys.length) groups.push({ account_ids: apiKeys.map(account => account.account_id), rule: { metric: 'balance' as const, enabled, enabled_only: true } })
  if (oauth.length) groups.push({ account_ids: oauth.map(account => account.account_id), rule: { metric: 'quota' as const, enabled, enabled_only: true } })
  if (groups.length) await mutate(() => saveAccountOpsRuleGroups(groups))
}
async function removeWebhook(id:string){await mutate(()=>deleteAccountOpsWebhook(id))}
async function testWebhook(id:string){if(testingId.value)return;const current=++testSequence;testingId.value=id;try{await testAccountOpsWebhook(id);if(alive&&current===testSequence)app.showSuccess(t('accountOps.testSuccess'))}catch(e){if(alive&&current===testSequence)app.showError(message(e))}finally{if(alive&&current===testSequence)testingId.value=null}}
async function more(){if(loadingMore.value||loading.value)return;const current=version, sequence=++paginationSequence;loadingMore.value=true;listError.value='';try{const p=await getAccountOpsEvents(events.value.length);if(alive&&current===version){const merged=new Map([...events.value,...p.items].map(e=>[eventKey(e),e]));events.value=[...merged.values()];hasMore.value=p.has_more}}catch(e){if(alive&&current===version){listError.value=message(e);app.showError(listError.value)}}finally{if(alive&&sequence===paginationSequence)loadingMore.value=false}}
watch([identity, () => props.embedded], () => {
  rechargeController?.abort()
  rechargeTargetsLoading.value = rechargeRecordLocked.value = false
  rechargeTargets.value.clear()
  conflict.value = false
  receipt.value = null
  showReceipt.value = false
  initialChannel.value = ''
  closeInspection()
  closeRechargeRecord()
  activeTab.value = 'settings'
  visited.value.clear()
}, { flush: 'sync' })
watch(identity, () => {
  version++; accountsVersion++; testSequence++; mutationSequence++; paginationSequence++
  loading.value = loadingMore.value = mutating.value = thresholdLoading.value = false
  listError.value = configError.value = thresholdError.value = ''
  thresholdAccounts.value = []; accountGroups.value = []; thresholdReady.value = false
  showWebhook.value = showEmail.value = showAddChannel.value = showGroupDialog.value = false
  testingId.value = null
  enabledDraft.value = globalSaving.value = false
  batchAccounts.value = []
}, { flush: 'sync' })
onMounted(() => {
  void load()
  void loadAccounts()
  timer = setInterval(() => {
    if (!props.active || !notificationTab.value || document.visibilityState !== 'visible' || loadingMore.value || mutating.value || globalSaving.value) return
    void load()
    if (activeTab.value === 'settings') void loadAccounts(true)
  }, 30000)
})
onBeforeUnmount(()=>{membershipVersion++;rechargeController?.abort();alive=false;version++;accountsVersion++;testSequence++;mutationSequence++;paginationSequence++;if(timer)clearInterval(timer)})
defineExpose({ filteredEvents, scopedThresholdAccounts, listError, events, hasMore, loadingMore, load, more, acceptConfig, remote })
</script>

<style scoped>
.events-table tbody { background: var(--ritel-surface); }
@media (max-width: 960px) {
  .events-table, .events-table tbody { display: block; background: transparent; }
  .events-table thead { @apply sr-only; }
  .events-table tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 12px; margin: 4px 12px; padding: 16px; border-radius: 18px; background: var(--ritel-surface); }
  .events-table td { min-width: 0; padding: 0; white-space: normal; overflow-wrap: anywhere; }
  .events-table td:nth-child(even) { text-align: right; }
  .events-table td:nth-child(n+5) { grid-column: 1 / -1; text-align: left; }
  .account-ops details button { min-height: 44px; }
}
</style>
