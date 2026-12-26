<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-3">
      <div>
        <label :for="id" class="input-label mb-0">{{ t('admin.accounts.poolMode') }}</label>
        <p class="input-hint">{{ t('admin.accounts.poolModeHint') }}</p>
      </div>
      <Toggle :id="id" v-model="draft.enabled" :aria-label="t('admin.accounts.poolMode')" />
    </div>
    <template v-if="draft.enabled">
      <p class="text-sm text-[var(--ritel-primary)]">{{ t('admin.accounts.poolModeInfo') }}</p>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="min-w-0">
          <span class="input-label">{{ t('admin.accounts.poolModeRetryCount') }}</span>
          <input v-model.number="draft.retries" type="number" min="0" :max="MAX_POOL_RETRIES" step="1" class="input" />
          <span class="input-hint block">{{ t('admin.accounts.poolModeRetryCountHint', { default: DEFAULT_POOL_RETRIES, max: MAX_POOL_RETRIES }) }}</span>
        </label>
        <label class="min-w-0">
          <span class="input-label">{{ t('admin.accounts.poolModeRetryStatusCodes') }}</span>
          <input v-model="draft.codes" type="text" class="input" :placeholder="DEFAULT_RETRY_CODES" />
          <span class="input-hint block">{{ t('admin.accounts.poolModeRetryStatusCodesHint', { default: DEFAULT_RETRY_CODES }) }}</span>
        </label>
      </div>
      <slot />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import { DEFAULT_POOL_RETRIES, MAX_POOL_RETRIES, DEFAULT_RETRY_CODES, type PoolModeDraft } from './accountRetry'

const draft = defineModel<PoolModeDraft>({ required: true })
const { t } = useI18n()
const id = useId()
</script>
