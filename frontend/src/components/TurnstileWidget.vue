<template>
  <div v-if="siteKey" class="turnstile-wrapper relative">
    <div
      v-if="loading"
      role="status"
      class="absolute inset-0 flex items-center justify-center rounded-[18px] bg-surface-2 text-sm text-ink-muted"
    >
      {{ t('auth.captchaLoading') }}
    </div>
    <div ref="containerRef" v-show="!failed" class="turnstile-container"></div>
    <button v-if="failed" type="button" class="btn btn-secondary w-full" @click="initialize">{{ t('common.retry') }}</button>
  </div>
</template>

<script lang="ts">
// All instances wait for the same SDK load so a second widget cannot replace
// the first widget's completion callback while the script is still loading.
let turnstileScriptPromise: Promise<void> | null = null

interface TurnstileRenderOptions {
  sitekey: string
  action: string
  callback: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: () => void
  'timeout-callback'?: () => void
  'unsupported-callback'?: () => void
  theme?: 'light' | 'dark' | 'auto'
  size?: 'normal' | 'compact' | 'flexible'
}

interface TurnstileAPI {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileAPI
    onTurnstileLoad?: () => void
  }
}
</script>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    siteKey: string
    theme?: 'light' | 'dark' | 'auto'
    size?: 'normal' | 'compact' | 'flexible'
  }>(),
  {
    theme: 'auto',
    size: 'flexible'
  }
)

const emit = defineEmits<{
  (e: 'verify', token: string): void
  (e: 'expire'): void
  (e: 'error'): void
}>()

const { t } = useI18n()
const loading = ref(true)
const containerRef = ref<HTMLElement | null>(null)
const widgetId = ref<string | null>(null)
const failed = ref(false)
let generation = 0

const loadScript = (): Promise<void> => {
  if (window.turnstile) {
    return Promise.resolve()
  }

  const existingScript = document.querySelector<HTMLScriptElement>('script[src*="turnstile"]')
  if (turnstileScriptPromise && existingScript) {
    return turnstileScriptPromise
  }

  turnstileScriptPromise = new Promise((resolve, reject) => {
    // Adopt an SDK load already initiated elsewhere on the page.
    if (existingScript) {
      window.onTurnstileLoad = () => {
        resolve()
      }
      existingScript.addEventListener('load', () => {
        if (window.turnstile) resolve()
      }, { once: true })
      existingScript.addEventListener('error', () => {
        turnstileScriptPromise = null
        existingScript.remove()
        reject(new Error('Failed to load Turnstile script'))
      }, { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad'
    script.async = true
    script.defer = true

    window.onTurnstileLoad = () => {
      resolve()
    }

    script.onerror = () => {
      turnstileScriptPromise = null
      script.remove()
      reject(new Error('Failed to load Turnstile script'))
    }

    document.head.appendChild(script)
  })
  return turnstileScriptPromise.then(() => {
    turnstileScriptPromise = null
  })
}

const renderWidget = (attempt: number) => {
  if (!window.turnstile || !containerRef.value || !props.siteKey) {
    throw new Error('Turnstile is not available')
  }

  const reportError = () => {
    if (generation !== attempt) return
    failed.value = true
    emit('error')
  }
  // Clear container
  containerRef.value.innerHTML = ''

  widgetId.value = window.turnstile.render(containerRef.value, {
    sitekey: props.siteKey,
    action: 'auth',
    callback: (token: string) => {
      if (generation !== attempt) return
      failed.value = false
      emit('verify', token)
    },
    'expired-callback': () => {
      if (generation === attempt) emit('expire')
    },
    'error-callback': reportError,
    'timeout-callback': reportError,
    'unsupported-callback': reportError,
    theme: props.theme,
    size: props.size
  })
}

const reset = () => {
  if (window.turnstile && widgetId.value) {
    window.turnstile.reset(widgetId.value)
  }
}

// Expose reset method to parent
defineExpose({ reset })

function removeWidget() {
  const id = widgetId.value
  widgetId.value = null
  if (id) {
    try { window.turnstile?.remove(id) } catch { /* The SDK may already have removed it. */ }
  }
}

async function initialize() {
  const attempt = ++generation
  removeWidget()
  failed.value = false
  loading.value = Boolean(props.siteKey)
  if (!props.siteKey) return
  try {
    await loadScript()
    if (attempt === generation) renderWidget(attempt)
  } catch {
    if (attempt !== generation) return
    failed.value = true
    emit('error')
  } finally {
    if (attempt === generation) loading.value = false
  }
}

onMounted(initialize)
onUnmounted(() => {
  generation++
  removeWidget()
})
watch(() => props.siteKey, initialize, { flush: 'post' })
</script>

<style scoped>
.turnstile-wrapper {
  width: 100%;
}

.turnstile-container {
  width: 100%;
  min-height: 65px;
}

/* Make the Turnstile iframe fill the container width */
.turnstile-container :deep(iframe) {
  width: 100% !important;
}
</style>
