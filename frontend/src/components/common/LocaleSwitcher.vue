<template>
  <div class="relative">
    <button ref="trigger" type="button" class="locale-trigger" :title="currentLocale?.name" :aria-label="currentLocale?.name" :aria-expanded="open" @click="toggle" @keydown="onKeydown">{{ shortNames[currentLocaleCode] ?? currentLocale?.name }}</button>
    <transition name="dropdown">
      <div v-if="open" ref="panel" :style="position" :aria-busy="!!pending" class="locale-menu" @keydown="onKeydown">
        <button v-for="locale in availableLocales" :key="locale.code" type="button" class="locale-choice" :aria-disabled="!!pending" :aria-current="locale.code === currentLocaleCode ? 'true' : undefined" @click="selectLocale(locale, $event)">
          <span>{{ locale.name }}</span><Icon v-if="locale.code === currentLocaleCode" name="check" size="md" />
        </button>
        <div v-if="failure" class="px-4 py-2 text-sm">
          <p role="alert">{{ failure.message }}</p>
          <button ref="retryRef" type="button" class="min-h-10 w-full text-start font-medium underline underline-offset-4"
            :aria-disabled="!!pending" @click="selectLocale(failure.choice, $event)">
            {{ pending ? t('common.loading') : `${t('common.retry')} ${failure.choice.name}` }}
          </button>
        </div>
        <p v-else-if="pending" role="status" class="px-3 py-2 text-sm">{{ t('common.loading') }}</p>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import Icon from '@/components/icons/Icon.vue'
import { setLocale, availableLocales } from '@/i18n'

const shortNames: Record<string, string> = { zh: '简', en: 'EN', 'zh-Hant-HK': '繁' }

const { locale, t } = useI18n()
type Language = typeof availableLocales[number]
// Keep recovery copy independent of the language pack that just failed to load.
const errors = {
  en: { offline: 'Reconnect to switch languages.', failed: 'Couldn’t load this language.' },
  zh: { offline: '请联网后重试。', failed: '暂时无法加载该语言。' },
  'zh-Hant-HK': { offline: '請重新連線後再試。', failed: '暫時無法載入此語言。' }
}

const { trigger, panel, open, position, toggle, onKeydown, close, closeAndFocus } =
  useFloatingMenu({ width: 192, height: 200 })
const retryRef = ref<HTMLButtonElement>()
const failure = ref<{ choice: Language; message: string }>()
const pending = shallowRef<AbortController>()
watch(open, (visible, _, onCleanup) => {
  if (!visible) return
  onCleanup(() => {
    pending.value?.abort()
    pending.value = undefined
    failure.value = undefined
  })
}, { flush: 'sync' })

const currentLocaleCode = computed(() => locale.value)
const currentLocale = computed(() => availableLocales.find((l) => l.code === locale.value))

async function selectLocale(choice: Language, event: MouseEvent) {
  if (pending.value) return
  if (choice.code === currentLocaleCode.value) {
    closeAndFocus()
    return
  }
  const request = new AbortController()
  const source = event.currentTarget
  if (failure.value?.choice.code !== choice.code) failure.value = undefined
  pending.value = request
  try {
    const applied = await setLocale(choice.code, request.signal)
    if (!applied || request.signal.aborted) return
    pending.value = undefined
    // Cached messages can be applied offline. Reload server-localized content only when online.
    if (navigator.onLine) {
      close()
      window.location.reload()
    } else closeAndFocus()
  } catch {
    if (request.signal.aborted) return
    const copy = errors[currentLocale.value?.code ?? 'en']
    failure.value = { choice, message: navigator.onLine ? copy.failed : copy.offline }
    await nextTick()
    if (document.activeElement === source) retryRef.value?.focus()
  } finally {
    if (pending.value === request) pending.value = undefined
  }
}
</script>

<style scoped>
.locale-trigger { display: grid; min-width: 48px; height: 48px; place-items: center; padding: 0 12px; border-radius: 24px; background: var(--ritel-surface-3); font-weight: 600; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.locale-trigger:hover { background: var(--ritel-surface-4); }
.locale-trigger:active { border-radius: 12px; }
.locale-menu { position: fixed; z-index: 100000100; display: grid; gap: 2px; overflow-y: auto; padding: 8px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); overflow-wrap: anywhere; }
.locale-choice { display: flex; min-height: 46px; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 16px; border-radius: 18px; font-weight: 500; text-align: left; }
.locale-choice:is(:hover, :focus-visible) { background: var(--ritel-surface-3); }
.locale-choice[aria-current='true'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.dropdown-enter-active { transition: opacity var(--ritel-duration-fx), transform var(--ritel-move-fast); }
.dropdown-leave-active { transition: opacity .12s; }
.dropdown-enter-from { opacity: 0; transform: scale(.94) translateY(-6px); }
.dropdown-leave-to { opacity: 0; }
</style>
