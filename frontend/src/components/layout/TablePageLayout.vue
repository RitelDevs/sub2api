<template>
  <div ref="layoutRef" class="table-page-layout" :class="{ 'mobile-mode': isMobile, 'is-open': open }" :style="layoutStyle">
    <!-- 固定区域：操作按钮 -->
    <div v-if="$slots.actions" class="layout-section-fixed">
      <slot name="actions" />
    </div>

    <!-- 固定区域：搜索和过滤器 -->
    <div v-if="$slots.filters" class="layout-section-fixed table-filter-workspace">
      <div class="table-filter-content"><slot name="filters" /></div>
      <div ref="fallbackToolbarTarget" class="table-filter-tools" />
    </div>

    <!-- 滚动区域：表格 -->
    <div class="layout-section-scrollable">
      <div :class="open ? 'open-table-container' : 'card table-scroll-container'">
        <slot name="table" />
      </div>
    </div>

    <!-- 固定区域：分页器 -->
    <div v-if="$slots.pagination" class="layout-section-fixed">
      <slot name="pagination" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, provide, ref, onMounted, onUnmounted } from 'vue'

const props = withDefaults(defineProps<{ open?: boolean }>(), { open: true })
const fallbackToolbarTarget = ref<HTMLElement | null>(null)
const inlineToolbarTarget = ref<HTMLElement | null>(null)
const actionsTarget = ref<HTMLElement | null>(null)
const toolbarTarget = computed(() => inlineToolbarTarget.value || fallbackToolbarTarget.value)
provide('tableToolbarTarget', toolbarTarget)
provide('tableInlineToolbarTarget', inlineToolbarTarget)
provide('tableActionsTarget', actionsTarget)
const isMobile = ref(false)
const layoutRef = ref<HTMLElement | null>(null)
const availableHeight = ref<number>()
const layoutStyle = computed(() => props.open || isMobile.value ? { height: 'auto', minHeight: '0' }
  : availableHeight.value !== undefined ? { height: `${availableHeight.value}px`, minHeight: '0' } : undefined)
let observer: ResizeObserver | undefined
let frame = 0
function measure() {
  isMobile.value = window.innerWidth < 1024
  const element = layoutRef.value
  const main = element?.closest('main')
  if (!element || !main || isMobile.value || props.open) return
  const padding = parseFloat(getComputedStyle(main).paddingBottom) || 0
  const remaining = window.innerHeight - (element.getBoundingClientRect().top + window.scrollY) - padding
  // On short viewports controls may need normal page scrolling.
  availableHeight.value = remaining >= 240 ? Math.floor(remaining) : undefined
}
function scheduleMeasure() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(measure)
}
onMounted(() => {
  measure()
  window.addEventListener('resize', scheduleMeasure)
  observer = new ResizeObserver(scheduleMeasure)
  const main = layoutRef.value?.closest('main')
  if (main) observer.observe(main)
  void document.fonts?.ready.then(scheduleMeasure)
  scheduleMeasure()
})
onUnmounted(() => {
  window.removeEventListener('resize', scheduleMeasure)
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
</script>

<style scoped>
.table-page-layout { display: flex; height: calc(100dvh - var(--console-header-height, 100px) - 3rem); min-height: 420px; flex-direction: column; gap: var(--ritel-gap); }
.table-page-layout:is(.is-open, .mobile-mode) { height: auto; min-height: 0; }
.layout-section-fixed { flex-shrink: 0; }
.layout-section-scrollable { display: flex; min-height: 0; flex: 1; flex-direction: column; }
.is-open .layout-section-scrollable { display: block; flex: none; }
.open-table-container { min-width: 0; }
/* 表格自己就是分段列表，外面不再套一层卡片。 */
.table-scroll-container { display: flex; height: 100%; flex-direction: column; overflow: hidden; border-radius: 26px; background: transparent; }
.table-scroll-container :deep(.table-wrapper) { flex: 1; overflow: auto; scrollbar-gutter: stable; }
.table-scroll-container :deep(table) { display: table; width: 100%; min-width: max-content; }
.table-scroll-container :deep(th) { padding: 12px 18px; text-align: left; }
.table-scroll-container :deep(td) { padding: 14px 18px; font-size: .9375rem; }
.mobile-mode .table-scroll-container { height: auto; overflow: visible; }
.mobile-mode .layout-section-fixed > :deep(.flex) { flex-wrap: wrap; justify-content: flex-start; }
.mobile-mode .layout-section-scrollable { min-height: fit-content; flex: none; }
.mobile-mode .table-scroll-container :deep(table) { min-width: 100%; }
</style>
