<template>
  <button
    ref="trigger" type="button" class="btn btn-secondary btn-icon"
    :title="t('common.columnSettings')" :aria-label="t('common.columnSettings')"
    :aria-expanded="open" :aria-controls="panelId" aria-haspopup="dialog" @click="open = !open"
  >
    <svg class="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m6-16v16" />
    </svg>
  </button>
  <Teleport to="body">
    <div v-if="open" :id="panelId" ref="panel" role="dialog" tabindex="-1"
      :aria-label="t('common.columnSettings')"
      class="column-settings-panel fixed z-[9999] flex flex-col overflow-hidden rounded-[26px] bg-surface-2 [box-shadow:var(--ritel-lift)]"
      :style="position"
    >
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 pb-1 pt-4">
        <span class="min-w-0 [overflow-wrap:anywhere] font-semibold">{{ primaryHeading }}</span>
        <button type="button" class="btn btn-secondary btn-sm" @click="emit('reset')">{{ t('common.resetColumns') }}</button>
      </div>
      <span :id="hintId" class="sr-only">{{ t('common.columnKeyboard') }}</span>
      <ColumnDrag v-model="draggableColumns" class="min-h-0 overflow-y-auto overscroll-contain p-2">
        <div v-for="(column, index) in draggableColumns" :key="column.key"
          class="flex items-center gap-2 rounded-[18px] px-2 py-1 hover:bg-surface-4"
        >
          <button type="button" class="column-drag-handle flex h-11 w-11 shrink-0 touch-none cursor-grab items-center justify-center text-gray-500 active:cursor-grabbing"
            :data-column-key="column.key" :aria-label="t('common.moveColumn', { column: column.label })" :aria-describedby="hintId"
            @keydown.up.prevent="move(index, -1)" @keydown.down.prevent="move(index, 1)"
            @keydown.home.prevent="move(index, -index)" @keydown.end.prevent="move(index, draggableColumns.length - 1 - index)"
          >
            <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden="true">
              <circle v-for="n in 6" :key="n" :cx="n % 2 ? 4 : 10" :cy="Math.ceil(n / 2) * 6 - 3" r="1.3" />
            </svg>
          </button>
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1 text-sm">
            <input type="checkbox"
              :checked="!hiddenColumns.has(column.key) || requiredColumns.includes(column.key)"
              :disabled="requiredColumns.includes(column.key)" @change="emit('toggle', column.key)"
            />
            <span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{{ column.label }}</span>
          </label>
        </div>
      </ColumnDrag>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { onClickOutside, useEventListener } from '@vueuse/core'
import ColumnDrag from './ColumnDrag.vue'
import { useI18n } from 'vue-i18n'
import type { Column } from './types'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { popoverLayout } from '@/utils/floatingPanel'

const props = withDefaults(defineProps<{
  columns: Column[]
  hiddenColumns: Set<string>
  requiredColumns?: string[]
}>(), { requiredColumns: () => [] })
const emit = defineEmits<{ toggle: [key: string]; reorder: [keys: string[]]; reset: [] }>()
const { t } = useI18n()
const primaryHeading = computed(() => t('consoleFields.mainRowColumns'))
const panelId = useId()
const hintId = useId()
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const open = ref(false)
useOwnedPopover(open, { root: () => panel.value, trigger: () => trigger.value, close: () => { open.value = false } })
const position = ref<ReturnType<typeof popoverLayout>>()
const draggableColumns = computed({
  get: () => props.columns.filter(column => column.key !== 'select'),
  set: columns => emit('reorder', columns.map(column => column.key))
})
function place() {
  const rect = trigger.value?.getBoundingClientRect()
  if (!rect) return
  const layout = popoverLayout(rect, { width: window.innerWidth, height: window.innerHeight }, 360, 240)
  position.value = { ...layout, maxHeight: `${Math.min(480, Number.parseFloat(layout.maxHeight))}px` }
}
function close() { open.value = false }
async function move(index: number, delta: number) {
  const columns = [...draggableColumns.value]
  const target = index + delta
  if (target < 0 || target >= columns.length || target === index) return
  const column = columns.splice(index, 1)[0]!
  columns.splice(target, 0, column)
  emit('reorder', columns.map(item => item.key))
  await nextTick()
  if (!open.value) return
  Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('[data-column-key]') ?? [])
    .find(button => button.dataset.columnKey === column.key)?.focus()
}
watch(open, async value => {
  if (!value) return
  place()
  await nextTick()
  panel.value?.focus()
})
onClickOutside(panel, () => close(), { ignore: [trigger] })
useEventListener(window, 'resize', () => { if (open.value) place() })
useEventListener(window, 'scroll', () => { if (open.value) place() }, true)
</script>
