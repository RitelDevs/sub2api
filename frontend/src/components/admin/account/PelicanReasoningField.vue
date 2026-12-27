<script lang="ts">
import { REASONING_EFFORT_LEVELS } from '@/constants/channel'

export const manualReasoningLevels = [...REASONING_EFFORT_LEVELS, 'ultra']
const scheduledLevels = manualReasoningLevels.filter(level => level !== 'none')
</script>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const effort = defineModel<string>({ required: true })
defineProps<{ scheduled?: boolean; allowDefault?: boolean; disabled?: boolean }>()

function levelLabel(level: string) {
  const suffix = level === 'xhigh' ? 'XHigh' : level[0].toUpperCase() + level.slice(1)
  return t(`admin.accounts.pelicanTest.reasoning${suffix}`)
}
</script>

<template>
  <label class="input-label block">
    {{ t('admin.accounts.pelicanTest.reasoning') }}
    <select v-model="effort" class="input mt-1.5" :disabled="disabled" data-testid="pelican-reasoning">
      <option v-if="allowDefault" value="">{{ t('modelTrace.providerDefault') }}</option>
      <option v-if="scheduled && effort === 'none'" value="none" disabled>{{ levelLabel('none') }}</option>
      <option v-for="level in scheduled ? scheduledLevels : manualReasoningLevels" :key="level" :value="level">
        {{ levelLabel(level) }}
      </option>
    </select>
  </label>
</template>
