<template>
  <TablePageLayout class="min-w-0" data-testid="channel-cost-table">
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading>{{ t('profitOps.costRecords.title') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.channelCostRecords" :user-id="auth.user?.id" />
      </div>
    </template>
    <template #filters>
      <FilterBar @submit="filter">
        <select v-model="channelId" class="input" :aria-label="t('profitOps.costRecords.channel')" data-testid="cost-filter-channel" @change="filter">
          <option value="">{{ t('profitOps.costRecords.allChannels') }}</option>
          <option v-for="channel in channels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
        </select>
        <select v-model="method" class="input" :aria-label="t('profitOps.costRecords.method')" data-testid="cost-filter-method" @change="filter">
          <option value="">{{ t('profitOps.costRecords.allMethods') }}</option>
          <option v-for="value in CHANNEL_PAYMENT_METHODS" :key="value" :value="value">{{ t(`profitOps.costRecords.methods.${value}`) }}</option>
        </select>
        <button type="button" class="btn btn-ghost" @click="showChannel('')">{{ t('profitOps.costRecords.reset') }}</button>
        <template #tools>
          <RefreshButton :spinning="loading" :label="t('profitOps.costRecords.refresh')" :disabled="loading" @click="refresh" />
        </template>
      </FilterBar>
    </template>
    <template #table>
      <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
        {{ t('profitOps.costRecords.loadError') }}
        <button type="button" class="btn btn-secondary" @click="load(requestedPage)">{{ t('common.retry') }}</button>
      </div>
      <ChannelCostRecords v-else :rows="result?.items ?? []" :loading="loading" />
    </template>
    <template #pagination>
      <RechargePagination v-if="result && !error" :data="result" label="profitOps.costRecords.pagination" :loading="loading" @page="load" />
      <p class="mt-2 text-sm text-ink-muted">{{ t('profitOps.costRecords.description') }} · {{ timezone }}</p>
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { CHANNEL_PAYMENT_METHODS, listChannelCostRecords, type ChannelPaymentMethod, type ChannelCostPage } from '@/api/admin/channelCostRecords'
import AppHeading from '@/components/common/AppHeading.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone } from '@/utils/consoleDisplay'
import ChannelCostRecords from './ChannelCostRecords.vue'
import RechargePagination from './RechargePagination.vue'

const { t } = useI18n()
const auth = useAuthStore()
const timezone = browserTimezone()
const channelId = ref('')
const method = ref<ChannelPaymentMethod | ''>('')
const loading = ref(false)
const error = ref(false)
const result = shallowRef<ChannelCostPage | null>(null)
const channels = shallowRef<ChannelCostPage['channels']>([])
let requestedPage = 1
let controller: AbortController | undefined

async function load(page: number) {
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  requestedPage = page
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
function refresh() { return load(result.value?.page ?? requestedPage) }

defineExpose({ showChannel, refresh })
onMounted(() => load(1))
onBeforeUnmount(() => controller?.abort())
</script>
