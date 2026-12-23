<template>
  <!-- 面板的 id 由页面按 `${id}-panel-${key}` 给出，这里的标签 id 与它对应。 -->
  <div ref="tablist" class="button-group is-scrollable" data-test="console-tabs" role="tablist" :aria-label="label">
    <button
      v-for="(item, index) in items"
      :id="`${id}-tab-${item.key}`"
      :key="item.key"
      type="button"
      role="tab"
      :aria-selected="modelValue === item.key"
      :aria-controls="`${id}-panel-${item.key}`"
      :tabindex="modelValue === item.key ? 0 : -1"
      @click="emit('update:modelValue', item.key)"
      @keydown="onKeydown($event, index)"
    >
      {{ item.label }}<slot name="after-tab" :item="item" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

const props = defineProps<{ id: string; label: string; modelValue: string; items: { key: string; label: string }[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const tablist = ref<HTMLElement | null>(null)

/** 窄屏上标签排会横向滚动，选中的那个要露出来。 */
function reveal() {
  const list = tablist.value
  const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]')
  if (list && tab) list.scrollLeft = tab.offsetLeft - list.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2
}
onMounted(reveal)
watch(() => props.modelValue, reveal, { flush: 'post' })

function onKeydown(event: KeyboardEvent, index: number) {
  const last = props.items.length - 1
  const next = event.key === 'ArrowRight' ? (index + 1) % props.items.length
    : event.key === 'ArrowLeft' ? (index + last) % props.items.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1
  if (next < 0) return
  event.preventDefault()
  emit('update:modelValue', props.items[next].key)
  void nextTick(() => tablist.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus())
}
</script>
