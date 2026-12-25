<template>
  <div v-if="dirty || busy" class="settings-save-bar" role="region" :aria-label="label" data-testid="settings-save-bar">
    <span role="status">{{ label }} · {{ t('consoleExperience.unsaved') }}</span>
    <div class="flex gap-2 shrink-0">
      <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="$emit('discard')">{{ t('consoleExperience.discard') }}</button>
      <button type="button" class="btn btn-primary btn-sm" :disabled="busy || disabled" @click="$emit('save')">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
withDefaults(defineProps<{ dirty: boolean; busy?: boolean; disabled?: boolean; label: string }>(), { busy: false, disabled: false })
defineEmits<{ save: []; discard: [] }>()
const { t } = useI18n()
</script>
<style scoped>
.settings-save-bar { display: flex; flex: 1 1 auto; align-items: center; justify-content: flex-end; gap: 12px; font-size: 14px; color: var(--ritel-primary); font-weight: 550; }
.settings-save-bar .btn { min-height: 44px; }
@media (max-width: 767px) {
  .settings-save-bar { width: 100%; flex-basis: 100%; justify-content: space-between; gap: 6px; font-size: 13px; }
  .settings-save-bar .btn { padding-inline: 14px; }
}
</style>
