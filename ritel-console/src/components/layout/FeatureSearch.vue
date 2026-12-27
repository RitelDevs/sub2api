<template>
  <button type="button" class="search-trigger" :title="`${copy.search} (${shortcut})`" :aria-label="copy.search" aria-haspopup="dialog" :aria-expanded="show" @click="open">
    <Icon name="search" :stroke-width="2" class="h-[22px] w-[22px]" aria-hidden="true" />
    <span>{{ copy.search }}</span><kbd>{{ shortcut }}</kbd>
  </button>
  <BaseDialog :show="show" :title="t('common.featureSearch.title')" :close-on-click-outside="true" @close="show = false">
    <div class="relative">
      <Icon name="search" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
      <label class="block min-w-0 w-full" data-field-role="filter">
        <span class="sr-only">{{ placeholder }}</span>
        <input
        ref="inputRef"
        v-model="query"
        class="input !pl-12"
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        :placeholder="placeholder"
        :aria-label="placeholder"
        aria-autocomplete="list"
        aria-controls="feature-search-results"
        :aria-expanded="show"
        :aria-activedescendant="results.length ? `feature-search-option-${selectedIndex}` : undefined"
        @keydown="handleInputKeydown"
      />
      </label>
    </div>
    <div class="my-3 flex items-center gap-2 px-2 text-sm text-ink-muted">
      <p role="status" aria-live="polite">{{ t('common.featureSearch.resultCount', { count: results.length }) }}</p>
      <NewFeatureBadge v-if="hasSettings" :notice-id="NEW_FEATURE_NOTICES.settingsFieldSearch" :user-id="adminId ?? authStore.user?.id" />
    </div>
    <div id="feature-search-results" ref="resultsRef" role="listbox" :aria-label="t('common.featureSearch.title')" class="segmented max-h-[45vh] overflow-y-auto">
      <button
        v-for="(item, index) in results"
        :id="`feature-search-option-${index}`"
        :key="item.path"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="selectedIndex === index"
        class="segmented-row"
        @mousemove="selectedIndex = index"
        @mousedown.prevent
        @click="navigate(item)"
      >
        <div class="min-w-0 flex-1">
          <div class="truncate font-semibold">{{ item.label }}</div>
          <div v-if="item.fieldHint" class="line-clamp-2 break-words text-sm" :title="item.fieldHint">{{ item.fieldHint }}</div>
          <div v-if="item.group" class="truncate text-sm opacity-75">{{ item.group }}</div>
        </div>
        <Icon name="arrowRight" size="sm" aria-hidden="true" />
      </button>
    </div>
    <p v-if="!results.length" class="py-8 text-center text-sm text-gray-500 dark:text-dark-400">
      {{ t('common.featureSearch.noResults') }}
    </p>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { prepareConsoleMenuKey } from '@/navigation/consoleNavigation'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BaseDialog from '@/components/common/BaseDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import Icon from '@/components/icons/Icon.vue'
import { buildFeatureSearchEntries, searchFeatures, type FeatureSearchEntry, type SearchNavItem } from '@/utils/featureSearch'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import { hasSettingsSearch, withSettingsSearch } from '@/utils/settingsSearch'
import type { SettingTarget } from 'virtual:admin-settings-index'
import { focusSettingsLocation } from '@/composables/useSettingsNavigation'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ items: SearchNavItem[]; adminId?: number }>()
const emit = defineEmits<{ navigate: [path: string] }>()
const { t, locale } = useI18n()
const router = useRouter()
const prepareMenu = inject(prepareConsoleMenuKey, null)
const appStore = useAppStore()
const authStore = useAuthStore()
const copy = computed(() => consoleShellCopy(locale.value))
const show = ref(false)
const query = ref('')
const selectedIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const resultsRef = ref<HTMLElement | null>(null)
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
const hasSettings = computed(() => hasSettingsSearch(props.items))
const placeholder = computed(() => t(hasSettings.value ? 'common.featureSearch.settingsPlaceholder' : 'common.featureSearch.placeholder'))
const fields = shallowRef<SettingTarget[]>()
watch(() => show.value && hasSettings.value, async (allowed, _, cleanup) => {
  if (!allowed || fields.value) return
  let cancelled = false
  cleanup(() => { cancelled = true })
  try {
    const index = await import('@/utils/adminSettingsIndex')
    if (!cancelled) fields.value = index.default
  } catch {
    if (!cancelled) appStore.showInfo(t('common.featureSearch.indexUnavailable'))
  }
})
// Never substitute live settings, account data or credentials into a hint.
const settingText = (key: string) => t(key, { index: '…', url: '…', max: '…', requests: '…', length: '…' })
const searchItems = computed(() => withSettingsSearch(props.items, settingText, locale.value, appStore.cachedPublicSettings?.model_plaza_mode, fields.value))
const entries = computed(() => buildFeatureSearchEntries(searchItems.value, path => {
  const meta = router.resolve(path).meta
  return [meta.title, typeof meta.titleKey === 'string' ? t(meta.titleKey) : ''].filter(Boolean).join(' ')
}))
const results = computed(() => show.value ? searchFeatures(entries.value, query.value) : [])
watch(results, () => { selectedIndex.value = 0 })

async function open() {
  // Avoid stacking a command dialog over an active form or confirmation.
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
  prepareMenu?.()
  query.value = ''
  selectedIndex.value = 0
  show.value = true
  await nextTick()
  await nextTick() // BaseDialog restores its own initial focus first.
  inputRef.value?.focus()
}

let stopFocus: (() => void) | undefined
onUnmounted(() => stopFocus?.())
async function navigate(item: FeatureSearchEntry) {
  stopFocus?.()
  show.value = false
  emit('navigate', item.path)
  const target = router.resolve(item.path)
  const sameLocation = router.currentRoute.value.fullPath === target.fullPath
  await router.push(item.path)
  if (sameLocation && target.path === '/admin/settings') {
    await nextTick()
    stopFocus = focusSettingsLocation(target.query.tab, target.hash, target.query.field,
      () => appStore.showInfo(t('common.featureSearch.fieldHidden')))
  }
}

async function handleInputKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!results.value.length) return
    selectedIndex.value = (selectedIndex.value + (event.key === 'ArrowDown' ? 1 : -1) + results.value.length) % results.value.length
    await nextTick()
    resultsRef.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const item = results.value[selectedIndex.value]
    if (item) navigate(item)
  }
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (!event.repeat) {
      if (show.value) show.value = false
      else void open()
    }
  }
  if (show.value && event.key === 'Tab') {
    const dialog = inputRef.value?.closest('[role="dialog"]')
    const targets = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), input')
    if (!targets?.length) return
    const first = targets[0]
    const last = targets[targets.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }
}

onMounted(() => document.addEventListener('keydown', handleDocumentKeydown))
onUnmounted(() => document.removeEventListener('keydown', handleDocumentKeydown))
</script>

<style scoped>
.search-trigger { display: inline-flex; min-width: 200px; min-height: 48px; align-items: center; gap: 10px; padding: 0 18px 0 22px; border-radius: 24px; background: var(--ritel-surface-3); color: var(--ritel-muted); font-weight: 500; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.search-trigger:hover { background: var(--ritel-surface-4); }
.search-trigger:active { border-radius: 12px; }
.search-trigger span { flex: 1; text-align: left; }
.search-trigger kbd { font-size: .8125rem; opacity: .75; }
@media (max-width: 1180px) {
  .search-trigger { min-width: 48px; width: 48px; justify-content: center; padding: 0; color: var(--ritel-fg); }
  .search-trigger :is(span, kbd) { display: none; }
}
</style>
