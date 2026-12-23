<template>
  <div>
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="input-label mb-0">{{ t('admin.accounts.grokCustomBaseUrl.title') }}</p>
        <p class="input-hint">{{ t('admin.accounts.grokCustomBaseUrl.hint') }}</p>
      </div>
      <Toggle v-model="endpoint.enabled" :aria-label="t('admin.accounts.grokCustomBaseUrl.title')" data-testid="grok-custom-base-url-toggle" />
    </div>
    <div v-if="endpoint.enabled" class="space-y-2">
      <label class="block min-w-0">
        <span class="mb-1 block text-xs text-ink-muted">{{ t('admin.accounts.baseUrl') }}</span>
        <input v-model="endpoint.url" type="text" class="input" data-testid="grok-custom-base-url-input"
          :placeholder="t('admin.accounts.grokCustomBaseUrl.placeholder')" />
      </label>
      <GrokBaseUrlPresets @select="endpoint.url = $event" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import GrokBaseUrlPresets from './GrokBaseUrlPresets.vue'
import type { GrokEndpoint } from './accountUpstreamFields'

const endpoint = defineModel<GrokEndpoint>({ required: true })
const { t } = useI18n()
</script>
