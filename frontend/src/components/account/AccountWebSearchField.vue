<template>
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="min-w-0 flex-1 basis-56">
      <p class="input-label mb-0">{{ t('admin.accounts.anthropic.webSearchEmulation') }}</p>
      <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.anthropic.webSearchEmulationDesc') }}</p>
    </div>
    <label class="block w-full min-w-0 sm:w-44">
      <span class="mb-1 block text-xs text-ink-muted">{{ t('admin.settings.webSearchEmulation.title') }}</span>
      <select v-model="mode" class="input text-sm">
        <option value="default">{{ t('admin.accounts.anthropic.webSearchDefault') }}</option>
        <option value="enabled">{{ t('admin.accounts.anthropic.webSearchEnabled') }}</option>
        <option value="disabled">{{ t('admin.accounts.anthropic.webSearchDisabled') }}</option>
      </select>
    </label>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const mode = defineModel<'default' | 'enabled' | 'disabled'>({ required: true })
</script>
