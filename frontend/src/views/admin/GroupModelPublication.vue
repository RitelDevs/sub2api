<template>
  <div class="min-w-0 space-y-3 text-sm">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 font-medium" aria-live="polite">
      <span>{{ t('admin.groups.modelAllowlist.selectedSummary', { selected: selected.length }) }}</span>
      <span v-if="ready" class="text-[var(--ritel-primary)]">
        {{ t('admin.groups.modelAllowlist.matchedSummary', { matched: preview.matches.length }) }}
      </span>
    </div>
    <p class="input-hint">{{ t('admin.groups.modelAllowlist.publicationHint') }}</p>
    <div v-if="unavailable" class="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-3">
      <p role="status" class="min-w-0 flex-1">{{ t('admin.groups.modelAllowlist.unavailable') }}</p>
      <button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ t('admin.groups.modelAllowlist.retry') }}</button>
    </div>
    <p v-else-if="loading" role="status" class="text-ink-muted">{{ t('admin.groups.modelAllowlist.loading') }}</p>
    <details>
      <summary class="w-fit font-medium">{{ t('admin.groups.modelAllowlist.preview') }}</summary>
      <div class="grid gap-3 rounded-2xl bg-surface-2 p-3 sm:grid-cols-2">
        <div class="min-w-0">
          <h4 class="mb-2 font-medium">{{ t('admin.groups.modelAllowlist.selectedRules') }}</h4>
          <p v-if="!selected.length">{{ t('admin.groups.modelAllowlist.previewEmpty') }}</p>
          <ul v-else class="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            <li v-for="item in selected" :key="item.id" class="min-w-0">
              <button type="button" class="btn btn-tonal btn-sm max-w-full"
                :aria-label="t('admin.groups.modelAllowlist.removeRule', { rule: item.id })" @click="toggleModelAllowlistItem(state, item.id)">
                <span class="min-w-0 whitespace-normal break-all">{{ item.id }}</span>
                <Icon name="x" size="xs" />
              </button>
            </li>
          </ul>
        </div>
        <div v-if="ready" class="min-w-0">
          <h4 class="mb-2 font-medium">{{ t('admin.groups.modelAllowlist.candidatePreview') }}</h4>
          <p v-if="!preview.matches.length">{{ t('admin.groups.modelAllowlist.noCandidates') }}</p>
          <ul v-else class="max-h-36 space-y-1 overflow-y-auto">
            <li v-for="model in preview.matches" :key="model" class="break-all">{{ model }}</li>
          </ul>
        </div>
        <p class="text-ink-muted sm:col-span-2">{{ t('admin.groups.modelAllowlist.previewHint') }}</p>
      </div>
    </details>
    <div class="flex flex-wrap items-center gap-2">
      <input v-model="search" type="search" class="input min-w-0 flex-1 basis-48" @keydown.enter.prevent
        :placeholder="t('admin.groups.modelAllowlist.search')" :aria-label="t('admin.groups.modelAllowlist.search')" />
      <span v-if="filtering" aria-live="polite">{{ t('admin.groups.modelAllowlist.filteredScope', { count: visible.items.length }) }}</span>
      <fieldset v-if="state.items.length" :disabled="!visible.items.length" class="flex min-w-0 flex-wrap items-center gap-1 disabled:opacity-50">
        <button type="button" class="btn btn-ghost btn-sm" @click="selectAllModelAllowlistItems(visible)">
          {{ t('admin.groups.modelAllowlist.selectAll') }}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" @click="invertModelAllowlistSelection(visible)">
          {{ t('admin.groups.modelAllowlist.invertSelection') }}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" @click="clearModelAllowlistSelection(visible)">
          {{ t('admin.groups.modelAllowlist.clearAll') }}
        </button>
      </fieldset>
    </div>
    <p v-if="ready && !state.items.length" class="text-ink-muted">{{ t('admin.groups.modelAllowlist.empty') }}</p>
    <div v-if="state.items.length" class="choice-list overflow-y-auto">
      <p v-if="!visible.items.length" class="p-2 text-ink-muted">{{ t('admin.groups.modelAllowlist.noSearchMatches') }}</p>
      <div v-for="(item, index) in visible.items" :key="item.id" class="flex items-center gap-1 rounded-2xl bg-surface px-3">
        <label class="flex min-w-0 flex-1 items-center gap-3">
          <input v-model="item.selected" type="checkbox" />
          <span class="min-w-0 break-all">
            {{ item.id }}
            <StatusBadge v-if="item.id.includes('*')" status="wildcard" tone="primary" :label="t('admin.groups.modelAllowlist.wildcardTag')" />
            <span v-else-if="ready && preview.covered.has(item.id.toLowerCase())" class="block text-ink-muted">
              {{ t('admin.groups.modelAllowlist.coveredBy', { rule: preview.covered.get(item.id.toLowerCase()) }) }}
            </span>
          </span>
        </label>
        <template v-if="!filtering">
          <button type="button" class="btn btn-ghost btn-icon btn-sm" :disabled="index === 0"
            :aria-label="t('admin.groups.modelAllowlist.moveUp', { rule: item.id })" @click="moveModelAllowlistItem(state, index, index - 1)">
            <Icon name="arrowUp" size="sm" />
          </button>
          <button type="button" class="btn btn-ghost btn-icon btn-sm" :disabled="index === state.items.length - 1"
            :aria-label="t('admin.groups.modelAllowlist.moveDown', { rule: item.id })" @click="moveModelAllowlistItem(state, index, index + 1)">
            <Icon name="arrowDown" size="sm" />
          </button>
        </template>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <input v-model="entry" type="text" class="input min-w-0 flex-1 basis-48"
        :placeholder="t('admin.groups.modelAllowlist.customPlaceholder')" :aria-label="t('admin.groups.modelAllowlist.customPlaceholder')"
        :aria-invalid="!!error" :aria-describedby="error ? errorId : undefined" @input="error = null" @keydown.enter.prevent="addEntry" />
      <button type="button" class="btn btn-tonal" @click="addEntry">{{ t('admin.groups.modelAllowlist.addCustom') }}</button>
    </div>
    <p v-if="error" :id="errorId" role="alert" class="input-error-text">{{ t(`admin.groups.modelAllowlist.errors.${error}`) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  addCustomModelAllowlistItem, clearModelAllowlistSelection, invertModelAllowlistSelection,
  matchesModelAllowlistSearch, moveModelAllowlistItem, previewModelAllowlist,
  selectAllModelAllowlistItems, toggleModelAllowlistItem, type ModelAllowlistAddError, type ModelAllowlistState,
} from './groupModelAllowlist'

const props = defineProps<{ state: ModelAllowlistState, loading: boolean, unavailable: boolean }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
const errorId = useId()
const search = ref('')
const entry = ref('')
const error = ref<ModelAllowlistAddError | null>(null)
const ready = computed(() => !props.loading && !props.unavailable)
const selected = computed(() => props.state.items.filter(item => item.selected))
const preview = computed(() => previewModelAllowlist(props.state))
const filtering = computed(() => !!search.value.trim())
// Keep the draft's item references so bulk actions affect only the filtered rows.
const visible = computed(() => ({
  items: filtering.value
    ? props.state.items.filter(item => matchesModelAllowlistSearch(item.id, search.value))
    : props.state.items,
}))
function addEntry() {
  error.value = addCustomModelAllowlistItem(props.state, entry.value)
  if (error.value) return
  search.value = ''
  entry.value = ''
}
</script>
