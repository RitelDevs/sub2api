<template>
  <div class="space-y-3" data-testid="explicit-cache-upstream-section">
    <div class="flex items-center justify-between gap-3">
      <div>
        <label :for="id" class="input-label mb-0">{{ t('admin.accounts.explicitCacheUpstream') }}</label>
        <p class="input-hint">{{ t('admin.accounts.explicitCacheUpstreamHint') }}</p>
      </div>
      <Toggle :id="id" v-model="enabled" data-testid="explicit-cache-upstream-toggle" :aria-label="t('admin.accounts.explicitCacheUpstream')" />
    </div>
    <template v-if="enabled">
      <p class="text-sm text-[var(--ritel-primary)]">{{ t('admin.accounts.explicitCacheUpstreamInfo') }}</p>
      <label class="block">
        <span class="input-label">{{ t('admin.accounts.explicitCacheUpstreamMaxTTL') }}</span>
        <input v-model="ttl" data-testid="explicit-cache-upstream-max-ttl" type="number" min="1" step="1" class="input" placeholder="86400" />
        <span class="input-hint block">{{ t('admin.accounts.explicitCacheUpstreamMaxTTLHint') }}</span>
      </label>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
const enabled = defineModel<boolean>('enabled', { required: true })
const ttl = defineModel<string | number>('ttl', { required: true })
const id = useId()
const { t } = useI18n()
</script>
