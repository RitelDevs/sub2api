<template>
  <FilterBar v-if="catalogTotal == null" :active="activeCount" :submittable="false" :resettable="false">
    <SearchInput v-model="search" class="filter-bar-search" :label="searchLabel" :placeholder="searchLabel" />
    <button v-if="activeCount || search.trim()" type="button" class="btn btn-ghost btn-sm" @click="$emit('reset')">{{ t('common.reset') }}</button>
    <template #more>
      <div v-for="section in sections" :key="section.id" class="col-span-full grid min-w-0 gap-1.5 sm:col-span-1">
        <span class="text-sm text-ink-muted">{{ section.label }}</span>
        <Select v-if="section.options.length > 4" v-model="filters[section.id]" :aria-label="section.label" :data-testid="`plaza-filter-${section.id}`"
          :options="[{ value: '', label: t('modelPlaza.filters.all') }, ...section.options.map(option => ({ value: option.id, label: option.label, disabled: option.disabled }))]" />
        <select v-else v-model="filters[section.id]" class="input" :aria-label="section.label" :data-testid="`plaza-filter-${section.id}`">
          <option value="">{{ t('modelPlaza.filters.all') }}</option>
          <option v-for="option in section.options" :key="option.id" :value="option.id" :disabled="option.disabled">{{ option.label }}</option>
        </select>
      </div>
    </template>
  </FilterBar>
  <div v-else class="facets" data-field-role="filter">
    <section v-for="section in chips" :key="section.id" :aria-label="section.label">
      <h3 class="font-semibold">{{ section.label }}</h3>
      <div class="flex min-w-0 flex-wrap gap-1.5">
        <button v-for="option in section.options" :key="option.id" type="button" class="chip"
          :data-filter="section.id" :aria-pressed="filters[section.id] === option.id" :disabled="option.disabled && filters[section.id] !== option.id"
          @click="toggle(section.id, option.id)"
        >
          <PlatformIcon v-if="section.id === 'platform' && option.id" :platform="option.id as GroupPlatform" size="sm" />
          <span class="min-w-0 [overflow-wrap:anywhere]">{{ option.label }}</span>
          <span v-if="option.rate != null" class="shrink-0 text-sm tabular-nums">
            <span class="sr-only">{{ t('modelPlaza.filters.rateLabel') }}</span>{{ option.rate }}×
          </span>
          <span v-else-if="option.count != null" class="text-sm tabular-nums">{{ option.count }}</span>
        </button>
      </div>
    </section>
    <section v-if="unit">
      <span class="font-semibold">{{ text('unit') }}</span>
      <SegmentedControl v-model="unit" :options="units" :label="t('modelPlaza.catalog.token')" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FilterBar from '@/components/common/FilterBar.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Select from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { GroupPlatform } from '@/types'
import type { PlazaFilterSection } from './plazaCatalog'
import { useModelText } from './useModelText'

const props = defineProps<{ sections: PlazaFilterSection[]; searchLabel?: string; catalogTotal?: number }>()
defineEmits<{ reset: [] }>()
const filters = defineModel<Record<string, string>>({ required: true })
const search = defineModel<string>('search', { default: '' })
const unit = defineModel<'1K' | '1M'>('unit')
const units = (['1K', '1M'] as const).map(value => ({ value, label: value }))
const { t } = useI18n()
const text = useModelText()
const activeCount = computed(() => Object.values(filters.value).filter(Boolean).length)
const chips = computed<PlazaFilterSection[]>(() => props.sections.map(section => ({ ...section, options: [
  { id: '', label: t('modelPlaza.filters.all'), count: section.id === 'group' ? undefined : props.catalogTotal },
  ...section.options
] })))
function toggle(key: string, value: string) {
  filters.value = { ...filters.value, [key]: filters.value[key] === value ? '' : value }
}
</script>

<style scoped>
.facets { display: grid; gap: 14px; }
.facets section { display: grid; grid-template-columns: 8rem minmax(0, 1fr); align-items: baseline; justify-items: start; gap: 8px; min-width: 0; }
.chip { max-width: 100%; padding-block: 6px; text-align: left; white-space: normal; }
@media (max-width: 1023px) {
  .facets section { grid-template-columns: minmax(0, 1fr); }
}
</style>
