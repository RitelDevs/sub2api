<template>
  <div class="relative" ref="containerRef" v-bind="wrapperAttrs()">
    <button
      :aria-busy="loading || undefined"
      v-bind="fieldAttrs()"
      ref="triggerRef"
      type="button"
      @click="toggle"
      :disabled="disabled"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      :aria-controls="isOpen ? `${fieldId}-options` : undefined"
      :id="fieldId"
      :aria-label="ariaLabel"
      :aria-invalid="ariaInvalid()"
      :aria-describedby="describedBy()"
      :class="[
        'select-trigger',
        clearable && hasValue && !disabled && 'select-trigger-clearable',
        isOpen && 'select-trigger-open',
        error && 'select-trigger-error',
        disabled && 'select-trigger-disabled'
      ]"
      @keydown.down.prevent="onTriggerKeyDown"
      @keydown.up.prevent="onTriggerKeyDown"
    >
      <span class="select-value">
        <slot name="selected" :option="selectedOption">
          {{ selectedLabel }}
        </slot>
      </span>
      <span class="select-icon">
        <Icon
          name="chevronDown"
          size="md"
          :class="['transition-transform duration-200', isOpen && 'rotate-180']"
        />
      </span>
    </button>
    <button
      v-if="clearable && hasValue && !disabled"
      type="button"
      class="select-clear"
      :aria-label="t('common.clear')"
      :aria-describedby="fieldId"
      @click.stop="clearSelection"
    >
      <Icon name="x" size="sm" />
    </button>

    <!-- Teleport dropdown to body to escape stacking context -->
    <Teleport to="body">
      <Transition name="select-dropdown">
        <div
          v-if="isOpen"
          ref="dropdownRef"
          class="select-dropdown-portal"
          v-bind="appearanceAttrs"
          :class="[instanceId]"
          :style="dropdownStyle"
          role="listbox"
          :aria-busy="loading || undefined"
          :id="`${fieldId}-options`"
          :aria-activedescendant="isSearchable ? undefined : activeOptionId"
          :aria-labelledby="fieldId"
          :aria-multiselectable="multiple || undefined"
          tabindex="-1"
          @click.stop
          @mousedown.stop
          @keydown="onDropdownKeyDown"
        >
          <!-- Search input -->
          <div v-if="isSearchable" class="select-search">
            <Icon name="search" size="sm" class="text-gray-400" />
            <label class="block min-w-0 flex-1" data-field-role="filter">
              <span class="sr-only">{{ searchPlaceholderText }}</span>
              <input
              ref="searchInputRef"
              v-model="searchQuery"
              type="text"
              role="combobox"
              aria-autocomplete="list"
              :aria-expanded="isOpen"
              :aria-controls="`${fieldId}-options`"
              :aria-activedescendant="activeOptionId"
              :placeholder="searchPlaceholderText"
              :aria-label="searchPlaceholderText"
              class="select-search-input"
              @click.stop
            />
            </label>
          </div>

          <!-- Options list -->
          <div class="select-options" ref="optionsListRef">
            <div
              v-for="(option, index) in filteredOptions"
              :key="`${typeof getOptionValue(option)}:${String(getOptionValue(option) ?? '')}`"
              role="option"
              :id="`${fieldId}-option-${index}`"
              :aria-selected="isSelected(option)"
              :aria-disabled="isOptionDisabled(option)"
              @click.stop="!isOptionDisabled(option) && selectOption(option)"
              @mousemove="handleOptionMouseMove(option, index)"
              :class="[
                'select-option',
                isGroupHeaderOption(option) && 'select-option-group',
                isSelected(option) && 'select-option-selected',
                isOptionDisabled(option) && !isGroupHeaderOption(option) && 'select-option-disabled',
                focusedIndex === index && !isGroupHeaderOption(option) && 'select-option-focused'
              ]"
            >
              <slot name="option" :option="option" :selected="isSelected(option)">
                <Icon
                  v-if="option._creatable"
                  name="search"
                  size="sm"
                  class="flex-shrink-0 text-gray-400"
                />
                <span class="select-option-label" :class="option._creatable && 'italic text-gray-500 dark:text-dark-300'">{{ getOptionLabel(option) }}</span>
                <Icon
                  v-if="isSelected(option)"
                  name="check"
                  size="sm"
                  class="text-primary-500"
                  :stroke-width="2"
                />
              </slot>
            </div>

            <div v-if="loading || !filteredOptions.length" class="select-empty" role="status">
              {{ props.loading ? t('common.loading') : emptyTextDisplay }}
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick, useAttrs, useId, type HTMLAttributes } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { popoverLayout } from '@/utils/floatingPanel'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { useConsoleOverlayAppearance } from '@/design/console/overlayAppearance'

defineOptions({ inheritAttrs: false })

const { t } = useI18n()
const appearanceAttrs = useConsoleOverlayAppearance()

// Instance ID for unique click-outside detection
const instanceId = `select-${Math.random().toString(36).substring(2, 9)}`

export interface SelectOption {
  value: string | number | boolean | null
  label: string
  disabled?: boolean
  [key: string]: unknown
}

interface Props {
  /** Scalar by default; an array is used when multiple mode is enabled. */
  modelValue: string | number | boolean | null | undefined | Array<string | number | boolean | null>
  options: SelectOption[] | Array<Record<string, unknown>>
  placeholder?: string
  disabled?: boolean
  error?: boolean
  searchable?: boolean | 'auto'
  searchPlaceholder?: string
  emptyText?: string
  valueKey?: string
  labelKey?: string
  creatable?: boolean
  creatablePrefix?: string
  clearable?: boolean
  multiple?: boolean
  /** Keep form dropdowns aligned with their trigger instead of sizing to long option content. */
  matchTriggerWidth?: boolean
  id?: string
  ariaLabel?: string
  ariaDescribedby?: string
  /** 远程搜索模式：输入不在本地过滤 options，而是防抖后 emit('search', query)，由父组件请求数据更新 options */
  remote?: boolean
  /** 选项加载期间仍允许使用已返回的选项和“全部”。 */
  loading?: boolean
}

interface Emits {
  (e: 'open'): void
  (e: 'close'): void
  (e: 'update:modelValue', value: any): void
  (e: 'change', value: any, option: SelectOption | null): void
  (e: 'search', query: string): void
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  error: false,
  searchable: 'auto',
  creatable: false,
  creatablePrefix: '',
  clearable: false,
  multiple: false,
  matchTriggerWidth: false,
  valueKey: 'value',
  labelKey: 'label',
  remote: false,
  loading: false
})

const attrs = useAttrs()
const generatedId = useId()
const fieldId = computed(() => props.id || `select-${generatedId}`)
const layoutKeys = new Set(['class', 'style', 'data-testid', 'data-field-role', 'data-field-density'])
const wrapperAttrs = () => Object.fromEntries(Object.entries(attrs).filter(([key]) => layoutKeys.has(key)))
const fieldAttrs = () => Object.fromEntries(Object.entries(attrs).filter(([key]) => !layoutKeys.has(key)))
const ariaInvalid = () => props.error ? true : attrs['aria-invalid'] as HTMLAttributes['aria-invalid']
const describedBy = () => [props.ariaDescribedby, attrs['aria-describedby']].filter(Boolean).join(' ') || undefined

const emit = defineEmits<Emits>()

const isOpen = ref(false)
const searchQuery = ref('')
const focusedIndex = ref(-1)
const activeOptionId = computed(() => focusedIndex.value >= 0 ? `${fieldId.value}-option-${focusedIndex.value}` : undefined)
const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const optionsListRef = ref<HTMLElement | null>(null)
const triggerRect = ref<DOMRect | null>(null)

const overlay = useOwnedPopover(isOpen, {
  root: () => dropdownRef.value,
  trigger: () => triggerRef.value,
  close: () => { isOpen.value = false }
})

// i18n placeholders
const placeholderText = computed(() => props.placeholder ?? t('common.selectOption'))
const searchPlaceholderText = computed(() => props.searchPlaceholder ?? t('common.searchPlaceholder'))
const emptyTextDisplay = computed(() => props.emptyText ?? t('common.noOptionsFound'))

// 远程搜索的防抖间隔（对齐 OpenAIFastPolicyUserSelector 的 300ms 惯例）。
const REMOTE_SEARCH_DEBOUNCE_MS = 300
let remoteSearchTimer: ReturnType<typeof setTimeout> | null = null

const isSearchable = computed(() => {
  // 远程搜索模式始终显示搜索框（选项只是服务端结果的一页）。
  if (props.remote) return true
  if (props.searchable === 'auto') return props.options.length > 5
  return props.searchable
})

const dropdownViewportPadding = 8
const dropdownMinimumWidth = 200

// Computed style for teleported dropdown
const dropdownStyle = computed(() => {
  if (!triggerRect.value) return {}

  const rect = triggerRect.value
  const layout = popoverLayout(rect, { width: window.innerWidth, height: window.innerHeight }, dropdownMinimumWidth, isSearchable.value ? 372 : 320)
  if (!props.matchTriggerWidth) {
    return {
      ...layout,
      zIndex: '100000020'
    }
  }

  const viewportRight = Math.max(dropdownViewportPadding, window.innerWidth - dropdownViewportPadding)
  const left = Math.min(Math.max(dropdownViewportPadding, rect.left), viewportRight)
  const availableWidth = Math.max(0, viewportRight - left)
  const minWidth = Math.min(rect.width, availableWidth)

  return {
    ...layout,
    left: `${left}px`,
    width: `${minWidth}px`,
    minWidth: `${minWidth}px`,
    maxWidth: `${availableWidth}px`,
    zIndex: '100000020'
  }
})

const getOptionValue = (option: any): any => {
  if (typeof option === 'object' && option !== null) {
    return option[props.valueKey]
  }
  return option
}

const getOptionLabel = (option: any): string => {
  if (typeof option === 'object' && option !== null) {
    return String(option[props.labelKey] ?? '')
  }
  return String(option ?? '')
}

const isOptionDisabled = (option: any): boolean => {
  if (typeof option === 'object' && option !== null) {
    return !!option.disabled
  }
  return false
}

const isGroupHeaderOption = (option: any): boolean => {
  if (typeof option === 'object' && option !== null) {
    return option.kind === 'group'
  }
  return false
}

const selectedOption = computed(() => {
  if (props.multiple) return null
  return props.options.find((opt) => getOptionValue(opt) === props.modelValue) || null
})

const selectedOptions = computed(() => {
  if (!props.multiple || !Array.isArray(props.modelValue)) return []
  const selectedValues = new Set(props.modelValue)
  return props.options.filter((option) => selectedValues.has(getOptionValue(option)))
})

const selectedLabel = computed(() => {
  if (props.multiple) {
    const options = selectedOptions.value
    const selectedCount = Array.isArray(props.modelValue) ? props.modelValue.length : 0
    if (selectedCount === 0) return placeholderText.value
    if (selectedCount === 1 && options.length === 1) return getOptionLabel(options[0])
    return t('common.selectedCount', { count: selectedCount })
  }
  if (selectedOption.value) {
    return getOptionLabel(selectedOption.value)
  }
  // In creatable mode, show the raw value if no matching option
  if (props.creatable && props.modelValue) {
    return String(props.modelValue)
  }
  return placeholderText.value
})

const hasValue = computed(() => props.multiple
  ? Array.isArray(props.modelValue) && props.modelValue.length > 0
  : props.modelValue !== null && props.modelValue !== undefined && props.modelValue !== '')

const filteredOptions = computed(() => {
  let opts = props.options as any[]
  // 远程搜索模式不在本地过滤（选项即服务端搜索结果的一页）。
  if (isSearchable.value && searchQuery.value && !props.remote) {
    const query = searchQuery.value.toLowerCase()
    opts = opts.filter((opt) => {
      // Match label
      if (getOptionLabel(opt).toLowerCase().includes(query)) return true
      // Also match description if present
      if (opt.description && String(opt.description).toLowerCase().includes(query)) return true
      return false
    })
    // In creatable mode, always prepend a fuzzy search option
    if (props.creatable && searchQuery.value.trim()) {
      const trimmed = searchQuery.value.trim()
      const prefix = props.creatablePrefix || t('common.search')
      opts = [{ [props.valueKey]: trimmed, [props.labelKey]: `${prefix} "${trimmed}"`, _creatable: true }, ...opts]
    }
  }
  return opts
})

const isSelected = (option: any): boolean => {
  if (props.multiple && Array.isArray(props.modelValue)) {
    return props.modelValue.includes(getOptionValue(option))
  }
  return getOptionValue(option) === props.modelValue
}

const findNextEnabledIndex = (startIndex: number): number => {
  const opts = filteredOptions.value
  if (opts.length === 0) return -1
  for (let offset = 0; offset < opts.length; offset++) {
    const idx = (startIndex + offset) % opts.length
    if (!isOptionDisabled(opts[idx])) return idx
  }
  return -1
}

const findPrevEnabledIndex = (startIndex: number): number => {
  const opts = filteredOptions.value
  if (opts.length === 0) return -1
  for (let offset = 0; offset < opts.length; offset++) {
    const idx = (startIndex - offset + opts.length) % opts.length
    if (!isOptionDisabled(opts[idx])) return idx
  }
  return -1
}

let activeTarget: SelectOption['value'] | undefined
function syncOptionFocus(reset: boolean) {
  const options = filteredOptions.value
  let index = -1
  if (!reset && activeTarget !== undefined) {
    index = options.findIndex(option => getOptionValue(option) === activeTarget && !isOptionDisabled(option))
  }
  if (index < 0) {
    activeTarget = undefined
    // A deep link's selected option may first appear on a later page.
    const selected = searchQuery.value ? -1 : options.findIndex(isSelected)
    index = findNextEnabledIndex(Math.max(0, selected))
  }
  // Keep manual scrolling intact when an append leaves the target in place.
  if (!reset && index === focusedIndex.value) return
  focusedIndex.value = index
  if (index >= 0) scrollToFocused()
}

watch([filteredOptions, searchQuery], ([, query], [, previousQuery]) => {
  if (isOpen.value) syncOptionFocus(query !== previousQuery)
})

const handleOptionMouseMove = (option: any, index: number) => {
  if (isOptionDisabled(option) || isGroupHeaderOption(option)) return
  activeTarget = getOptionValue(option)
  focusedIndex.value = index
}

// Update trigger rect periodically while open to follow scroll/resize
const updateTriggerRect = () => {
  if (containerRef.value) {
    triggerRect.value = containerRef.value.getBoundingClientRect()
  }
}

const calculateDropdownPosition = () => {
  if (!containerRef.value) return
  updateTriggerRect()


}

const toggle = () => {
  if (props.disabled) return
  isOpen.value = !isOpen.value
}

function focus() {
  const target = isOpen.value ? searchInputRef.value ?? dropdownRef.value : triggerRef.value
  target?.focus()
}
defineExpose({ focus })

watch(() => props.disabled, (disabled) => {
  if (disabled) isOpen.value = false
})

watch(isOpen, (open) => {
  if (open) {
    emit('open')
    calculateDropdownPosition()
    syncOptionFocus(true)

    nextTick(() => { if (isOpen.value) focus() })
    // Add scroll listener to update position
    window.addEventListener('scroll', calculateDropdownPosition, { capture: true, passive: true })
    window.addEventListener('resize', calculateDropdownPosition)
  } else {
    emit('close')
    searchQuery.value = ''
    focusedIndex.value = -1
    // 关闭时取消仍在排队的远程搜索（避免关闭后尾随 emit 一次 search(''))。
    if (remoteSearchTimer) {
      clearTimeout(remoteSearchTimer)
      remoteSearchTimer = null
    }
    window.removeEventListener('scroll', calculateDropdownPosition, { capture: true })
    window.removeEventListener('resize', calculateDropdownPosition)
  }
})

// 远程搜索：输入防抖后交给父组件请求（!isOpen 抑制关闭重置 searchQuery 触发的空 query）。
watch(searchQuery, (query) => {
  if (!props.remote || !isOpen.value) return
  if (remoteSearchTimer) clearTimeout(remoteSearchTimer)
  remoteSearchTimer = setTimeout(() => {
    remoteSearchTimer = null
    emit('search', query.trim())
  }, REMOTE_SEARCH_DEBOUNCE_MS)
})

const selectOption = (option: any) => {
  const value = getOptionValue(option) ?? null
  if (props.multiple) {
    const current = Array.isArray(props.modelValue) ? [...props.modelValue] : []
    const index = current.indexOf(value)
    if (index >= 0) current.splice(index, 1)
    else current.push(value)
    emit('update:modelValue', current)
    emit('change', current, option)
    return
  }
  emit('update:modelValue', value)
  emit('change', value, option)
  isOpen.value = false
  triggerRef.value?.focus()
}

const clearSelection = () => {
  if (props.disabled) return
  const value = props.multiple ? [] : null
  emit('update:modelValue', value)
  emit('change', value, null)
  triggerRef.value?.focus()
}

// Keyboards
const onTriggerKeyDown = () => {
  if (!isOpen.value) {
    isOpen.value = true
  }
}

const onDropdownKeyDown = (e: KeyboardEvent) => {
  if (e.isComposing) return
  switch (e.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      e.preventDefault()
      focusedIndex.value = e.key === 'ArrowDown'
        ? findNextEnabledIndex(focusedIndex.value + 1)
        : findPrevEnabledIndex(focusedIndex.value - 1)
      activeTarget = getOptionValue(filteredOptions.value[focusedIndex.value])
      if (focusedIndex.value >= 0) scrollToFocused()
      break
    case 'Enter':
      e.preventDefault()
      if (focusedIndex.value >= 0 && focusedIndex.value < filteredOptions.value.length) {
        const opt = filteredOptions.value[focusedIndex.value]
        if (!isOptionDisabled(opt)) selectOption(opt)
      }
      break
    case 'Escape':
      e.preventDefault()
      isOpen.value = false
      triggerRef.value?.focus()
      break
    case 'Tab':
      overlay.tab(e)
      isOpen.value = false
      break
  }
}

const scrollToFocused = () => {
  nextTick(() => {
    const list = optionsListRef.value
    if (!list) return
    const focusedEl = list.children[focusedIndex.value] as HTMLElement
    if (!focusedEl) return

    if (focusedEl.offsetTop < list.scrollTop) {
      list.scrollTop = focusedEl.offsetTop
    } else if (focusedEl.offsetTop + focusedEl.offsetHeight > list.scrollTop + list.offsetHeight) {
      list.scrollTop = focusedEl.offsetTop + focusedEl.offsetHeight - list.offsetHeight
    }
  })
}

const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  // Check if click is inside THIS specific instance's dropdown or trigger
  const isInDropdown = !!target.closest(`.${instanceId}`)
  const isInTrigger = containerRef.value?.contains(target)

  if (!isInDropdown && !isInTrigger && isOpen.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('scroll', calculateDropdownPosition, { capture: true })
  window.removeEventListener('resize', calculateDropdownPosition)
  if (remoteSearchTimer) {
    clearTimeout(remoteSearchTimer)
    remoteSearchTimer = null
  }
})
</script>

<style scoped>
.select-trigger {
  @apply flex w-full cursor-pointer items-center justify-between gap-2;
}
.select-trigger-disabled { @apply cursor-not-allowed opacity-60; }

.select-value {
  @apply flex-1 truncate text-left;
}

.select-icon {
  @apply flex-shrink-0 text-gray-400 dark:text-dark-400;
}

.select-trigger-clearable .select-value { margin-right: 32px; }

.select-clear {
  @apply absolute right-8 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center;
  @apply rounded text-gray-400 transition-colors;
  @apply hover:text-gray-600 dark:hover:text-gray-200;
}
</style>

<style>
.select-dropdown-portal {
  @apply flex min-w-0 flex-col;
  @apply bg-white dark:bg-dark-800;
  @apply rounded-xl;
  @apply border border-gray-200 dark:border-dark-700;
  @apply shadow-lg shadow-black/10 dark:shadow-black/30;
  @apply overflow-hidden;
  pointer-events: auto !important;
}

.select-dropdown-portal .select-search {
  @apply flex shrink-0 items-center gap-2 px-3 py-2;
  @apply border-b border-gray-100 dark:border-dark-700;
}

.select-dropdown-portal .select-search-input {
  @apply min-w-0 w-full flex-1 bg-transparent text-sm;
  @apply text-gray-900 dark:text-gray-100;
  @apply placeholder:text-gray-400 dark:placeholder:text-dark-400;
  @apply focus:outline-none;
}

.select-dropdown-portal .select-options {
  @apply relative min-h-0 max-h-80 overflow-y-auto py-1 outline-none;
  overscroll-behavior: contain;
}

.select-dropdown-portal .select-option {
  @apply flex items-center justify-between gap-2;
  @apply px-4 py-2.5 text-sm;
  @apply text-gray-700 dark:text-gray-300;
  @apply cursor-pointer transition-colors duration-150;
  pointer-events: auto !important;
}

.select-dropdown-portal .select-option-selected {
  @apply bg-primary-50 dark:bg-primary-900/20;
  @apply text-primary-700 dark:text-primary-300;
}

.select-dropdown-portal .select-option-focused {
  @apply bg-gray-100 dark:bg-dark-700;
  outline: 2px solid var(--theme-focus, currentColor);
  outline-offset: -2px;
}

.select-dropdown-portal .select-option-disabled {
  @apply cursor-not-allowed opacity-40;
}

.select-dropdown-portal .select-option-group {
  @apply cursor-default select-none;
  @apply bg-gray-50 dark:bg-dark-900;
  @apply text-2xs font-bold uppercase tracking-wider;
  @apply text-gray-500 dark:text-gray-400;
}

.select-dropdown-portal .select-option-group:hover {
  @apply bg-gray-50 dark:bg-dark-900;
}

.select-dropdown-portal .select-option-label {
  @apply flex-1 min-w-0 whitespace-normal text-left;
  overflow-wrap: anywhere;
}

.select-dropdown-portal .select-empty {
  @apply px-4 py-8 text-center text-sm;
  @apply text-gray-500 dark:text-dark-400;
}

.select-dropdown-enter-active,
.select-dropdown-leave-active {
  transition: all 0.2s ease;
}

.select-dropdown-enter-from,
.select-dropdown-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
