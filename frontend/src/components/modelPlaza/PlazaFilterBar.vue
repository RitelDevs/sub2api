<template>
  <div class="filters" :class="{ expanded }" data-field-role="filter">
    <section v-for="section in chips" :key="section.id" :aria-label="section.label">
      <h3 v-if="expanded" class="mb-2 font-semibold">{{ section.label }}</h3>
      <div class="filter-chips" :class="{ 'scrollbar-hide': !expanded }">
        <button
          v-for="option in section.options" :key="option.id" type="button" class="chip"
          :data-filter="section.id" :aria-pressed="filters[section.id] === option.id" :disabled="option.disabled && filters[section.id] !== option.id"
          @click="toggle(section.id, option.id)"
        >
          <PlatformIcon v-if="section.id === 'platform' && option.id" :platform="option.id as GroupPlatform" size="sm" />
          <span class="min-w-0 [overflow-wrap:anywhere]">{{ option.label }}</span>
          <span v-if="option.rate != null" class="ml-auto shrink-0 text-sm tabular-nums">
            <span class="sr-only">{{ t('modelPlaza.filters.rateLabel') }}</span>{{ option.rate }}×
          </span>
          <span v-else-if="option.count != null" class="ml-auto text-sm tabular-nums">{{ option.count }}</span>
        </button>
      </div>
    </section>
    <div v-if="!expanded" class="filter-row">
      <SearchInput v-model="search" class="filter-search" :label="searchLabel" :placeholder="searchLabel" />
      <Select
        v-for="section in selects" :key="section.id" v-model="filters[section.id]" class="filter-select" :data-testid="`plaza-filter-${section.id}`" :aria-label="section.label"
        :options="[{ value: '', label: section.label }, ...section.options.map(option => ({ value: option.id, label: option.label, disabled: option.disabled }))]"
      />
      <button v-if="active" type="button" class="btn btn-ghost btn-sm" @click="$emit('reset')">{{ t('common.reset') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import type { GroupPlatform } from '@/types'
import type { PlazaFilterSection } from './plazaCatalog'

const props = defineProps<{ sections: PlazaFilterSection[]; searchLabel?: string; catalogTotal?: number }>()
defineEmits<{ reset: [] }>()
const filters = defineModel<Record<string, string>>({ required: true })
const search = defineModel<string>('search', { default: '' })
const { t } = useI18n()
// V2 的三个维度全部展开，V1 仍用平台按钮和联动下拉。
const expanded = computed(() => props.catalogTotal != null)
const chips = computed<PlazaFilterSection[]>(() => props.sections
  .filter(section => expanded.value || section.id === 'platform')
  .map(section => ({ ...section, options: [
    { id: '', label: t('modelPlaza.filters.all'), count: section.id === 'group' ? undefined : props.catalogTotal },
    ...section.options
  ] })))
const selects = computed(() => props.sections.filter(section => section.id !== 'platform' && section.options.length > 1))
const active = computed(() => !!search.value.trim() || Object.values(filters.value).some(Boolean))

function toggle(key: string, value: string) {
  filters.value = { ...filters.value, [key]: filters.value[key] === value ? '' : value }
}
</script>

<style scoped>
.filters { display: grid; min-width: 0; gap: 10px; }
.filters section { min-width: 0; }
.filter-chips { display: flex; gap: 6px; }
.filters:not(.expanded) .filter-chips { overflow-x: auto; }
.filter-chips .chip { flex: none; }
.expanded { gap: 20px; }
.expanded .filter-chips { flex-direction: column; gap: 4px; }
.expanded .chip { width: 100%; padding-block: 6px; text-align: left; white-space: normal; }
.chip:disabled { cursor: not-allowed; opacity: .4; }
.filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.filter-search { width: auto; flex: 1 1 260px; max-width: 420px; }
.filter-select { width: 148px; }
@media (max-width: 767px) {
  .filter-chips .chip, .filter-row .btn { min-height: 44px; }
  .filters:not(.expanded) .filter-chips { margin-inline: -14px; padding-inline: 14px; }
  .filter-search { max-width: none; flex-basis: 100%; }
  .filter-select { width: auto; flex: 1 1 30%; }
}
</style>
