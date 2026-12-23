<template>
  <Teleport to="body">
    <div
      ref="stack"
      popover="manual"
      class="console-toast-stack pointer-events-none fixed inset-0 z-[9999] overflow-y-auto space-y-3"
      aria-live="polite"
      aria-atomic="true"
    >
      <TransitionGroup
        enter-active-class="toast-enter"
        enter-from-class="opacity-0 -translate-y-6 scale-95"
        enter-to-class="opacity-100"
        leave-active-class="transition ease-in duration-200"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0 -translate-y-2"
      >
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="console-toast-card pointer-events-auto ml-auto w-full max-w-md min-w-0 overflow-hidden"
          :data-type="toast.type"
        >
          <div class="p-4">
            <div class="flex items-start gap-2 sm:gap-3">
              <!-- Icon -->
              <BrandShape class="toast-mark" :shape="markShape(toast.type)" :size="40"><Icon :name="getToastIconName(toast.type)" size="md" :stroke-width="2" aria-hidden="true" /></BrandShape>

              <!-- Content -->
              <div class="min-w-0 flex-1 self-center text-pretty max-sm:text-[15px] max-h-[calc(100dvh-8rem)] overflow-y-auto [overflow-wrap:anywhere]">
                <p v-if="toast.title" class="font-semibold">
                  {{ toast.title }}
                </p>
                <p
                  :class="toast.title && 'mt-0.5 opacity-90'"
                >
                  {{ toast.message }}
                </p>
              </div>

              <!-- Close button -->
              <button
                @click="removeToast(toast.id)"
                type="button"
                class="-my-0.5 -mr-1 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full opacity-70 transition-opacity hover:opacity-100"
                :aria-label="t('common.close')"
              >
                <Icon name="x" size="sm" />
              </button>
            </div>
          </div>

          <!-- Progress bar -->
          <div v-if="toast.duration" class="mx-6 mb-2 h-1">
            <div
              class="toast-progress h-full rounded-full bg-current opacity-30"
              :style="{ animationDuration: `${toast.duration}ms` }"
            ></div>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import type { BrandShapeName } from '@/brand/shapes'
import { useAppStore } from '@/stores/app'

const appStore = useAppStore()
const { t } = useI18n()

const toasts = computed(() => appStore.toasts)
const stack = ref<HTMLElement | null>(null)

// Keep the live region above teleported menus without competing with their z-index.
// Older browsers retain the fixed, body-mounted stack.
onMounted(() => {
  // Tests and embedded hosts can mount the app before attaching its root.
  if (stack.value?.isConnected) stack.value.showPopover?.()
})

const getToastIconName = (type: string): 'checkCircle' | 'xCircle' | 'exclamationTriangle' | 'infoCircle' => {
  switch (type) {
    case 'success':
      return 'checkCircle'
    case 'error':
      return 'xCircle'
    case 'warning':
      return 'exclamationTriangle'
    case 'info':
    default:
      return 'infoCircle'
  }
}

const markShape = (type: string): BrandShapeName =>
  type === 'success' ? 'clover' : type === 'error' ? 'gem' : type === 'warning' ? 'sunny' : 'cookie9'

const removeToast = (id: string) => {
  appStore.hideToast(id)
}
</script>

<style scoped>
.toast-enter { transition: transform var(--ritel-move-def), opacity var(--ritel-duration-fx); }
.console-toast-card { --mark: var(--ritel-blue-mid); border-radius: 28px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); box-shadow: var(--ritel-lift); }
.console-toast-card[data-type='success'] { --mark: var(--ritel-leaf-mid); background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.console-toast-card[data-type='warning'] { --mark: var(--ritel-gold-mid); background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.console-toast-card[data-type='error'] { --mark: rgb(var(--ritel-red-200)); background: rgb(var(--ritel-red-100)); color: rgb(var(--ritel-red-900)); }
.dark .console-toast-card[data-type='error'] { --mark: rgb(var(--ritel-red-700)); background: rgb(var(--ritel-red-900)); color: rgb(var(--ritel-red-100)); }
.toast-mark { background: var(--mark); color: inherit; }
.console-toast-stack {
  /* Scroll at the viewport edge so only the viewport can clip a card's shadow. */
  width: auto;
  height: 100dvh;
  margin: 0;
  border: 0;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right))
    max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: transparent;
  overscroll-behavior: contain;
}
.toast-progress {
  width: 100%;
  animation-name: toast-progress-shrink;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

@keyframes toast-progress-shrink {
  from {
    width: 100%;
  }
  to {
    width: 0%;
  }
}
</style>
