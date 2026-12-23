<template>
  <div class="filters" data-field-role="filter">
    <div v-for="section in chips" :key="section.id" class="filter-chips scrollbar-hide" role="group" :aria-label="section.label">
      <button
        v-for="option in [{ id: '', label: t('modelPlaza.filters.all') }, ...section.options]" :key="option.id" type="button" class="chip"
        :data-filter="section.id" :aria-pressed="filters[section.id] === option.id" :disabled="option.disabled && filters[section.id] !== option.id"
        @click="filters[section.id] = filters[section.id] === option.id ? '' : option.id"
      >
        <PlatformIcon v-if="option.id" :platform="option.id as GroupPlatform" size="sm" />{{ option.label }}
      </button>
    </div>
    <div class="filter-row">
      <SearchInput v-model="search" class="filter-search" :label="searchLabel" :placeholder="searchLabel" />
      <Select
        v-for="section in selects" :key="section.id" v-model="filters[section.id]" class="filter-select" :data-testid="`plaza-filter-${section.id}`" :aria-label="section.label"
        :options="[{ value: '', label: section.label }, ...section.options.map(option => ({ value: option.id, label: option.count == null ? option.label : `${option.label} (${option.count})`, disabled: option.disabled }))]"
      />
      <button v-if="active" type="button" class="btn btn-ghost btn-sm" @click="$emit('reset')">{{ t('common.reset') }}</button>
      <div class="filter-tools"><slot /></div>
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

const props = defineProps<{ sections: PlazaFilterSection[]; searchLabel: string }>()
defineEmits<{ reset: [] }>()
/** 平台是第一眼要分的，直接列出来；其余维度收进下拉。空串表示不限。 */
const filters = defineModel<Record<string, string>>({ required: true })
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const chips = computed(() => props.sections.filter(section => section.id === 'platform'))
const selects = computed(() => props.sections.filter(section => section.id !== 'platform' && section.options.length > 1))
const active = computed(() => !!search.value.trim() || Object.values(filters.value).some(Boolean))
</script>

<style scoped>
.filters { display: grid; min-width: 0; gap: 10px; }
.filter-chips { display: flex; gap: 6px; overflow-x: auto; }
.filter-chips .chip { flex: none; }
.chip:disabled { cursor: not-allowed; opacity: .4; }
.filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.filter-search { width: auto; flex: 1 1 260px; max-width: 420px; }
.filter-select { width: 148px; }
.filter-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-left: auto; }
.filter-tools:empty { display: none; }
@media (max-width: 767px) {
  .filter-chips .chip, .filter-row .btn { min-height: 44px; }
  .filter-chips { margin-inline: -14px; padding-inline: 14px; }
  .filter-search { max-width: none; flex-basis: 100%; }
  .filter-select { width: auto; flex: 1 1 30%; }
  .filter-tools { width: 100%; margin-left: 0; }
}
</style>
