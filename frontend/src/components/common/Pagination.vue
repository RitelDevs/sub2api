<template>
  <div
    class="console-pagination flex items-center justify-between px-1 py-2"
  >
    <div class="pagination-mobile flex min-w-0 flex-1 items-center justify-between gap-2 sm:hidden">
      <!-- Mobile pagination -->
      <button
        @click="goToPage(page - 1)"
        :disabled="page === 1"
        class="btn btn-secondary btn-md"
      >
        {{ t('pagination.previous') }}
      </button>
      <span class="min-w-0 text-center text-sm tabular-nums text-gray-700 dark:text-gray-300" aria-live="polite">
        {{ t('pagination.pageOf', { page, total: totalPages }) }}
      </span>
      <button
        @click="goToPage(page + 1)"
        :disabled="page === totalPages"
        class="btn btn-secondary btn-md"
      >
        {{ t('pagination.next') }}
      </button>
    </div>

    <div class="hidden min-w-0 flex-wrap gap-3 sm:flex sm:flex-1 sm:items-center sm:justify-between">
      <!-- Desktop pagination info -->
      <div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 tabular-nums">
        <p class="text-sm text-ink-muted">
          {{ t('pagination.showing') }}
          <span class="font-medium">{{ fromItem }}</span>
          {{ t('pagination.to') }}
          <span class="font-medium">{{ toItem }}</span>
          {{ t('pagination.of') }}
          <span class="font-medium">{{ total }}</span>
          {{ t('pagination.results') }}
        </p>

        <!-- Page size selector -->
        <div v-if="showPageSizeSelector" class="flex items-center space-x-2">
          <span :id="'field-' + fieldLabelScope + '-1'" class="text-sm text-ink-muted"
            >{{ t('pagination.perPage') }}:</span
          >
          <div class="page-size-select w-28">
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-1'" :aria-label="t('pagination.perPage')"
              :model-value="pageSize"
              :options="pageSizeSelectOptions"
              @update:model-value="handlePageSizeChange"
            />
          </div>
        </div>

        <div v-if="showJump" class="flex items-center space-x-2">
          <span :id="'field-' + fieldLabelScope + '-2'" class="text-sm text-ink-muted">{{ t('pagination.jumpTo') }}</span>
          <input :aria-labelledby="'field-' + fieldLabelScope + '-2'"
            v-model="jumpPage"
            type="number"
            min="1"
            :max="totalPages"
            class="input w-20 text-sm"
            :placeholder="t('pagination.jumpPlaceholder')"
            @keyup.enter="submitJump"
          />
          <button type="button" class="btn btn-ghost btn-sm" @click="submitJump">
            {{ t('pagination.jumpAction') }}
          </button>
        </div>
      </div>

      <!-- Desktop pagination buttons -->
      <nav
        class="pagination-pages inline-flex flex-wrap gap-1 tabular-nums"
        :aria-label="t('pagination.pageOf', { page, total: totalPages })"
      >
        <!-- Previous button -->
        <button
          @click="goToPage(page - 1)"
          :disabled="page === 1"
          class="page-step"
          :aria-label="t('pagination.previous')"
        >
          <Icon name="chevronLeft" size="md" />
        </button>

        <!-- Page numbers -->
        <button
          v-for="(pageNum, index) in visiblePages"
          :key="`${pageNum}-${index}`"
          @click="typeof pageNum === 'number' && goToPage(pageNum)"
          :disabled="typeof pageNum !== 'number'"
          :aria-label="
            typeof pageNum === 'number' ? t('pagination.goToPage', { page: pageNum }) : undefined
          "
          :aria-current="pageNum === page ? 'page' : undefined"
        >
          {{ pageNum }}
        </button>

        <!-- Next button -->
        <button
          @click="goToPage(page + 1)"
          :disabled="page === totalPages"
          class="page-step"
          :aria-label="t('pagination.next')"
        >
          <Icon name="chevronRight" size="md" />
        </button>
      </nav>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import Select from './Select.vue'
import { getConfiguredTablePageSizeOptions, normalizeTablePageSize } from '@/utils/tablePreferences'
import { setPersistedPageSize } from '@/composables/usePersistedPageSize'

const { t } = useI18n()

interface Props {
  total: number
  page: number
  pageSize: number
  pageSizeOptions?: number[]
  showPageSizeSelector?: boolean
  showJump?: boolean
}

interface Emits {
  (e: 'update:page', page: number): void
  (e: 'update:pageSize', pageSize: number): void
}

const props = withDefaults(defineProps<Props>(), {
  pageSizeOptions: () => getConfiguredTablePageSizeOptions(),
  showPageSizeSelector: true,
  showJump: false
})

const emit = defineEmits<Emits>()

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))

const fromItem = computed(() => {
  if (props.total === 0) return 0
  return (props.page - 1) * props.pageSize + 1
})

const toItem = computed(() => {
  const to = props.page * props.pageSize
  return to > props.total ? props.total : to
})

const pageSizeSelectOptions = computed(() => {
  const options = Array.from(
    new Set([
      ...getConfiguredTablePageSizeOptions(),
      normalizeTablePageSize(props.pageSize)
    ])
  ).sort((a, b) => a - b)

  return options.map((size) => ({
    value: size,
    label: String(size)
  }))
})

const jumpPage = ref('')

const visiblePages = computed(() => {
  const pages: (number | string)[] = []
  const maxVisible = 7
  const total = totalPages.value

  if (total <= maxVisible) {
    // Show all pages if total is small
    for (let i = 1; i <= total; i++) {
      pages.push(i)
    }
  } else {
    // Always show first page
    pages.push(1)

    const start = Math.max(2, props.page - 2)
    const end = Math.min(total - 1, props.page + 2)

    // Add ellipsis before if needed
    if (start > 2) {
      pages.push('...')
    }

    // Add middle pages
    for (let i = start; i <= end; i++) {
      pages.push(i)
    }

    // Add ellipsis after if needed
    if (end < total - 1) {
      pages.push('...')
    }

    // Always show last page
    pages.push(total)
  }

  return pages
})

const goToPage = (newPage: number) => {
  if (newPage >= 1 && newPage <= totalPages.value && newPage !== props.page) {
    emit('update:page', newPage)
  }
}

const handlePageSizeChange = (value: string | number | boolean | null) => {
  if (value === null || typeof value === 'boolean') return
  const newPageSize = normalizeTablePageSize(typeof value === 'string' ? parseInt(value, 10) : value)
  setPersistedPageSize(newPageSize)
  emit('update:pageSize', newPageSize)
}

const submitJump = () => {
  const value = String(jumpPage.value).trim()
  if (!value) return
  const pageNum = Number.parseInt(value, 10)
  if (Number.isNaN(pageNum)) return
  const nextPage = Math.min(Math.max(pageNum, 1), totalPages.value)
  jumpPage.value = ''
  goToPage(nextPage)
}
</script>

<style scoped>
.pagination-pages button { display: inline-flex; min-width: 40px; height: 40px; align-items: center; justify-content: center; padding: 0 12px; border-radius: 10px; background: var(--ritel-surface-2); font-size: .9375rem; font-weight: 600; transition: border-radius var(--ritel-move-def), padding var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.pagination-pages button:first-child { border-radius: 20px 10px 10px 20px; }
.pagination-pages button:last-child { border-radius: 10px 20px 20px 10px; }
.pagination-pages button:disabled { color: var(--ritel-muted); cursor: default; }
.pagination-pages .page-step:disabled { opacity: .5; }
.pagination-pages button:enabled:not([aria-current]):hover { background: var(--ritel-surface-4); }
.pagination-pages button[aria-current='page'] { padding: 0 18px; border-radius: 20px; background: var(--ritel-primary); color: var(--ritel-on-primary); }
.pagination-pages button:active { border-radius: 12px; }
@media (pointer: coarse) { .pagination-pages button { min-width: 44px; height: 44px; } }
@media (forced-colors: active) { .pagination-pages button[aria-current='page'] { border: 2px solid Highlight; } }
.page-size-select :deep(.select-trigger) { min-height: 40px; padding: 4px 14px; border-radius: 14px; background-color: var(--ritel-surface-2); font-size: .9375rem; }
</style>
