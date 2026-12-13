<template>
  <div class="relative" ref="dropdownRef">
    <button
      ref="triggerRef"
      type="button"
      @click="toggleDropdown"
      class="flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700"
      :title="currentLocale?.name"
      :aria-label="currentLocale?.name"
      :aria-expanded="isOpen"
    >
      <img :src="localeFlag(currentLocaleCode)" alt="" aria-hidden="true" width="20" height="15" class="h-[15px] w-5 shrink-0 rounded-[2px] object-cover" />
      <span class="hidden sm:inline">{{ currentLocaleCode === 'zh-Hant-HK' ? '繁' : currentLocale?.code.toUpperCase() }}</span>
      <Icon
        name="chevronDown"
        size="xs"
        class="text-gray-400 transition-transform duration-200"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>

    <transition name="dropdown">
      <div
        v-if="isOpen"
        ref="panelRef"
        :style="dropdownPosition"
        :aria-busy="!!pending"
        @keydown="moveFocus"
        class="fixed z-50 overflow-y-auto overscroll-contain whitespace-normal [overflow-wrap:anywhere] rounded-lg border border-gray-200 bg-white shadow-lg dark:border-dark-700 dark:bg-dark-800"
      >
        <button
          v-for="locale in availableLocales"
          :key="locale.code"
          type="button"
          :aria-disabled="!!pending"
          :aria-current="locale.code === currentLocaleCode ? 'true' : undefined"
          @click="selectLocale(locale, $event)"
          class="flex w-full items-center gap-2 px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-dark-700"
          :class="{
            'bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-400':
              locale.code === currentLocaleCode
          }"
        >
          <img :src="localeFlag(locale.code)" alt="" aria-hidden="true" width="20" height="15" class="h-[15px] w-5 shrink-0 rounded-[2px] object-cover" />
          <span>{{ locale.name }}</span>
          <Icon v-if="locale.code === currentLocaleCode" name="check" size="sm" class="ml-auto text-primary-500" />
        </button>
        <div v-if="failure" class="border-t border-gray-200 px-3 pt-2 text-sm text-gray-700 dark:border-dark-700 dark:text-gray-200">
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
import { ref, shallowRef, computed, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { popoverLayout } from '@/utils/floatingPanel'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import Icon from '@/components/icons/Icon.vue'
import { setLocale, availableLocales } from '@/i18n'
import usFlag from '@/assets/flags/us.svg'
import hkFlag from '@/assets/flags/hk.svg'
import cnFlag from '@/assets/flags/cn.svg'

// Local SVG assets render consistently on Windows without relying on emoji fonts.
const localeFlags: Record<string, string> = { en: usFlag, 'zh-Hant-HK': hkFlag, zh: cnFlag }
const localeFlag = (code: string) => localeFlags[code] ?? usFlag

const { locale, t } = useI18n()
type Language = typeof availableLocales[number]
// Keep recovery copy independent of the language pack that just failed to load.
const errors = {
  en: { offline: 'Reconnect to switch languages.', failed: 'Couldn’t load this language.' },
  zh: { offline: '请联网后重试。', failed: '暂时无法加载该语言。' },
  'zh-Hant-HK': { offline: '請重新連線後再試。', failed: '暫時無法載入此語言。' }
}

const isOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement>()
const retryRef = ref<HTMLButtonElement>()
const failure = ref<{ choice: Language; message: string }>()
const pending = shallowRef<AbortController>()
useOwnedPopover(isOpen, { root: () => panelRef.value, trigger: () => triggerRef.value, close: () => { isOpen.value = false } })
const dropdownPosition = ref<Record<string, string>>({})
function positionDropdown() {
  if (!isOpen.value) return
  const rect = dropdownRef.value?.getBoundingClientRect()
  if (rect) dropdownPosition.value = popoverLayout(rect, { width: window.innerWidth, height: window.innerHeight }, 192, 200)
}
watch(isOpen, open => {
  if (open) positionDropdown()
  else {
    pending.value?.abort()
    pending.value = undefined
    failure.value = undefined
  }
}, { flush: 'sync' })

const currentLocaleCode = computed(() => locale.value)
const currentLocale = computed(() => availableLocales.find((l) => l.code === locale.value))

async function toggleDropdown(event: MouseEvent) {
  isOpen.value = !isOpen.value
  if (isOpen.value && event.detail === 0) {
    await nextTick()
    panelRef.value?.querySelector('button')?.focus()
  }
}

function moveFocus(event: KeyboardEvent) {
  if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll('button'))
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = (index + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
  event.preventDefault()
  buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : next].focus()
}

async function selectLocale(choice: Language, event: MouseEvent) {
  if (pending.value) return
  if (choice.code === currentLocaleCode.value) {
    isOpen.value = false
    triggerRef.value?.focus({ preventScroll: true })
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
    isOpen.value = false
    // Cached messages can be applied offline. Reload server-localized content only when online.
    if (navigator.onLine) window.location.reload()
    else triggerRef.value?.focus({ preventScroll: true })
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

function handleClickOutside(event: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', positionDropdown)
  window.addEventListener('scroll', positionDropdown, true)
})

onBeforeUnmount(() => {
  pending.value?.abort()
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', positionDropdown)
  window.removeEventListener('scroll', positionDropdown, true)
})
</script>

<style scoped>
.dropdown-enter-active,
.dropdown-leave-active {
  transition: all 0.15s ease;
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-4px);
}
</style>
