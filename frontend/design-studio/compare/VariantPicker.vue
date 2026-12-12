<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { variants, type Variant } from './book'

const props = defineProps<{ selected: Variant }>()
const emit = defineEmits<{ select: [id: Variant]; replay: [] }>()
const picker = ref<HTMLElement>()
const ready = ref(false)
const highlightStyle = ref({ width: '0px', transform: 'translateX(0px)' })
function measure() {
  const active = picker.value?.querySelector<HTMLButtonElement>('[data-active]')
  if (active)
    highlightStyle.value = {
      width: `${active.offsetWidth}px`,
      transform: `translateX(${active.offsetLeft}px)`,
    }
}
function keyboard(event: KeyboardEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
  const target = event.target as HTMLElement
  if (
    target.isContentEditable ||
    target.closest('input,textarea,select,dialog,[role="slider"],[role="tablist"]')
  )
    return
  const index = variants.findIndex((item) => item.id === props.selected)
  let next = Number(event.key) - 1
  if (event.key === 'ArrowRight') next = (index + 1) % variants.length
  if (event.key === 'ArrowLeft') next = (index + variants.length - 1) % variants.length
  if (variants[next]) {
    event.preventDefault()
    emit('select', variants[next].id)
  } else if (event.key.toLowerCase() === 'r') emit('replay')
}
watch(
  () => props.selected,
  () => nextTick(measure),
)
onMounted(() => {
  measure()
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      ready.value = true
    }),
  )
  window.addEventListener('resize', measure)
  document.addEventListener('keydown', keyboard)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  document.removeEventListener('keydown', keyboard)
})
</script>

<template>
  <nav ref="picker" class="proto-picker" aria-label="Prototype variants" :data-ready="ready || undefined">
    <span class="proto-picker-highlight" aria-hidden="true" :style="highlightStyle" />
    <button
      v-for="(item, index) in variants"
      :key="item.id"
      class="proto-picker-item"
      :data-active="item.id === selected || undefined"
      :aria-current="item.id === selected ? 'true' : undefined"
      :aria-keyshortcuts="String(index + 1)"
      :title="`${index + 1} · ${item.name}`"
      @click="emit('select', item.id)"
    >
      {{ item.name }}
    </button>
    <span class="proto-picker-divider" aria-hidden="true" />
    <button
      class="proto-picker-item proto-picker-replay"
      aria-label="Replay animation (R)"
      title="重播动效 (R)"
      @click="emit('replay')"
    >
      ↻
    </button>
  </nav>
</template>

<style scoped>
.proto-picker {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 10, 10, 0.82);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.08) inset,
    0 8px 24px rgba(0, 0, 0, 0.24),
    0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 13px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}
.proto-picker-highlight {
  position: absolute;
  top: 4px;
  left: 0;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
}
.proto-picker[data-ready] .proto-picker-highlight {
  transition:
    transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
    width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}
@media (prefers-reduced-motion: reduce) {
  .proto-picker[data-ready] .proto-picker-highlight {
    transition: none;
  }
}
.proto-picker-item {
  position: relative;
  display: flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font: inherit;
  cursor: pointer;
  transition:
    color 150ms ease-out,
    transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
@media (hover: hover) and (pointer: fine) {
  .proto-picker-item:hover {
    color: rgba(255, 255, 255, 0.85);
  }
}
.proto-picker-item:active {
  transform: scale(0.97);
}
.proto-picker-item:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.4);
  outline-offset: 2px;
}
.proto-picker-item[data-active] {
  color: #fff;
}
.proto-picker-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
}
.proto-picker-replay {
  padding: 0 10px;
  font-size: 14px;
}
.proto-picker[data-position='top'] {
  bottom: auto;
  top: 24px;
}
</style>
