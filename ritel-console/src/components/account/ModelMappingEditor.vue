<template>
  <div class="min-w-0 space-y-3" :data-testid="grok ? 'grok-model-mapping-editor' : undefined">
    <slot />
    <div v-for="(row, index) in rows" :key="rowKey(row)" class="mapping-row"
      :data-testid="grok ? 'grok-model-mapping-row' : undefined">
      <label class="min-w-0">
        <span class="input-label">{{ t(grok ? 'admin.accounts.grokModelDiagnostics.requestColumn' : 'admin.accounts.requestModel') }}</span>
        <input v-model="row.from" type="text" class="input" :data-testid="inputTestId"
          :placeholder="t(shortLabels ? 'admin.accounts.fromModel' : 'admin.accounts.requestModel')"
          :aria-label="grok ? t('admin.accounts.grokModelDiagnostics.mappingFromAria', { index: index + 1 }) : undefined"
          :aria-invalid="!isValidWildcardPattern(row.from.trim())" />
        <span v-if="!isValidWildcardPattern(row.from.trim())" class="input-hint text-[var(--ritel-danger)]">{{ t('admin.accounts.wildcardOnlyAtEnd') }}</span>
      </label>
      <label class="min-w-0">
        <span class="input-label">{{ t(grok ? 'admin.accounts.grokModelDiagnostics.targetColumn' : 'admin.accounts.actualModel') }}</span>
        <input v-model="row.to" type="text" class="input" :data-testid="inputTestId"
          :placeholder="t(shortLabels ? 'admin.accounts.toModel' : 'admin.accounts.actualModel')"
          :aria-label="grok ? t('admin.accounts.grokModelDiagnostics.mappingTargetAria', { index: index + 1 }) : undefined"
          :aria-invalid="row.to.includes('*')" />
        <span v-if="row.to.includes('*')" class="input-hint text-[var(--ritel-danger)]">{{ t('admin.accounts.targetNoWildcard') }}</span>
      </label>
      <button type="button" class="workspace-icon-action remove"
        :aria-label="grok ? t('admin.accounts.grokModelDiagnostics.removeMappingAria', { index: index + 1 }) : t('consoleFields.remove')"
        :class="grok ? 'text-ink-muted' : 'text-[var(--ritel-danger)]'" @click="remove(index)">
        <Icon name="trash" size="sm" aria-hidden="true" />
      </button>
    </div>
    <button ref="addButton" type="button" class="btn btn-secondary w-full" :data-testid="grok ? 'grok-model-mapping-add' : addTestId"
      @click="add()">
      <Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.accounts.addMapping') }}
    </button>
    <div v-if="presets?.length" class="flex flex-wrap gap-2">
      <button v-for="preset in presets" :key="JSON.stringify([preset.from, preset.to])" type="button"
        class="chip min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]" @click="add(preset)">+ {{ preset.label }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { isValidWildcardPattern, type ModelMappingEntry } from '@/composables/useModelWhitelist'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import Icon from '@/components/icons/Icon.vue'

defineProps<{
  presets?: readonly (ModelMappingEntry & { label: string })[]
  grok?: boolean
  shortLabels?: boolean
  inputTestId?: string
  addTestId?: string
}>()
const rows = defineModel<ModelMappingEntry[]>({ required: true })
const rowKey = createStableObjectKeyResolver<ModelMappingEntry>('mapping')
const { t } = useI18n()
const app = useAppStore()
const addButton = ref<HTMLButtonElement>()

async function add(preset?: ModelMappingEntry) {
  if (preset && rows.value.some(row => row.from.trim() === preset.from)) {
    app.showInfo(t('admin.accounts.mappingExists', { model: preset.from }))
    return
  }
  rows.value = [...rows.value, { from: preset?.from ?? '', to: preset?.to ?? '' }]
  if (!preset) {
    await nextTick()
    addButton.value?.previousElementSibling?.querySelector('input')?.focus()
  }
}

async function remove(index: number) {
  rows.value = rows.value.filter((_, i) => i !== index)
  await nextTick()
  const buttons = addButton.value?.parentElement?.querySelectorAll<HTMLButtonElement>('.mapping-row .remove')
  ;(buttons?.[index] ?? buttons?.[index - 1] ?? addButton.value)?.focus()
}
</script>

<style scoped>
.mapping-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 44px; gap: 8px; align-items: start; }
.remove { align-self: center; min-width: 44px; min-height: 44px; }
@media (max-width: 640px) {
  .mapping-row { grid-template-columns: minmax(0, 1fr) 44px; }
  .mapping-row > label { grid-column: 1; }
  .remove { grid-row: 1 / 3; grid-column: 2; }
}
</style>
