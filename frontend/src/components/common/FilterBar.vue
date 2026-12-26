<template>
  <form class="filter-bar" data-field-role="filter" @submit.prevent="emit('submit')">
    <div class="filter-bar-row">
      <slot />
      <button v-if="$slots.more" type="button" class="btn btn-secondary filter-bar-toggle" :aria-expanded="open" :aria-controls="panelId" @click="open = !open">
        <Icon name="filter" size="sm" />{{ t('common.filter') }}<span v-if="active" class="filter-bar-count">{{ active }}</span>
      </button>
      <div class="filter-bar-tools">
        <TableToolbarTarget />
        <slot name="tools" />
      </div>
    </div>
    <fieldset v-if="$slots.more" v-show="open" :id="panelId" :disabled="disabled" class="filter-bar-panel">
      <slot name="more" />
      <div class="filter-bar-actions">
        <button v-if="resettable" type="button" class="btn btn-ghost" @click="emit('reset')">{{ t('common.reset') }}</button>
        <button v-if="submittable" type="submit" class="btn btn-tonal" data-test="apply-filters">{{ t('common.apply') }}</button>
      </div>
    </fieldset>
  </form>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import TableToolbarTarget from './TableToolbarTarget.vue'

/**
 * 列表页的筛选栏。常用的一两项直接放默认插槽，其余放 #more，收在「筛选」后面。
 * 列设置自动落在这一行的右端；刷新、导出这类工具放 #tools。
 */
const props = withDefaults(defineProps<{
  /** 收起的筛选里有几项在生效。 */
  active?: number
  disabled?: boolean
  resettable?: boolean
  submittable?: boolean
  expanded?: boolean
}>(), { active: 0, resettable: true, submittable: true })
const emit = defineEmits<{ submit: []; reset: [] }>()
const { t } = useI18n()
const open = ref(props.expanded || props.active > 0)
const panelId = useId()
</script>

<style scoped>
.filter-bar { display: grid; min-width: 0; gap: 8px; }
.filter-bar-row { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 8px; }
.filter-bar-row > :deep(:is(.select, .input, label)) { width: auto; min-width: 9.5rem; flex: 0 1 11rem; }
.filter-bar-row > :deep(.filter-bar-search) { flex: 1 1 16rem; max-width: 24rem; }
.filter-bar-toggle[aria-expanded='true'] { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.filter-bar-count { display: inline-grid; min-width: 22px; height: 22px; padding: 0 6px; place-items: center; border-radius: 11px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); font-size: .8125rem; }
.filter-bar-toggle[aria-expanded='true'] .filter-bar-count { background: var(--ritel-surface-1); }
.filter-bar-tools { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.filter-bar-tools :deep(.inline-table-tools) { flex: none; }
.filter-bar-panel { display: grid; min-width: 0; grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr)); align-items: end; gap: 14px 12px; margin: 0; padding: 20px 22px; border: 0; border-radius: 28px; background: var(--ritel-surface-1); }
.filter-bar-panel > :deep(label) { display: grid; min-width: 0; gap: 6px; color: var(--ritel-muted); font-size: .875rem; }
.filter-bar-panel > :deep(label .input) { color: var(--ritel-fg); }
.filter-bar-actions { display: flex; justify-content: flex-end; gap: 8px; grid-column: -2 / -1; }
.filter-bar-actions:empty { display: none; }
@media (max-width: 600px) {
  .filter-bar-row > :deep(:is(.select, .input, label)) { flex: 1 1 8rem; min-width: 0; }
  .filter-bar-row > :deep(.filter-bar-search) { flex-basis: 100%; max-width: none; }
  .filter-bar-panel { grid-template-columns: 1fr 1fr; padding: 18px; }
  .filter-bar-actions { grid-column: 1 / -1; }
}
</style>
