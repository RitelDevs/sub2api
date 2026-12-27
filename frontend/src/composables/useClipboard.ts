import { getCurrentScope, onScopeDispose, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { i18n } from '@/i18n'

const { t } = i18n.global

/**
 * 检测是否支持 Clipboard API（需要安全上下文：HTTPS/localhost）
 */
function isClipboardSupported(): boolean {
  return !!(navigator.clipboard && window.isSecureContext)
}

/**
 * 降级方案：使用 textarea + execCommand
 * 使用 textarea 而非 input，以正确处理多行文本
 */
function fallbackCopy(text: string): boolean {
  const previous = document.activeElement
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', 'true')
  textarea.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none'
  document.body.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, textarea.value.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    const restore = document.activeElement === textarea && previous instanceof HTMLElement && previous.isConnected
    textarea.remove()
    if (restore) previous.focus({ preventScroll: true })
  }
}

export function useClipboard() {
  const appStore = useAppStore()
  const copied = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let feedbackId: string | undefined
  let attempt = 0
  if (getCurrentScope()) onScopeDispose(() => {
    clearTimeout(timer)
    attempt++
  })

  const copyToClipboard = async (
    text: string,
    successMessage?: string
  ): Promise<boolean> => {
    const current = ++attempt
    if (feedbackId) {
      appStore.hideToast(feedbackId)
      feedbackId = undefined
    }
    clearTimeout(timer)
    copied.value = false
    if (!text) return false

    let success = false

    if (isClipboardSupported()) {
      try {
        await navigator.clipboard.writeText(text)
        success = true
      } catch {
        if (attempt !== current) return false
        success = fallbackCopy(text)
      }
    } else {
      success = fallbackCopy(text)
    }

    if (attempt !== current) return success
    if (success) {
      copied.value = true
      feedbackId = appStore.showSuccess(successMessage || t('common.copiedToClipboard'))
      timer = setTimeout(() => {
        copied.value = false
      }, 2000)
    } else {
      feedbackId = appStore.showError(t('common.copyFailed'))
    }

    return success
  }

  return { copied, copyToClipboard }
}
