<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import type { Column } from '@/components/common/types'
import type { Metric, UsageSort } from './useUserSort'

const props = defineProps<{ columns: Column[]; sort: UsageSort | null; header?: boolean }>()
const emit = defineEmits<{ cycle: [key: string, metric: Metric]; clear: [] }>()
const { t } = useI18n()
const id = useId()
const { trigger, panel, open, position, toggle, onKeydown, closeAndFocus } = useFloatingMenu({ width: 264, height: 320, teleported: true })
const active = computed(() => props.columns.find(c => c.key === props.sort?.key))
const label = computed(() => active.value?.label ?? (props.header ? props.columns[0].label : t('admin.users.columns.usage')))
function select(key: string, metric: Metric) {
  closeAndFocus()
  emit('cycle', key, metric)
}
</script>

<template>
  <div class="flex min-w-0 items-center gap-1">
    <button ref="trigger" type="button" :class="[header ? 'inline-flex min-h-11 items-center gap-1' : 'chip', { 'font-semibold': active }]"
      :data-on="!!active" :title="t('admin.users.sortAllMatchingUsers')" :aria-expanded="open" :aria-controls="open ? id : undefined"
      :data-test="header ? `usage-sort-trigger-${columns[0].key}` : 'usage-sort-options'" @click.stop="toggle" @keydown="onKeydown">
      <span class="whitespace-normal text-left">{{ label }}<template v-if="active && sort"> · {{ t(`admin.users.${sort.metric}`) }}</template></span>
      <Icon :name="active && sort ? (sort.order === 'desc' ? 'arrowDown' : 'arrowUp') : 'sort'" size="sm" />
      <span class="sr-only">{{ t('admin.users.sortBy') }}</span>
    </button>
    <button v-if="!header && active" class="btn btn-icon btn-ghost" type="button" :aria-label="`${t('common.clear')} · ${label}`" @click="emit('clear')">
      <Icon name="x" size="sm" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="id" ref="panel" class="dropdown overflow-y-auto overscroll-contain" :style="position" @keydown="onKeydown">
        <template v-for="column in columns" :key="column.key">
          <button v-for="metric in (['today', 'total'] as const)" :key="metric" type="button" class="dropdown-item justify-between"
            :aria-pressed="sort?.key === column.key && sort.metric === metric" :data-test="`usage-sort-${column.key}-${metric}`"
            @click.stop="select(column.key, metric)">
            <span><template v-if="!header">{{ column.label }} · </template>{{ t(`admin.users.${metric}`) }}</span>
            <Icon v-if="sort?.key === column.key && sort.metric === metric" :name="sort.order === 'desc' ? 'arrowDown' : 'arrowUp'" size="sm" />
          </button>
        </template>
      </div>
    </Teleport>
  </div>
</template>
