import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export function useReceiptMotion(panel: Ref<HTMLDialogElement | undefined>, triggerSelector: string) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const motionDisabled = (dialog: HTMLDialogElement) =>
    reduced?.matches || dialog.closest('[data-motion="false"], [data-prism-scene="focus"], [data-prism-scene="eco"]')
  let origin: { x: number; y: number } | undefined
  let previousTrigger: HTMLElement | undefined
  let closing: Animation | undefined

  function rememberOrigin(event: MouseEvent) {
    if (panel.value?.open) return
    const trigger = event.target instanceof Element && event.target.closest<HTMLElement>(triggerSelector)
    previousTrigger = trigger || undefined
    origin = trigger && event.detail > 0 ? { x: event.clientX, y: event.clientY } : undefined
  }

  function reset() {
    closing = undefined
    if (panel.value) delete panel.value.dataset.print
  }

  function openPanel() {
    const dialog = panel.value
    if (!dialog) return
    const source = origin
    origin = undefined
    const receipt = dialog.dataset.modal === 'receipt'
    const animate = receipt && source && !motionDisabled(dialog)
    if (!dialog.open) {
      reset()
      if (animate) dialog.dataset.print = 'feed'
      // Safari leaves focus on the page when a button is clicked. Let the
      // native dialog remember the actual request row as its return target.
      if (receipt && previousTrigger?.isConnected && previousTrigger !== document.activeElement) {
        previousTrigger.focus({ preventScroll: true })
      }
      dialog.showModal()
    }
    dialog.scrollTop = 0
    if (!animate || !source) {
      reset()
      return
    }
    closing = undefined
    const bounds = dialog.getBoundingClientRect()
    const offsetX = (source.x - bounds.left - bounds.width / 2) * 0.055
    const offsetY = (source.y - bounds.top - bounds.height / 2) * 0.05
    dialog.style.setProperty('--feed-x', `${Math.min(28, Math.max(-28, offsetX))}px`)
    dialog.style.setProperty('--feed-y', `${Math.min(16, Math.max(-16, offsetY))}px`)
    dialog.dataset.print = 'issued'
  }

  function closePanel() {
    const dialog = panel.value
    if (!dialog?.open || closing) return
    if (!dialog.dataset.print || motionDisabled(dialog)) {
      dialog.close()
      return
    }
    dialog.dataset.print = 'retract'
    const slide = dialog.querySelector('.slip')?.getAnimations?.()[0]
    if (!slide) {
      dialog.close()
      return
    }
    closing = slide
    const finish = () => {
      if (closing === slide) dialog.close()
    }
    slide.finished.then(finish, finish)
  }

  function onClosed() {
    if (panel.value?.open) return
    reset()
    if (previousTrigger?.isConnected && document.activeElement === document.body) {
      previousTrigger.focus({ preventScroll: true })
    }
    previousTrigger = undefined
  }

  onMounted(() => {
    document.addEventListener('click', rememberOrigin, true)
    panel.value?.addEventListener('close', onClosed)
  })
  onBeforeUnmount(() => {
    closing = undefined
    document.removeEventListener('click', rememberOrigin, true)
    panel.value?.removeEventListener('close', onClosed)
  })
  return { openPanel, closePanel }
}
