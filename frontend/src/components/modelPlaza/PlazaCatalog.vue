<template>
  <div ref="results" class="catalog">
    <PlazaFilterBar v-model="filters" v-model:search="search" :sections="sections" :search-label="t('modelPlaza.catalog.search')" @reset="reset">
      <Select v-model="sort" class="w-40" :options="sorts" :aria-label="t('modelPlaza.catalog.sort')" />
      <SegmentedControl v-model="unit" :options="units" :label="t('modelPlaza.catalog.token')" />
      <SegmentedControl v-if="desktop" v-model="view" :options="layouts" :label="t('modelPlaza.catalog.layout')">
        <template #default="{ option }">
          <Icon :name="option.value === 'grid' ? 'grid' : 'menu'" size="md" aria-hidden="true" /><span class="sr-only">{{ option.label }}</span>
        </template>
      </SegmentedControl>
    </PlazaFilterBar>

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

    <BaseDialog :show="!!selected" :title="selected?.name ?? ''" placement="right" width="wide" close-on-click-outside @close="selected = null">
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
import { useMediaQuery } from '@vueuse/core'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import Select from '@/components/common/Select.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import type { PlazaPriceDisplay } from '@/utils/plazaCurrency'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaCatalogResults from './PlazaCatalogResults.vue'
import PlazaModelDetails from './PlazaModelDetails.vue'
import { billingLabels, catalogOptions, offerMode, offerRate, type CatalogEntry, type PlazaFilterSection } from './plazaCatalog'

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
const sort = ref('default')
const selected = shallowRef<CatalogEntry | null>(null)
const focusGroup = ref<number>()

function openDetails(entry: CatalogEntry, groupId?: number) {
  focusGroup.value = groupId
  selected.value = entry
}

const sections = computed<PlazaFilterSection[]>(() => [
  { id: 'platform', label: t('modelPlaza.filters.platformLabel'), options: catalogOptions(props.entries, ({ model }) => [model.platform, platformLabel(model.platform)]) },
  { id: 'group', label: t('modelPlaza.filters.groupLabel'), options: catalogOptions(props.entries, ({ group }) => [String(group.id), group.name]) },
  { id: 'billing', label: t('modelPlaza.catalog.billing'), options: catalogOptions(props.entries, offer => [offerMode(offer), t(billingLabels[offerMode(offer)])]) },
  { id: 'rate', label: t('modelPlaza.filters.rateLabel'), options: catalogOptions(props.entries, offer => [String(offerRate(offer)), `${offerRate(offer)}×`]).sort((a, b) => Number(a.id) - Number(b.id)) }
])

const results = ref<HTMLElement>()
const pageSize = 24
const page = ref(1)
const defaults = { platform: '', group: '', billing: '', rate: '' }
const filters = ref<Record<string, string>>({ ...defaults })
const active = computed(() => Object.values(filters.value).some(Boolean) || !!search.value.trim())

function reset() {
  filters.value = { ...defaults }
  search.value = ''
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  const { platform, group, billing, rate } = filters.value
  const matches: CatalogEntry[] = []
  for (const entry of props.entries) {
    if (platform && entry.platform !== platform) continue
    const matchesModel = !q || [entry.name, entry.platform, platformLabel(entry.platform)]
      .some(value => value.toLowerCase().includes(q))
    const offers = entry.offers.filter(offer =>
      (!group || String(offer.group.id) === group) &&
      (!billing || offerMode(offer) === billing) &&
      (!rate || String(offerRate(offer)) === rate) &&
      (matchesModel || offer.group.name.toLowerCase().includes(q))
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

function changePage(next: number) {
  page.value = next
  results.value?.scrollIntoView({ block: 'start' })
}
</script>

<style scoped>
.catalog { display: grid; min-width: 0; gap: var(--ritel-gap); scroll-margin-top: 20px; }
</style>
