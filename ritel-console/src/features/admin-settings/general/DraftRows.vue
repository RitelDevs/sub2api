<script setup lang="ts" generic="T extends object">
import { nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'

const props = defineProps<{
  items: T[]
  addLabel: string
  addTestId?: string
  removeLabel?: string
  removeDisabled?: boolean
}>()
const emit = defineEmits<{ add: []; remove: [index: number] }>()
const { t } = useI18n()
const group = useId()
// Slugs are editable and new menus have no server ID. Follow the draft object across moves.
const keyOf = createStableObjectKeyResolver<T>('settings-row')
const list = ref<HTMLElement>()
const addButton = ref<HTMLButtonElement>()

async function add() {
  emit('add')
  await nextTick()
  const row = list.value?.lastElementChild as HTMLDetailsElement | null
  if (!row) return
  row.open = true
  row.querySelector<HTMLInputElement>('input[type="text"]')?.focus()
}

async function remove(index: number) {
  if (props.removeDisabled) return
  emit('remove', index)
  await nextTick()
  const row = list.value?.children[index] ?? list.value?.lastElementChild
  const target = row?.querySelector('summary') ?? addButton.value
  target?.focus()
}
</script>

<template>
  <div class="min-w-0 space-y-3">
    <div v-if="items.length" ref="list" class="segmented">
      <details v-for="(item, index) in items" :key="keyOf(item)" :name="group">
        <summary class="segmented-row">
          <slot name="summary" :item="item" :index="index" />
        </summary>
        <div class="space-y-4 px-4 pb-3 pt-2 sm:px-5">
          <slot :item="item" :index="index" />
          <div class="flex flex-wrap items-center gap-1">
            <slot name="actions" :item="item" :index="index" />
            <button
              type="button"
              class="btn btn-ghost btn-sm ml-auto text-[var(--ritel-danger)]"
              :disabled="removeDisabled"
              :title="removeLabel"
              @click="remove(index)"
            >
              <Icon name="trash" size="sm" aria-hidden="true" />
              {{ removeLabel ?? t('consoleFields.remove') }}
            </button>
          </div>
        </div>
      </details>
    </div>
    <button ref="addButton" type="button" class="btn btn-tonal btn-sm" :data-testid="addTestId" @click="add">
      <Icon name="plus" size="sm" aria-hidden="true" />
      {{ addLabel }}
    </button>
  </div>
</template>
