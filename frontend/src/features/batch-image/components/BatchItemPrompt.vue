<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { popoverLayout } from '@/utils/floatingPanel'

const props = defineProps<{ text?: string | null }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const text = computed(() => props.text?.trim() || '')
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const open = ref(false)
const style = ref<Record<string, string>>()
let timer: ReturnType<typeof setTimeout> | undefined
let restoring = false

function clear() { clearTimeout(timer) }
function close() {
  clear()
  open.value = false
}
useOwnedPopover(open, {
  root: () => panel.value, trigger: () => trigger.value,
  close() {
    // Escape restores focus synchronously. Do not reopen the prompt during that focus event.
    restoring = true
    close()
    void nextTick(() => { restoring = false })
  },
})
function show() {
  clear()
  if (restoring || open.value || !trigger.value?.isConnected) return
  style.value = popoverLayout(trigger.value.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, 440, 260)
  open.value = true
}
function hover(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  clear()
  timer = setTimeout(show, 520)
}
function leave(event: PointerEvent | FocusEvent) {
  if ('pointerType' in event && event.pointerType === 'touch') return
  clear()
  timer = setTimeout(close, 180)
}
watch(open, (visible, _, cleanup) => {
  if (!visible) return
  function outside(event: Event) {
    if (event.target instanceof Node && panel.value?.contains(event.target)) return
    if (event.type !== 'scroll' && event.target === trigger.value) return
    close()
  }
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('resize', close)
  window.addEventListener('scroll', outside, true)
  cleanup(() => {
    document.removeEventListener('pointerdown', outside, true)
    window.removeEventListener('resize', close)
    window.removeEventListener('scroll', outside, true)
  })
})
onScopeDispose(clear)
</script>

<template>
  <button v-if="text && text !== '-'" ref="trigger" type="button" class="batch-prompt-trigger min-h-11 w-full truncate rounded-[14px] px-1 text-left hover:bg-surface-3"
    :aria-expanded="open" @pointerenter="hover" @pointerleave="leave" @focus="show" @blur="leave" @click.stop="show">{{ text }}</button>
  <span v-else>–</span>
  <Teleport to="body">
    <div v-if="open" ref="panel" class="batch-prompt-popover dropdown flex flex-col gap-1 overscroll-contain !p-3 text-sm text-ink" :style="style"
      @pointerenter="clear" @pointerleave="leave" @focusin="clear" @focusout="leave">
      <div class="flex shrink-0 items-center justify-between gap-2">
        <span class="text-ink-muted">{{ t('batchImage.promptPopover.title') }}</span>
        <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="copyToClipboard(text, t('batchImage.promptPopover.copied'))">{{ t('common.copy') }}</button>
      </div>
      <p class="min-h-0 max-h-48 select-text overflow-y-auto overscroll-contain whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]">{{ text }}</p>
    </div>
  </Teleport>
</template>
