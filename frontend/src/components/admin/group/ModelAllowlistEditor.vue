<template>
  <section class="pt-4">
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <h4 class="text-sm font-medium text-ink">{{ t('admin.groups.modelAllowlist.title') }}</h4>
        <p class="input-hint">{{ t('admin.groups.modelAllowlist.hint') }}</p>
      </div>
      <Toggle
        :model-value="state.enabled"
        :aria-label="t('admin.groups.modelAllowlist.title')"
        @update:model-value="state = { ...state, enabled: $event }"
      />
    </div>
    <div v-if="state.enabled" class="overflow-hidden rounded-[18px] bg-surface-2">
      <div v-if="!loading && state.items.length" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span class="text-sm text-ink-muted">
          {{ t('admin.groups.modelAllowlist.selectedSummary', { selected: selectedCount, total: state.items.length }) }}
        </span>
        <div class="flex items-center gap-1">
          <button type="button" class="btn btn-ghost btn-sm" @click="updateSelection(selectAllModelAllowlistItems)">
            {{ t('admin.groups.modelAllowlist.selectAll') }}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="updateSelection(invertModelAllowlistSelection)">
            {{ t('admin.groups.modelAllowlist.invertSelection') }}
          </button>
        </div>
      </div>
      <div class="max-h-64 overflow-y-auto p-2">
        <p v-if="loading" class="text-sm text-ink-muted" role="status">{{ t('admin.groups.modelAllowlist.loading') }}</p>
        <p v-else-if="!state.items.length" class="text-sm text-ink-muted">{{ t('admin.groups.modelAllowlist.empty') }}</p>
        <div v-for="(item, index) in state.items" :key="item.id" class="flex items-center gap-2 px-3">
          <label class="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <input type="checkbox" :checked="item.selected" @change="toggleItem(index)" />
            <span class="min-w-0 break-all">
              {{ item.id }}
              <StatusBadge
                v-if="item.id.includes('*')"
                status="wildcard"
                tone="primary"
                :label="t('admin.groups.modelAllowlist.wildcardTag')"
              />
            </span>
          </label>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            :aria-label="t('consoleFields.moveUp')"
            :disabled="index === 0"
            @click="moveItem(index, index - 1)"
          >
            <Icon name="arrowUp" size="sm" />
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            :aria-label="t('consoleFields.moveDown')"
            :disabled="index === state.items.length - 1"
            @click="moveItem(index, index + 1)"
          >
            <Icon name="arrowDown" size="sm" />
          </button>
        </div>
      </div>
      <div class="px-3 py-2">
        <div class="flex items-end gap-2">
          <label class="min-w-0 flex-1">
            <span class="input-label">{{ t('admin.groups.modelAllowlist.customPlaceholder') }}</span>
            <input
              v-model="customEntry"
              type="text"
              class="input"
              :placeholder="t('admin.groups.modelAllowlist.customPlaceholder')"
              :aria-invalid="!!state.customError"
              :aria-describedby="state.customError ? errorId : undefined"
              @keydown.enter.prevent="submitCustomEntry"
            />
          </label>
          <button type="button" class="btn btn-tonal" @click="submitCustomEntry">
            {{ t('admin.groups.modelAllowlist.addCustom') }}
          </button>
        </div>
        <p v-if="state.customError" :id="errorId" class="input-error-text" role="alert">
          {{ t(`admin.groups.modelAllowlist.errors.${state.customError}`) }}
        </p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  addCustomModelAllowlistItem,
  invertModelAllowlistSelection,
  moveModelAllowlistItem,
  selectAllModelAllowlistItems,
  selectedModelAllowlistCount,
  type ModelAllowlistAddError,
  type ModelAllowlistState,
} from '@/views/admin/groupModelAllowlist'

defineProps<{ loading: boolean }>()
const state = defineModel<ModelAllowlistState & {
  customEntry?: string
  customError?: ModelAllowlistAddError | null
}>({ required: true })
const { t } = useI18n()
const errorId = useId()
const selectedCount = computed(() => selectedModelAllowlistCount(state.value))
const customEntry = computed({
  get: () => state.value.customEntry ?? '',
  set: (customEntry: string) => { state.value = { ...state.value, customEntry } },
})

function updateSelection(update: (next: ModelAllowlistState) => void) {
  const next = { ...state.value, items: state.value.items.map(item => ({ ...item })) }
  update(next)
  state.value = next
}

function toggleItem(index: number) {
  const items = [...state.value.items]
  const item = items[index]
  items[index] = { ...item, selected: !item.selected }
  state.value = { ...state.value, items }
}

function moveItem(from: number, to: number) {
  const next = { ...state.value, items: [...state.value.items] }
  moveModelAllowlistItem(next, from, to)
  state.value = next
}

function submitCustomEntry() {
  const next = { ...state.value, items: [...state.value.items] }
  next.customError = addCustomModelAllowlistItem(next, customEntry.value)
  if (!next.customError) next.customEntry = ''
  state.value = next
}
</script>
