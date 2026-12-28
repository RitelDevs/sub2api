<template>
  <TablePageLayout class="min-w-0" data-testid="channel-cost-table">
    <template #actions>
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <AppHeading>{{ t('accountOps.desk.outgoing') }}</AppHeading>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.channelCostRecords" :user-id="auth.user?.id" />
          <span class="text-sm text-ink-muted">{{ timezone }}</span>
        </div>
        <button v-if="!conflict && (locked || wallets.length)" class="btn btn-primary" type="button" data-testid="add-cost"
          :disabled="!locked && (walletState !== 'ready' || (!!channelId && !wallet))" @click="emit('register', locked ? undefined : wallet)">
          {{ t(locked ? 'accountOps.desk.resume' : 'accountOps.desk.register') }}
        </button>
      </header>
      <div v-if="receipt" role="status" data-testid="cost-receipt" class="mt-3 flex flex-wrap items-center gap-3 rounded-[26px] bg-surface-2 px-5 py-3">
        <StatusBadge status="success" :label="t('accountOps.desk.saved')" />
        <span class="min-w-0 font-medium [overflow-wrap:anywhere]">{{ receipt.channel_name }} · {{ receipt.amount }} {{ receipt.currency }}</span>
        <time :datetime="receipt.recharged_at">{{ formatTimestamp(receipt.recharged_at) }}</time>
        <button class="btn btn-tonal ml-auto" type="button" @click="emit('inspect', { row: receipt, ledger: false })">{{ t('accountOps.desk.check') }}</button>
        <button class="btn btn-ghost" type="button" @click="emit('dismiss')">{{ t('common.close') }}</button>
      </div>
      <div v-if="conflict" role="alert" class="mt-3 flex flex-wrap items-center gap-3 text-sm">
        {{ t('accountOps.desk.conflict') }}
        <button v-if="pendingChannel !== channelId || method" class="btn btn-secondary" type="button" @click="showChannel(pendingChannel || '')">{{ t('accountOps.desk.history') }}</button>
        <button v-else class="btn btn-secondary" type="button" :disabled="loading || error || !result" data-testid="resolve-conflict" @click="emit('resolve')">{{ t('accountOps.desk.reviewed') }}</button>
      </div>
    </template>
    <template #filters>
      <FilterBar @submit="filter">
        <select v-model="channelId" class="input" :aria-label="t('profitOps.costRecords.channel')" data-testid="cost-filter-channel" @change="filter">
          <option value="">{{ t('profitOps.costRecords.allChannels') }}</option>
          <option v-if="channelId && !channels.some(channel => channel.id === channelId)" :value="channelId">{{ wallet?.name || (receipt?.channel_id === channelId && receipt.channel_name) || t('accountOps.desk.missingWallet') }}</option>
          <option v-for="channel in channels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
        </select>
        <select v-model="method" class="input" :aria-label="t('profitOps.costRecords.method')" data-testid="cost-filter-method" @change="filter">
          <option value="">{{ t('profitOps.costRecords.allMethods') }}</option>
          <option v-for="value in CHANNEL_PAYMENT_METHODS" :key="value" :value="value">{{ t(`profitOps.costRecords.methods.${value}`) }}</option>
        </select>
        <button v-if="channelId || method" type="button" class="btn btn-ghost" @click="showChannel('')">{{ t('profitOps.costRecords.reset') }}</button>
        <template #tools>
          <RefreshButton :spinning="loading" :label="t('profitOps.costRecords.refresh')" :disabled="loading" @click="refresh" />
        </template>
      </FilterBar>
    </template>
    <template #table>
      <p v-if="channelId && !wallet && !locked && walletState === 'ready'" class="mb-3 text-sm text-ink-muted">{{ t('accountOps.desk.readOnly') }}</p>
      <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
        {{ t('profitOps.costRecords.loadError') }}
        <button type="button" class="btn btn-secondary" @click="load(requestedPage)">{{ t('common.retry') }}</button>
      </div>
      <ChannelCostRecords v-else @inspect="emit('inspect', $event)" :rows="result?.items ?? []" :loading="loading" />
    </template>
    <template #pagination>
      <RechargePagination v-if="result && !error" :data="result" label="profitOps.costRecords.pagination" :loading="loading" @page="load" />
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CHANNEL_PAYMENT_METHODS, listChannelCostRecords, type ChannelPaymentMethod, type ChannelCostPage, type ChannelCostRecord } from '@/api/admin/channelCostRecords'
import type { Entry, Wallet, WalletState } from './reconciliation'
import StatusBadge from '@/components/common/StatusBadge.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'
import ChannelCostRecords from './ChannelCostRecords.vue'
import RechargePagination from './RechargePagination.vue'

const props = withDefaults(defineProps<{
  active?: boolean
  initialChannel?: string
  wallets?: Wallet[]
  walletState?: WalletState
  locked?: boolean
  conflict?: boolean
  pendingChannel?: string
  receipt?: ChannelCostRecord | null
}>(), { active: true, wallets: () => [], walletState: 'ready' })
const emit = defineEmits<{ inspect: [entry: Entry]; register: [wallet?: Wallet]; resolve: []; dismiss: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const timezone = browserTimezone()
const channelId = ref(props.initialChannel ?? '')
const wallet = computed(() => props.wallets.find(item => item.id === channelId.value))
const method = ref<ChannelPaymentMethod | ''>('')
const loading = ref(false)
const error = ref(false)
const result = shallowRef<ChannelCostPage | null>(null)
const channels = shallowRef<ChannelCostPage['channels']>([])
let requestedPage = 1
let interrupted = false
let controller: AbortController | undefined

async function load(page: number) {
  controller?.abort()
  requestedPage = page
  if (!props.active) { interrupted = true; return }
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  error.value = false
  try {
    const data = await listChannelCostRecords({ channel_id: channelId.value, payment_method: method.value, page }, signal)
    if (signal.aborted) return
    result.value = data
    channels.value = data.channels
  } catch {
    if (!signal.aborted) error.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function filter() {
  result.value = null
  return load(1)
}
function showChannel(id: string) {
  channelId.value = id
  method.value = ''
  return filter()
}
function refresh() { return load(requestedPage) }
watch(() => props.active, active => {
  if (!active && loading.value) {
    interrupted = true
    controller?.abort()
    loading.value = false
  } else if (active && interrupted) {
    interrupted = false
    void refresh()
  }
})

defineExpose({ showChannel, refresh })
onMounted(() => load(1))
onBeforeUnmount(() => controller?.abort())
</script>
