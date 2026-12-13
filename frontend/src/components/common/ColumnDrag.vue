<template>
  <component :is="canMove ? 'tr' : 'div'" ref="root">
    <slot />
    <DragBinding />
  </component>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, ref } from 'vue'
import type { UseDraggableOptions } from 'vue-draggable-plus'
import { isChunkLoadFailure } from '@/utils/routeLoadRecovery'
import type { Column } from './types'

const props = defineProps<{
  canMove?: (event: { related: HTMLElement; dragged: HTMLElement }) => boolean
  disabled?: boolean
}>()
const columns = defineModel<Column[]>({ required: true })
const root = ref<HTMLElement>()
const options = computed<UseDraggableOptions<Column>>(() => props.canMove ? {
  handle: '.table-column-drag-handle',
  draggable: 'th[data-column-key]',
  direction: 'horizontal',
  forceFallback: true,
  fallbackOnBody: true,
  animation: 150,
  disabled: props.disabled,
  onMove: props.canMove,
} : {
  handle: '.column-drag-handle',
  animation: 150,
  delay: 120,
  delayOnTouchOnly: true,
})

// Keep the header, focus and keyboard controls mounted while pointer support loads.
// The child owns the sortable instance and disposes it on close or viewport change.
const DragBinding = defineAsyncComponent(async () => {
  try {
    const { useDraggable } = await import('vue-draggable-plus')
    return defineComponent(() => {
      useDraggable(root, columns, options)
      return () => null
    })
  } catch (error) {
    if (!isChunkLoadFailure(error)) throw error
    return () => null
  }
})
</script>
