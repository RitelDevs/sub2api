<template>
  <div class="space-y-3" :data-testid="grok ? 'grok-model-settings' : undefined">
    <span v-if="!bulk" class="input-label">{{ t('admin.accounts.modelRestriction') }}</span>
    <p v-if="unavailable" class="badge-warning rounded-[18px] p-3 text-sm">
      {{ t('admin.accounts.openai.modelRestrictionDisabledByPassthrough') }}
    </p>
    <template v-else>
      <p v-if="bulk" class="input-hint" data-testid="bulk-model-shared-draft-hint">{{ t('admin.accounts.batchUpstream.sharedDraftHint') }}</p>
      <SegmentedControl v-model="mode" :options="options" :label="t('admin.accounts.modelRestriction')"
        :data-testid="grok ? 'grok-model-mode-tabs' : undefined" />
      <slot name="diagnostics" />
      <!-- Only API-key and OAuth editors allow upstream sync to complete in mapping mode. -->
      <div v-if="keepSync || mode === 'whitelist'" v-show="mode === 'whitelist'">
        <p v-if="bulk" class="input-hint">{{ t('admin.accounts.selectAllowedModels') }}</p>
        <slot />
        <p class="input-hint">
          {{ t('admin.accounts.selectedModels', { count }) }}
          <span v-if="!count && !(combined && mappings.length)">{{ t('admin.accounts.supportsAllModels') }}</span>
        </p>
      </div>
      <ModelMappingEditor v-if="mode === 'mapping'" v-model="mappings" :presets="presets" :grok="grok" :short-labels="bedrock">
        <p v-if="!bedrock" class="input-hint">{{ t('admin.accounts.mapRequestModels') }}</p>
      </ModelMappingEditor>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { getPresetMappingsByPlatform, type ModelMappingEntry } from '@/composables/useModelWhitelist'
import ModelMappingEditor from './ModelMappingEditor.vue'

const props = defineProps<{
  platforms: string[]
  count: number
  unavailable?: boolean
  combined?: boolean
  keepSync?: boolean
  bulk?: boolean
  bedrock?: boolean
}>()
const { t } = useI18n()
const mode = defineModel<'whitelist' | 'mapping'>('mode', { required: true })
const mappings = defineModel<ModelMappingEntry[]>('mappings', { required: true })
const grok = computed(() => props.combined && props.platforms[0] === 'grok')
const options = computed(() => [
  { value: 'whitelist' as const, label: t('admin.accounts.modelWhitelist') },
  { value: 'mapping' as const, label: t('admin.accounts.modelMapping') }
])
const presets = computed(() => {
  const seen = new Set<string>()
  return (props.bedrock ? ['bedrock'] : props.platforms).flatMap(getPresetMappingsByPlatform).filter(({ from, to }) => {
    const key = JSON.stringify([from, to])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
})
</script>
