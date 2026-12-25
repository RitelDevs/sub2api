<template>
  <div class="catalog" :class="{ desktop }">
    <aside v-if="desktop" ref="sidebar" class="card p-5" :class="{ pinned: sidebarHeight <= stickyLimit }" :aria-label="t('common.filter')">
      <PlazaFilterBar v-model="filters" :sections="sections" :catalog-total="entries.length" />
    </aside>
    <BaseDialog v-else :show="showFilters" :title="t('common.filter')" placement="right" @close="showFilters = false">
      <PlazaFilterBar v-model="filters" :sections="sections" :catalog-total="entries.length" />
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="reset">{{ t('common.reset') }}</button>
        <button type="button" class="btn btn-primary" @click="showFilters = false">{{ t('modelPlaza.catalog.show', { count: filtered.length }) }}</button>
      </template>
    </BaseDialog>

    <div ref="results" class="catalog-results" :class="{ pinned: desktop && resultsHeight <= stickyLimit }">
      <FilterBar>
        <SearchInput v-model="search" class="filter-bar-search" :label="t('modelPlaza.catalog.search')" :placeholder="t('modelPlaza.catalog.search')" />
        <button v-if="!desktop" type="button" class="btn btn-secondary" @click="showFilters = true">
          <Icon name="filter" size="sm" />{{ t('common.filter') }} {{ filterCount || '' }}
        </button>
        <select v-model="sort" class="input" :aria-label="t('modelPlaza.catalog.sort')">
          <option v-for="option in sorts" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <button v-if="active" type="button" class="btn btn-ghost btn-sm" @click="reset">{{ t('common.reset') }}</button>
        <template #tools>
          <SegmentedControl v-model="unit" :options="units" :label="t('modelPlaza.catalog.token')" />
          <SegmentedControl v-if="desktop" v-model="view" :options="layouts" :label="t('modelPlaza.catalog.layout')">
            <template #default="{ option }">
              <Icon :name="option.value === 'grid' ? 'grid' : 'menu'" size="md" aria-hidden="true" /><span class="sr-only">{{ option.label }}</span>
            </template>
          </SegmentedControl>
        </template>
      </FilterBar>
      <p v-if="active && filtered.length" class="text-ink-muted" aria-live="polite">{{ t('modelPlaza.catalog.results', { count: filtered.length, total: entries.length }) }}</p>
      <PlazaCatalogResults
        v-if="filtered.length" :entries="visible" :view="desktop ? view : 'grid'" :unit="unit"
        :price-display="priceDisplay" :performance-enabled="performanceEnabled" @open="openDetails"
      />
      <EmptyState v-else icon="search" :title="t(entries.length ? 'modelPlaza.noSearchResult' : 'modelPlaza.catalog.empty')" />
      <Pagination
        v-if="filtered.length > pageSize" :page="page" :page-size="pageSize" :total="filtered.length" :show-page-size-selector="false"
        @update:page="changePage"
      />
    </div>

    <BaseDialog :show="!!selected" :title="selected?.offers[0].model.profile?.display_name || selected?.name || ''" placement="right" width="wide" close-on-click-outside @close="selected = null">
      <PlazaModelDetails
        v-if="selected" :key="selected.key" :entry="selected" :initial-group="focusGroup"
        :performance-enabled="performanceEnabled" :price-display="priceDisplay" :token-unit="unit"
      />
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize, useMediaQuery, useWindowSize } from '@vueuse/core'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import type { PlazaPriceDisplay } from '@/utils/plazaCurrency'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaCatalogResults from './PlazaCatalogResults.vue'
import PlazaModelDetails from './PlazaModelDetails.vue'
import { billingLabels, catalogGroups, catalogOptions, matchesModel, offerMode, type CatalogEntry, type PlazaFilterSection } from './plazaCatalog'

const props = defineProps<{ entries: CatalogEntry[]; priceDisplay?: PlazaPriceDisplay; performanceEnabled?: boolean }>()
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const units = (['1K', '1M'] as const).map(value => ({ value, label: value }))
const layouts = computed(() => (['grid', 'table'] as const).map(value => ({ value, label: t('modelPlaza.catalog.' + value) })))
const sorts = computed(() => [
  { value: 'default', label: t('modelPlaza.catalog.default') },
  { value: 'name', label: t('modelPlaza.catalog.byName') },
  { value: 'groups', label: t('modelPlaza.catalog.byGroups') }
])
const unit = ref<'1K' | '1M'>('1M')
const view = ref<'grid' | 'table'>('grid')
const desktop = useMediaQuery('(min-width: 1024px)')
const showFilters = ref(false)
watch(desktop, () => { showFilters.value = false })
const sort = ref('default')
const selected = shallowRef<CatalogEntry | null>(null)
const focusGroup = ref<number>()

function openDetails(entry: CatalogEntry, groupId?: number) {
  focusGroup.value = groupId
  selected.value = entry
}

const sections = computed<PlazaFilterSection[]>(() => [
  { id: 'group', label: t('modelPlaza.filters.groupLabel'), options: catalogGroups(props.entries) },
  { id: 'platform', label: t('modelPlaza.filters.platformLabel'), options: catalogOptions(props.entries, ({ model }) => [model.platform, platformLabel(model.platform)]) },
  { id: 'billing', label: t('modelPlaza.catalog.billing'), options: catalogOptions(props.entries, offer => [offerMode(offer), t(billingLabels[offerMode(offer)])]) }
])

const sidebar = ref<HTMLElement>()
const results = ref<HTMLElement>()
const { height: sidebarHeight } = useElementSize(sidebar, undefined, { box: 'border-box' })
const { height: resultsHeight } = useElementSize(results, undefined, { box: 'border-box' })
const { height: viewportHeight } = useWindowSize()
const stickyLimit = computed(() => viewportHeight.value - 96)
const pageSize = 21
const page = ref(1)
const defaults = { platform: '', group: '', billing: '' }
const filters = ref<Record<string, string>>({ ...defaults })
const filterCount = computed(() => Object.values(filters.value).filter(Boolean).length)
const active = computed(() => filterCount.value > 0 || !!search.value.trim())

function reset() {
  filters.value = { ...defaults }
  search.value = ''
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  const { platform, group, billing } = filters.value
  const matches: CatalogEntry[] = []
  for (const entry of props.entries) {
    if (platform && entry.platform !== platform) continue
    const matched = !q || entry.platform.toLowerCase().includes(q) || platformLabel(entry.platform).toLowerCase().includes(q) ||
      entry.offers.some(({ model }) => matchesModel(model, q))
    const offers = entry.offers.filter(offer =>
      (!group || String(offer.group.id) === group) &&
      (!billing || offerMode(offer) === billing) &&
      (matched || offer.group.name.toLowerCase().includes(q))
    )
    if (offers.length) matches.push({ ...entry, offers })
  }
  if (sort.value === 'name') matches.sort((a, b) => a.name.localeCompare(b.name))
  if (sort.value === 'groups') matches.sort((a, b) => b.offers.length - a.offers.length)
  return matches
})

const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(filtered, () => {
  page.value = 1
  selected.value = null
})

// 长列随页面滚动。只有筛选后长结果整列已滚出上边缘时才回到开头。
watch(filters, () => {
  if (!desktop.value || !results.value) return
  const rect = results.value.getBoundingClientRect()
  if (rect.height > stickyLimit.value && rect.bottom <= 80) results.value.scrollIntoView({ block: 'start' })
}, { flush: 'post' })

function changePage(next: number) {
  page.value = next
  results.value?.scrollIntoView({ block: 'start' })
}
</script>

<style scoped>
.catalog, .catalog-results { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); align-items: start; }
.catalog.desktop { grid-template-columns: clamp(14rem, 18vw, 17rem) minmax(0, 1fr); }
.catalog-results { scroll-margin-top: 80px; }
.pinned { position: sticky; top: 80px; }
</style>
