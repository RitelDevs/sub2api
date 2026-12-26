<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="show"
        class="modal-overlay"
        :class="{ 'drawer-overlay': placement === 'right', 'fullscreen-overlay': fullscreen }"
        :style="zIndexStyle"
        :aria-labelledby="dialogId"
        :aria-describedby="description ? dialogId + '-description' : undefined"
        role="dialog"
        aria-modal="true"
        @mousedown="handleOverlayMousedown"
        @mouseup="handleOverlayMouseup"
        @click.self="handleClose"
      >
        <!-- Modal panel -->
        <div ref="dialogRef" tabindex="-1" :class="['modal-content', widthClasses, contentClass, { 'drawer-content': placement === 'right', 'modal-fullscreen': fullscreen }]" @click.stop>
          <!-- Header -->
          <div class="modal-header">
            <AppHeading variant="dialog" as="h2" :id="dialogId" class="modal-title">
              {{ title }}
            </AppHeading>
            <button
              v-if="showCloseButton"
              type="button"
              @click="emit('close')"
              class="modal-close"
              :aria-label="t('common.close')"
            >
              <Icon name="x" size="md" />
            </button>
          </div>

          <!-- Body -->
          <div ref="modalBodyRef" class="modal-body" :class="bodyClass">
            <p v-if="description" :id="dialogId + '-description'" class="mb-5 text-ink-muted">{{ description }}</p>
            <slot></slot>
          </div>

          <!-- Footer -->
          <div v-if="$slots.footer" class="modal-footer">
            <slot name="footer"></slot>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts">
let dialogIdCounter = 0
</script>

<script setup lang="ts">
import { computed, watch, ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from './AppHeading.vue'
import { useModalLifecycle, provideModalContext } from '@/composables/overlayLifecycle'

// 生成唯一ID以避免多个对话框时ID冲突
const dialogId = `modal-title-${++dialogIdCounter}`
const { t } = useI18n()

// 焦点管理
const dialogRef = ref<HTMLElement | null>(null)
const modalBodyRef = ref<HTMLElement | null>(null)


type DialogWidth = 'narrow' | 'normal' | 'wide' | 'extra-wide' | 'full'

interface Props {
  show: boolean
  title: string
  description?: string
  width?: DialogWidth
  placement?: 'center' | 'right'
  closeOnEscape?: boolean
  closeOnClickOutside?: boolean
  showCloseButton?: boolean
  zIndex?: number
  fullscreen?: boolean
  /** Optional per-dialog layout overrides; native defaults stay unchanged. */
  contentClass?: string
  bodyClass?: string
}

interface Emits {
  (e: 'close'): void
}

const props = withDefaults(defineProps<Props>(), {
  width: 'normal',
  placement: 'center',
  closeOnEscape: true,
  closeOnClickOutside: false,
  showCloseButton: true,
  zIndex: 50,
  fullscreen: false
})

const emit = defineEmits<Emits>()
provideModalContext(computed(() => props.show))

// Custom z-index style (overrides the default z-50 from CSS)
const zIndexStyle = computed(() => {
  return props.zIndex !== 50 ? { zIndex: props.zIndex } : undefined
})

const widthClasses = computed(() => {
  // Width guidance: narrow=confirm/short prompts, normal=standard forms,
  // wide=multi-section forms or rich content, extra-wide=analytics/tables,
  // full=full-screen or very dense layouts.
  const widths: Record<DialogWidth, string> = {
    narrow: 'max-w-md',
    normal: 'max-w-lg',
    wide: 'w-full sm:max-w-2xl md:max-w-3xl lg:max-w-4xl',
    'extra-wide': 'w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl',
    full: 'w-full sm:max-w-4xl md:max-w-5xl lg:max-w-6xl xl:max-w-7xl'
  }
  return widths[props.width]
})

// 只有在遮罩上按下、也在遮罩上松开，才算点击空白处。在面板里拖选文字、松手落在遮罩上时，
// 浏览器同样会把 click 派发给遮罩（按下和松开目标的共同祖先），不能因此关掉对话框。
let pressStartedOnOverlay = false
let pressEndedOnOverlay = false

const handleOverlayMousedown = (event: MouseEvent) => {
  pressStartedOnOverlay = event.target === event.currentTarget
}

const handleOverlayMouseup = (event: MouseEvent) => {
  pressEndedOnOverlay = event.target === event.currentTarget
}

const handleClose = () => {
  const clickedOverlay = pressStartedOnOverlay && pressEndedOnOverlay
  pressStartedOnOverlay = false
  pressEndedOnOverlay = false
  if (props.closeOnClickOutside && clickedOverlay) {
    emit('close')
  }
}

const lifecycle = useModalLifecycle({
  root: () => dialogRef.value,
  escape: () => emit('close'),
  canEscape: () => props.closeOnEscape,
  zIndex: () => props.zIndex
})
watch(() => props.show, async isOpen => {
  if (isOpen) {
    lifecycle.open()
    await nextTick()
    if (!props.show) return
    if (modalBodyRef.value) modalBodyRef.value.scrollTop = 0
    lifecycle.focus()
  } else lifecycle.close()
}, { immediate: true, flush: 'sync' })
</script>

<style scoped>
/* 抽屉贴着右边、四角都圆；手机上从底部升起。 */
.modal-overlay.drawer-overlay { align-items: stretch; justify-content: flex-end; }
.modal-overlay.fullscreen-overlay { padding: 0; }
.modal-content.drawer-content { height: 100%; max-height: none; margin: 0; }
.modal-enter-from .drawer-content, .modal-leave-to .drawer-content { transform: translateX(80px); }
.modal-fullscreen { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
@media (max-width: 767px) {
  .modal-enter-from .drawer-content, .modal-leave-to .drawer-content { transform: translateY(80px); }
}
@media (max-height: 480px) {
  .modal-header, .modal-footer { padding-block: 8px; }
  .modal-footer { max-height: 40dvh; overflow-y: auto; overscroll-behavior: contain; }
}
</style>
