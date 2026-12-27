<template>
  <fieldset class="min-w-0 space-y-2">
    <legend class="text-sm font-medium" :class="{ 'sr-only': hideLabel }">{{ label }}</legend>
    <label v-if="allowAll" class="flex items-center gap-3 text-sm">
      <input :checked="!model.length" :disabled="!groups.length && !model.length" type="checkbox" @change="selectAllMode" />
      {{ t('qqbot.workspace.allGroups') }}
    </label>
    <input v-model="search" type="search" class="input" :placeholder="t('qqbot.workspace.searchGroup')" :aria-label="t('qqbot.workspace.searchGroup')" />
    <div class="choice-list">
      <label v-for="item in filtered" :key="item.id">
        <input type="checkbox" :data-testid="optionTestId" :value="item.id" :checked="selected.has(item.id)"
          :disabled="allowAll && selected.size === 1 && selected.has(item.id)" @change="toggle(item.id)" />
        <span class="choice-label">
          {{ item.name || item.id }}
          <code v-if="item.name && item.name !== item.id">{{ item.id }}</code>
          <small v-if="item.removed && removedLabel" class="text-[var(--ritel-danger)]">{{ removedLabel }}</small>
        </span>
      </label>
      <p v-if="!filtered.length" class="p-3 text-sm text-ink-muted">{{ t('common.noData') }}</p>
    </div>
    <p class="text-sm text-ink-muted" aria-live="polite">{{ allowAll && !model.length ? t('qqbot.workspace.allGroupsHelp') : t('qqbot.workspace.selectedGroups', { count: selected.size }) }}</p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { QQGroupPolicy } from '@/api/qqbot'

const model = defineModel<string[]>({ required: true })
const props = defineProps<{
  groups: string[]
  policies?: QQGroupPolicy[]
  names?: Record<string, string>
  label: string
  hideLabel?: boolean
  removedLabel?: string
  allowAll?: boolean
  optionTestId?: string
}>()
const { t } = useI18n()
const search = ref('')
const selected = computed(() => new Set(model.value))
const options = computed(() => {
  const current = new Set(props.groups)
  const labels = new Map(props.policies?.map(policy => [policy.group_id, policy.label]))
  // Keep saved groups visible even if they are no longer available for new rules.
  return [...new Set([...current, ...selected.value])].map(id => {
    const original = props.names?.[id] || ''
    const name = labels.get(id) || original
    return { id, name, removed: !current.has(id), keywords: `${id} ${name} ${original}`.toLowerCase() }
  })
})
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return options.value.filter(item => item.keywords.includes(query))
})
function toggle(id: string) {
  // [] can mean all groups. Only the explicit all-groups control may widen the scope.
  if (props.allowAll && selected.value.size === 1 && selected.value.has(id)) return
  model.value = selected.value.has(id) ? model.value.filter(group => group !== id) : [...model.value, id]
}
function selectAllMode(event: Event) {
  model.value = (event.target as HTMLInputElement).checked ? [] : [...new Set(props.groups)]
}
</script>
