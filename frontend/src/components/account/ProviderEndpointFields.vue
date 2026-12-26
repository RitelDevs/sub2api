<template>
  <fieldset class="min-w-0 space-y-3">
    <legend class="input-label">{{ t('admin.accounts.cnProviders.apiProtocol.endpoints') }}</legend>
    <label v-for="{ value, labelKey } in endpoints" :key="value" class="block min-w-0">
      <span class="input-label">{{ t(`admin.accounts.cnProviders.apiProtocol.${labelKey}`) }}</span>
      <input v-model="urls[value]" type="text" inputmode="url" class="input" :data-testid="`cn-adaptive-base-url-${value}`" />
    </label>
    <p v-if="!endpoints.some(endpoint => endpoint.value === 'responses')" class="input-hint">
      {{ t('admin.accounts.cnProviders.apiProtocol.responsesFallbackDesc') }}
    </p>
  </fieldset>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { nativeEndpoints, ProviderRoute } from './providerRouting'
defineProps<{ endpoints: ReturnType<typeof nativeEndpoints> }>()
const urls = defineModel<ProviderRoute['endpoints']>({ required: true })
const { t } = useI18n()
</script>
