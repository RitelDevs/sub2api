<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-3">
      <div v-if="!bulk" class="min-w-0">
        <p class="input-label mb-0">{{ t('admin.accounts.headerOverride.title') }}</p>
        <p class="input-hint">{{ t('admin.accounts.headerOverride.hint') }}</p>
      </div>
      <Toggle v-model="headers.enabled" :aria-label="t('admin.accounts.headerOverride.title')" />
    </div>
    <template v-if="headers.enabled">
      <div class="rounded-[18px] theme-info-panel p-3">
        <p class="text-xs text-[var(--ritel-primary)]">
          <Icon name="exclamationCircle" size="sm" class="mr-1 inline" :stroke-width="2" />
          {{ t('admin.accounts.headerOverride.info') }}
        </p>
      </div>
      <p v-if="bulk" class="text-xs text-[var(--ritel-gold-deep)]">{{ t('admin.accounts.headerOverride.bulkReplaceHint') }}</p>
      <HeaderOverrideEditor v-model:rows="headers.rows" :allow-variables="allowVariables" :user-id="userId" />
    </template>
    <p v-else-if="bulk" class="text-xs text-ink-muted">{{ t('admin.accounts.headerOverride.bulkDisableHint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import HeaderOverrideEditor from './HeaderOverrideEditor.vue'
import type { HeaderDraft } from './accountUpstreamFields'

defineProps<{ userId?: number; allowVariables: boolean; bulk?: boolean }>()
const headers = defineModel<HeaderDraft>({ required: true })
const { t } = useI18n()
</script>
