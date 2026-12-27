<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UpstreamChannel } from '@/api/admin/upstreamChannels'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import Pagination from '@/components/common/Pagination.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { useChannelDirectory } from '@/features/admin-channel-config/useChannelDirectory'

const props = defineProps<{ expanded?: boolean; directory?: boolean }>()
const emit = defineEmits<{
  changed: []; selected: [channel: UpstreamChannel]; deleted: [id: number]; membership: []; connections: []
}>()
const { t } = useI18n()
const { lazy, retry } = useTaskDialogs()
const Editor = lazy(() => import('@/features/admin-channel-config/ChannelEditorDialog.vue'))
const Members = lazy(() => import('@/features/admin-channel-config/ChannelMembersDialog.vue'))
const Providers = lazy(() => import('@/features/admin-channel-config/ChannelProvidersDialog.vue'))
type Task = { kind: 'edit'; id: number } | { kind: 'members' | 'providers'; channel: UpstreamChannel }
const task = shallowRef<Task>()
const opened = ref(false), saved = ref(false)
const { search, rows, total, matches, page, loading, failed, syncing, providers, linked, alerts,
  partial, refresh, load, submit, loadProviders } = useChannelDirectory(props.directory)
const columns = computed(() => [
  { key: 'name', label: t('channelConfig.channel'), weight: 1.35 },
  { key: 'members', label: t('upstreamEntities.members') },
  ...(props.directory ? [
    { key: 'providers', label: t('channelConfig.providers') },
    { key: 'balance', label: t('channelConfig.balance') },
  ] : []),
  { key: 'actions', label: t('upstreamEntities.actions'), width: props.directory ? 300 : 150 },
])
function open() { opened.value = true; refresh() }
function edit(id = 0) { saved.value = false; task.value = { kind: 'edit', id } }
function close() { task.value = undefined; retry.value = undefined }
function applied(removedId?: number) {
  close()
  saved.value = true
  if (removedId) emit('deleted', removedId)
  refresh()
  emit('changed')
}
function membershipChanged() {
  void load()
  emit('membership')
  emit('changed')
}
onMounted(() => { if (props.expanded || props.directory) open() })
defineExpose({ create: () => edit(), refresh, loadProviders })
</script>

<template>
  <section class="min-w-0 space-y-4" data-testid="upstream-channel-manager">
    <header v-if="!directory" class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading>{{ t('upstreamEntities.title') }}</AppHeading>
      <button type="button" class="btn btn-secondary" data-testid="open-channel-manager" @click="open">{{ t('upstreamEntities.manage') }}</button>
    </header>
    <template v-if="opened">
      <slot />
      <dl v-if="directory" class="card card-tone-primary grid grid-cols-3 gap-3 p-5 tabular-nums">
        <div v-for="(value, key) in { total, linked: linked?.length, alerts }" :key="key" class="min-w-0 [overflow-wrap:anywhere]">
          <dt class="text-sm">{{ t(`channelConfig.${key}`) }}</dt>
          <dd class="ritel-number-display mt-1 text-2xl" :data-testid="`channel-${key}`">{{ value ?? '—' }}</dd>
        </div>
      </dl>
      <TablePageLayout data-testid="channel-directory">
        <template #filters>
          <FilterBar @submit="submit">
            <AppHeading>{{ t('channelConfig.directory') }}</AppHeading>
            <input v-model="search" type="search" class="input filter-bar-search" :placeholder="t('upstreamEntities.search')" :aria-label="t('upstreamEntities.search')" />
            <button v-if="!directory" type="button" class="btn btn-tonal" data-testid="new-upstream-channel" @click="edit()">{{ t('upstreamEntities.create') }}</button>
            <template #tools><RefreshButton :spinning="loading || syncing" :disabled="loading || syncing" @click="refresh" /></template>
          </FilterBar>
        </template>
        <template #table>
          <p v-if="saved" role="status" class="mb-3 text-sm text-[var(--ritel-leaf-deep)]">{{ t('upstreamEntities.saved') }}</p>
          <p v-if="directory && partial" role="alert" class="mb-3 text-sm text-[var(--ritel-orange-deep)]">
            {{ t('channelConfig.partial') }} <button class="btn btn-secondary btn-sm" @click="loadProviders">{{ t('common.retry') }}</button>
          </p>
          <DataTable :columns="columns" :data="rows" :loading="loading" :column-order-key="directory ? 'channel-directory' : 'profit-channels'" row-key="id">
            <template #cell-name="{ row }">
              <button type="button" class="min-h-11 max-w-full text-left font-semibold [overflow-wrap:anywhere]" @click="edit(row.id)">{{ row.name }}</button>
              <span class="cell-note" :title="row.remark">#{{ row.id }} · {{ row.code }} · {{ row.remark || t('upstreamEntities.noRemark') }}</span>
            </template>
            <template #cell-members="{ row }">
              <button type="button" class="btn btn-ghost btn-sm" :aria-label="`${t('upstreamEntities.members')} · ${row.name}`"
                data-testid="channel-members" @click="task = { kind: 'members', channel: row }">{{ row.members }}</button>
            </template>
            <template #cell-providers="{ row }">
              <button type="button" class="min-h-11 max-w-full text-left [overflow-wrap:anywhere]" :disabled="syncing" @click="task = { kind: 'providers', channel: row }">
                {{ providers ? row.providerNames || t('channelConfig.unlinked') : '—' }}
              </button>
            </template>
            <template #cell-balance="{ row }">
              <StatusBadge v-if="row.balance" :status="row.balance" :label="t(`channelConfig.${row.balance}`)"
                :tone="row.balance === 'low' ? 'warning' : row.balance === 'normal' ? 'success' : 'neutral'" />
              <span v-else>—</span>
            </template>
            <template #cell-actions="{ row }">
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" class="btn btn-ghost btn-sm" data-testid="edit-upstream-channel" @click="edit(row.id)">{{ t('upstreamEntities.edit') }}</button>
                <button type="button" class="btn btn-ghost btn-sm" @click="task = { kind: 'members', channel: row }">{{ t('channelConfig.members') }}</button>
                <template v-if="directory">
                  <button type="button" class="btn btn-ghost btn-sm" :disabled="syncing" data-testid="channel-providers" @click="task = { kind: 'providers', channel: row }">{{ t('channelConfig.providers') }}</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-testid="channel-rules" @click="emit('selected', row)">{{ t('channelConfig.rules') }}</button>
                </template>
              </div>
            </template>
            <template #empty>
              <EmptyState :title="t(failed ? 'upstreamEntities.failed' : search ? 'channelConfig.noMatches' : 'channelConfig.empty')">
                <template #action>
                  <button v-if="failed" class="btn btn-secondary" @click="refresh">{{ t('common.retry') }}</button>
                  <button v-else-if="search" class="btn btn-secondary" @click="search = ''">{{ t('channelConfig.reset') }}</button>
                  <button v-else class="btn btn-tonal" @click="edit()">{{ t('channelConfig.create') }}</button>
                </template>
              </EmptyState>
            </template>
          </DataTable>
        </template>
        <template #pagination>
          <Pagination v-if="matches > 20" :page="page" :total="matches" :page-size="20" :show-page-size-selector="false" @update:page="load" />
        </template>
      </TablePageLayout>
    </template>
    <Editor v-if="task?.kind === 'edit'" :key="task.id" :id="task.id" @saved="applied" @close="close" />
    <Members v-if="task?.kind === 'members'" :key="task.channel.id" :channel="task.channel" @saved="membershipChanged" @close="close" />
    <Providers v-if="task?.kind === 'providers'" :key="task.channel.id" :channel="task.channel" :providers="providers" :refresh="loadProviders"
      @close="close" @connections="close(); emit('connections')" />
    <DialogLoadError v-if="retry" @retry="retry" @close="close" />
  </section>
</template>
