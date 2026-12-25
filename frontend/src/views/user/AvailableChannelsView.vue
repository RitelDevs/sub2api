<template>
  <AppLayout>
    <TablePageLayout>
      <template #filters>
        <FilterBar>
          <SearchInput v-model="searchQuery" class="filter-bar-search" :label="text('channelSearch')" :placeholder="text('channelSearch')" />
          <span v-if="query && !loading && !failed" class="text-sm text-ink-muted" aria-live="polite">{{ text('filterResults', { count: modelCount }) }}</span>
          <template #tools><RefreshButton :spinning="loading" :disabled="loading" @click="loadChannels" /></template>
        </FilterBar>
      </template>
      <template #table>
        <EmptyState v-if="failed" icon="exclamationTriangle" :title="failed">
          <template #action><button type="button" class="btn btn-secondary" @click="loadChannels">{{ t('common.retry') }}</button></template>
        </EmptyState>
        <EmptyState v-else-if="!loading && query && !filteredChannels.length" icon="search" :title="text('noMatches')">
          <template #action><button type="button" class="btn btn-secondary" @click="searchQuery = ''">{{ t('common.reset') }}</button></template>
        </EmptyState>
        <template v-else>
          <p v-if="ratesFailed" role="alert" class="text-ink-muted">
            {{ text('ratesFailed') }} <button type="button" class="btn btn-ghost btn-sm" @click="loadChannels">{{ t('common.retry') }}</button>
          </p>
          <details v-if="!loading && modelCount" class="mb-2 text-sm text-ink-muted">
            <summary class="w-fit">{{ text('channelBasis') }}<template v-if="hasTokens"> · {{ text('million') }}</template></summary>
            <p>{{ text('channelDetail') }}</p>
          </details>
          <AvailableChannelsList :rows="filteredChannels" :loading="loading" :user-group-rates="userGroupRates" />
        </template>
      </template>
    </TablePageLayout>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import AvailableChannelsList from '@/components/channels/AvailableChannelsList.vue'
import { useModelText } from '@/components/modelPlaza/useModelText'
import userChannelsAPI, { type UserAvailableChannel } from '@/api/channels'
import userGroupsAPI from '@/api/groups'
import { useAuthStore } from '@/stores/auth'
import { platformLabel } from '@/utils/platformColors'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const text = useModelText()
const auth = useAuthStore()
const channels = shallowRef<UserAvailableChannel[]>([])
const userGroupRates = shallowRef<Record<number, number>>({})
const loading = ref(false)
const ratesFailed = ref(false)
const failed = ref('')
const searchQuery = ref('')
const query = computed(() => searchQuery.value.trim().toLowerCase())

// Preserve the whole channel or platform on a context match. A model match narrows
// the rows to that model, keeping its eligible groups alongside the quote.
const filteredChannels = computed(() => {
  if (!query.value) return channels.value
  const matches = (name: string) => name.toLowerCase().includes(query.value)
  return channels.value.flatMap(channel => {
    if (matches(channel.name) || matches(channel.description || '')) return [channel]
    const platforms = channel.platforms.flatMap(section => {
      if (matches(section.platform) || matches(platformLabel(section.platform)) || section.groups.some(g => matches(g.name))) return [section]
      const models = section.supported_models.filter(m => matches(m.name) || (m.platform && matches(platformLabel(m.platform))))
      return models.length ? [{ ...section, supported_models: models }] : []
    })
    return platforms.length ? [{ ...channel, platforms }] : []
  })
})
const models = computed(() => filteredChannels.value.flatMap(channel => channel.platforms.flatMap(section => section.supported_models)))
const modelCount = computed(() => models.value.length)
const hasTokens = computed(() => models.value.some(m => m.pricing?.billing_mode === 'token'))

let request: AbortController | undefined
async function loadChannels() {
  request?.abort()
  const current = request = new AbortController()
  const { signal } = current
  loading.value = true
  failed.value = ''
  ratesFailed.value = false
  try {
    const [list, rates] = await Promise.all([
      userChannelsAPI.getAvailable({ signal }),
      userGroupsAPI.getUserGroupRates(signal).catch(() => null),
    ])
    if (signal.aborted) return
    channels.value = Array.isArray(list) ? list : []
    ratesFailed.value = rates === null
    userGroupRates.value = rates ?? {}
  } catch (err: unknown) {
    if (!signal.aborted) failed.value = extractApiErrorMessage(err, t('common.error'))
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

watch([() => auth.sessionIdentity, () => auth.user?.id], loadChannels, { immediate: true })
onBeforeUnmount(() => request?.abort())
</script>

<style scoped>
@media (max-width: 600px) {
  .filter-bar :deep(.filter-bar-row > .filter-bar-search) { flex-basis: 10rem; }
}
</style>
