<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SwitchField from '@/components/common/SwitchField.vue'
import SettingsSection from '../SettingsSection.vue'
import { fallbackEfforts, type FallbackEffort } from './reasoningEffortFallback'

const enabled = defineModel<boolean>({ required: true })
const effort = defineModel<FallbackEffort>('effort', { required: true })
const { t } = useI18n()
</script>

<template>
  <SettingsSection anchor="settings-section-reasoning-effort-fallback" :title="t('admin.settings.reasoningEffortFallback.title')">
    <SwitchField id="reasoning-effort-fallback-enabled" v-model="enabled" :label="t('admin.settings.reasoningEffortFallback.enabled')" :hint="t('admin.settings.reasoningEffortFallback.hint')" />
    <div>
      <label for="reasoning-effort-fallback-default" class="input-label">{{ t('admin.settings.reasoningEffortFallback.level') }}</label>
      <select id="reasoning-effort-fallback-default" v-model="effort" class="input max-w-xs" :disabled="!enabled" aria-describedby="fallback-effort-hint">
        <option v-for="level in fallbackEfforts" :key="level" :value="level">{{ level }}</option>
      </select>
      <p id="fallback-effort-hint" class="input-hint">{{ t('admin.settings.reasoningEffortFallback.defaultHint') }}</p>
    </div>
  </SettingsSection>
</template>
