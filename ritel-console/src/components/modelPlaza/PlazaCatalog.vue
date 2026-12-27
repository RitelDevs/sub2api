<template>
  <div class="catalog">
    <BaseDialog v-if="!desktop" :show="showFilters" :title="t('common.filter')" placement="right" @close="showFilters = false">
      <PlazaFilterBar v-model="filters" v-model:unit="unit" :sections="sections" :catalog-total="entries.length" />
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="reset">{{ t('common.reset') }}</button>
        <button type="button" class="btn btn-primary" @click="showFilters = false">{{ t('modelPlaza.catalog.show', { count: filtered.length }) }}</button>
      </template>
    </BaseDialog>

    <div ref="results" class="catalog-results">
      <FilterBar :active="filterCount" :submittable="false" :resettable="false">
        <PlazaSearch v-model="search" :label="t('modelPlaza.catalog.search')" :target="target" />
        <button v-if="!desktop" type="button" class="btn btn-secondary" @click="showFilters = true">
          <Icon name="filter" size="sm" />{{ t('common.filter') }} {{ filterCount || '' }}
        </button>
        <select v-if="!compareInline" v-model="sort" class="input" :aria-label="t('modelPlaza.catalog.sort')">
          <option v-for="option in sorts" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <template v-if="desktop" #more>
          <aside class="col-span-full" :aria-label="t('common.filter')">
            <PlazaFilterBar v-model="filters" v-model:unit="unit" :sections="sections" :catalog-total="entries.length" />
          </aside>
        </template>
        <template #tools>
          <SegmentedControl v-if="desktop && !compareInline" v-model="view" :options="layouts" :label="t('modelPlaza.catalog.layout')">
            <template #default="{ option }">
              <Icon :name="option.value === 'grid' ? 'grid' : 'menu'" size="md" aria-hidden="true" /><span class="sr-only">{{ option.label }}</span>
            </template>
          </SegmentedControl>
        </template>
      </FilterBar>
      <div v-if="active || priceSort" class="flex flex-wrap items-center gap-2 text-sm text-ink-muted" aria-live="polite">
        <span>{{ t('modelPlaza.catalog.results', { count: filtered.length, total: entries.length }) }}</span>
        <button v-for="item in applied" :key="item.id" type="button" class="chip max-w-full !whitespace-normal [overflow-wrap:anywhere]" data-on="true"
          :aria-label="`${t('common.clear')} ${item.label}`" @click="filters = { ...filters, [item.id]: '' }"
        >{{ item.label }}<Icon name="x" size="sm" /></button>
        <button type="button" class="btn btn-ghost btn-sm" @click="reset">{{ t('common.reset') }}</button>
        <span v-if="priceSort">{{ text('priceOrder') }}</span>
      </div>
      <template v-if="compareInline && filtered.length">
        <PlazaModelDetails v-for="entry in filtered" :key="entry.key" :entry="entry" inline
          :performance-enabled="performanceEnabled" :price-display="priceDisplay" :token-unit="unit" />
      </template>
      <PlazaCatalogResults
        v-else-if="filtered.length" :entries="visible" :view="desktop ? view : 'grid'" :unit="unit"
        :price-display="priceDisplay" :performance-enabled="performanceEnabled" @open="openDetails"
      />
      <PlazaEmptyState v-else :search="search" :target="target" :only-available="!!excludedGroups?.length" :catalog-total="entries.length" />
      <Pagination
        v-if="!compareInline && filtered.length > pageSize" :page="page" :page-size="pageSize" :total="filtered.length" :show-page-size-selector="false"
        @update:page="changePage"
      />
    </div>

    <BaseDialog :show="!!selected" :title="selected?.offers[0].model.profile?.display_name || selected?.name || ''" placement="right" width="wide" close-on-click-outside @close="selected = null">
      <PlazaModelDetails
        v-if="selected" :key="selected.key" :entry="selected" :initial-group="focusGroup"
        :performance-enabled="performanceEnabled" :price-display="priceDisplay" :token-unit="unit"
      />
      <template v-if="target?.platform" #footer>
        <button type="button" class="btn btn-secondary" @click="reset">{{ text('showAll') }}</button>
      </template>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import BaseDialog from '@/components/common/BaseDialog.vue'
import PlazaEmptyState from './PlazaEmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import PlazaSearch from './PlazaSearch.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import type { PlazaPriceDisplay } from '@/utils/plazaCurrency'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaCatalogResults from './PlazaCatalogResults.vue'
import PlazaModelDetails from './PlazaModelDetails.vue'
import { useModelText } from './useModelText'
import { byTokenPrice, previewOffer, billingLabels, catalogGroups, catalogOptions, matchesModel, offerMode, type CatalogEntry, type PlazaFilterSection, type PlazaTarget } from './plazaCatalog'

const props = defineProps<{
  target?: PlazaTarget
  entries: CatalogEntry[]
  excludedGroups?: ModelPlazaGroup[]
  priceDisplay?: PlazaPriceDisplay
  performanceEnabled?: boolean
}>()
const compareInline = computed(() => !!props.target && !props.target.platform)
const emit = defineEmits<{ reset: [] }>()
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const text = useModelText()
const layouts = computed(() => (['grid', 'table'] as const).map(value => ({ value, label: t('modelPlaza.catalog.' + value) })))
const sorts = computed(() => [
  { value: 'default', label: t('modelPlaza.catalog.default') },
  { value: 'input_price', label: text('byInput') },
  { value: 'output_price', label: text('byOutput') },
  { value: 'name', label: t('modelPlaza.catalog.byName') },
  { value: 'groups', label: t('modelPlaza.catalog.byGroups') }
])
const unit = defineModel<'1K' | '1M'>('unit', { default: '1M' })
const view = ref<'grid' | 'table'>('grid')
const desktop = useMediaQuery('(min-width: 1024px)')
const showFilters = ref(false)
watch(desktop, () => { showFilters.value = false })
const sort = ref('default')
const priceSort = computed(() => sort.value === 'input_price' || sort.value === 'output_price' ? sort.value : null)
const selected = shallowRef<CatalogEntry | null>(null)
const focusGroup = ref<number>()

function openDetails(entry: CatalogEntry, groupId?: number) {
  focusGroup.value = groupId
  const preview = previewOffer(entry)
  selected.value = { ...entry, offers: [preview, ...entry.offers.filter(o => o !== preview)] }
}

const sections = computed<PlazaFilterSection[]>(() => [
  { id: 'group', label: t('modelPlaza.filters.groupLabel'), options: catalogGroups(props.entries, props.excludedGroups) },
  { id: 'platform', label: t('modelPlaza.filters.platformLabel'), options: catalogOptions(props.entries, ({ model }) => [model.platform, platformLabel(model.platform)], props.excludedGroups) },
  { id: 'billing', label: t('modelPlaza.catalog.billing'), options: catalogOptions(props.entries, offer => [offerMode(offer), t(billingLabels[offerMode(offer)])], props.excludedGroups) }
])

const results = ref<HTMLElement>()
const pageSize = 21
const page = ref(1)
const defaults = { platform: '', group: '', billing: '' }
const filters = ref<Record<string, string>>({ ...defaults })
const filterCount = computed(() => Object.values(filters.value).filter(Boolean).length)
const active = computed(() => filterCount.value > 0 || (!props.target && !!search.value.trim()))

watch(sections, list => {
  for (const { id, options } of list) {
    if (filters.value[id] && !options.some(option => option.id === filters.value[id])) filters.value[id] = ''
  }
})

const applied = computed(() => sections.value.flatMap(({ id, options }) => {
  const choice = options.find(option => option.id === filters.value[id])
  return choice ? [{ id, label: choice.label }] : []
}))

function clearFilters() {
  sort.value = 'default'
  filters.value = { ...defaults }
}
watch(() => props.target, clearFilters)
function reset() {
  clearFilters()
  search.value = ''
  emit('reset')
}

const filtered = computed(() => {
  const q = props.target ? '' : search.value.trim().toLowerCase()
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
  return priceSort.value ? byTokenPrice(matches, priceSort.value) : matches
})

const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(filtered, () => {
  page.value = 1
  selected.value = null
})

// A channel price link targets an exact API ID on one platform. Opening the
// drawer never bypasses the current catalogue’s visibility or pricing filters.
watch(() => props.target, target => {
  if (!target?.platform) return
  const entry = filtered.value.find(item => item.name === target.name && item.platform === target.platform)
  if (entry) openDetails(entry)
}, { immediate: true, flush: 'post' })

// 长列随页面滚动。只有筛选后长结果整列已滚出上边缘时才回到开头。
watch(filters, () => {
  if (!desktop.value || !results.value) return
  const rect = results.value.getBoundingClientRect()
  if (rect.height > window.innerHeight - 96 && rect.bottom <= 80) results.value.scrollIntoView({ block: 'start' })
}, { flush: 'post' })

function changePage(next: number) {
  page.value = next
  results.value?.scrollIntoView({ block: 'start' })
}
</script>

<style scoped>
.catalog, .catalog-results { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); align-items: start; }
.catalog-results { scroll-margin-top: 80px; }
@media (max-width: 600px) {
  .catalog-results :deep(.filter-bar-row > select.input) { flex: 1 1 8rem; }
  .catalog-results :deep(.filter-bar-tools:has(> .inline-table-tools:only-child:empty)) { display: none; }
}
</style>
