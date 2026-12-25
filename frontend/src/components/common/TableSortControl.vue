<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from './Select.vue'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{
  columns: Array<{ key: string; label: string }>
  sortKey?: string
  sortOrder?: 'asc' | 'desc'
  disabled?: boolean
}>(), { sortKey: '', sortOrder: 'asc', disabled: false })
const emit = defineEmits<{ select: [key: string]; toggle: [] }>()
const { t } = useI18n()
const options = computed(() => props.columns.map(column => ({
  value: column.key,
  label: column.label
})))
const directionLabel = computed(() => props.sortOrder === 'asc'
  ? t('common.sortDescending')
  : t('common.sortAscending'))
</script>

<template>
  <div class="workspace-sort-control" data-test="mobile-sort-controls">
    <label class="workspace-sort-label">
      <span class="workspace-sort-caption">{{ t('common.sort') }}</span>
      <Select
      class="workspace-sort-field"
      :model-value="sortKey"
      :options="options"
      :placeholder="t('common.sortDefault')"
      :aria-label="t('common.sort')"
      :searchable="false"
      :disabled="disabled"
      data-test="mobile-sort"
      @update:model-value="emit('select', String($event ?? ''))"
    />
    </label>
    <button
      type="button"
      class="workspace-sort-direction"
      :title="directionLabel"
      :aria-label="directionLabel"
      data-test="mobile-sort-direction"
      :disabled="disabled || !sortKey"
      @click="emit('toggle')"
    >
      <Icon :name="sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'" size="sm" />
    </button>
  </div>
</template>

<style scoped>
.workspace-sort-control {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  width: 100%;
  container-type: inline-size;
}
.workspace-sort-label { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; }
.workspace-sort-caption { flex-shrink: 0; color: var(--ritel-muted); font-size: var(--ritel-text-sm); }
.workspace-sort-field { flex: 1; min-width: 0; }
@container (max-width: 14rem) {
  /* Keep the selected field legible. Select retains its accessible name. */
  .workspace-sort-caption { display: none; }
}
.workspace-sort-direction {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  color: var(--ritel-muted);
  background: transparent;
  border: 0;
  border-radius: 0;
}
.workspace-sort-direction:hover { color: var(--ritel-fg); }
.workspace-sort-direction:disabled { opacity: .5; cursor: not-allowed; }
.workspace-sort-direction:focus-visible {
  outline: 2px solid var(--ritel-focus);
  outline-offset: 2px;
}
</style>
