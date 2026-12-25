<template>
  <TablePageLayout>
    <template #filters>
      <FilterBar class="status-filter">
        <SearchInput v-model="query" class="filter-bar-search" :label="searchLabel" :placeholder="searchLabel" />
        <template #tools>
          <RefreshButton :spinning="loading" :disabled="loading" @click="emit('refresh')" />
        </template>
      </FilterBar>
    </template>
    <template #table>
      <LoadingRegion v-if="loading && !items.length" class="segmented">
        <div v-for="index in 5" :key="index" class="skeleton h-[72px]" />
      </LoadingRegion>
      <EmptyState v-else-if="!visible.length" icon="monitorPulse" :title="query ? t('userChannelStatus.noMatch') : t('userChannelStatus.empty')" />
      <div v-else class="segmented" data-testid="service-status-list">
        <details v-for="row in visible" :key="row.key" class="is-interactive" @toggle="toggle(row.key, $event)">
          <summary class="segmented-row">
            <BrandShape v-bind="markFor(row.channel || row.title)" :size="40" aria-hidden="true">
              <ProviderIcon v-if="row.provider" :provider="row.provider" :size="20" />
              <ModelIcon v-else-if="row.modelIcon" :model="row.modelIcon" size="20px" />
              <Icon v-else name="monitorPulse" size="md" />
            </BrandShape>
            <span class="min-w-0 flex-1 sm:grid sm:grid-cols-[3fr_2fr] sm:items-baseline sm:gap-4">
              <strong class="block min-w-0 flex-1 font-semibold">{{ row.title }}</strong>
              <span v-if="row.channel" class="block min-w-0 text-sm text-ink-muted">{{ row.channel }}</span>
            </span>
            <span class="flex shrink-0 justify-end sm:w-32">
              <StatusBadge :status="row.state" :tone="tones[row.state]" :label="t(`userChannelStatus.state.${row.state}`)" />
            </span>
          </summary>
          <div v-if="expanded.has(row.key)" class="grid min-w-0 gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
            <slot :row="row" />
          </div>
        </details>
      </div>
    </template>
    <template v-if="$slots.footer" #pagination><slot name="footer" /></template>
  </TablePageLayout>
</template>

<script lang="ts">
import type { BadgeTone } from '@/components/common/StatusBadge.vue'

const tones = {
  operational: 'success', slow: 'warning', degraded: 'warning', down: 'danger',
  failed: 'danger', error: 'danger', disruption: 'danger', unknown: 'neutral',
} as const satisfies Record<string, BadgeTone>

export interface UserStatusItem {
  key: string
  title: string
  channel: string
  provider?: string
  modelIcon?: string
  state: keyof typeof tones
}
</script>

<script setup lang="ts" generic="T extends UserStatusItem">
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import ProviderIcon from '@/components/user/monitor/ProviderIcon.vue'
import { markFor } from '@/brand/shapes'

const props = defineProps<{ items: T[]; loading: boolean }>()
defineSlots<{
  default: (props: { row: T }) => unknown
  footer?: () => unknown
}>()
const emit = defineEmits<{ refresh: []; expanded: [items: T[]] }>()
const { t } = useI18n()
const searchLabel = computed(() => t('userChannelStatus.search'))
const query = defineModel<string>('query', { default: '' })
const normalize = (value: string) => value.toLowerCase().replace(/[\s._-]+/g, '')
const visible = computed(() => {
  const term = normalize(query.value)
  return term ? props.items.filter(row => [row.title, row.channel, row.provider].some(value => value && normalize(value).includes(term))) : props.items
})
const expanded = reactive(new Set<string>())
function toggle(key: string, event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) expanded.add(key)
  else expanded.delete(key)
}
watch(visible, rows => {
  const keys = new Set(rows.map(row => row.key))
  for (const key of expanded) if (!keys.has(key)) expanded.delete(key)
})
watch(() => visible.value.filter(row => expanded.has(row.key)), rows => emit('expanded', rows))
</script>

<style scoped>
.status-filter :deep(.filter-bar-search) { flex: 1 1 12rem; min-width: 0; }
@media (max-width: 639px) {
  .segmented-row { gap: 10px; padding-inline-start: 14px; }
}
</style>
