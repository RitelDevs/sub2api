<template>
  <section class="space-y-3 rounded-[18px] p-3 bg-surface-2" data-testid="bps-search-options">
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2 text-sm font-medium">
        <input v-model="enabled" type="checkbox" data-testid="excel-bps-web-search" />
        {{ t('admin.accounts.openai.excelBPSWebSearch') }}
      </label>
      <NewFeatureBadge v-if="auth.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.bpsAccountSearch" :user-id="auth.user?.id" />
    </div>
    <p class="text-xs leading-5 text-ink-muted">{{ t('admin.accounts.openai.excelBPSWebSearchDesc') }}</p>
    <label class="flex items-center gap-2 text-sm">
      <input v-model="automatic" :disabled="!enabled" type="checkbox" data-testid="excel-bps-web-search-auto" />
      {{ t('admin.accounts.openai.excelBPSWebSearchAuto') }}
    </label>
    <p class="text-xs leading-5 text-ink-muted">{{ t('admin.accounts.openai.excelBPSWebSearchAutoDesc') }}</p>
  </section>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
const enabled = defineModel<boolean>('enabled', { default: false })
const automatic = defineModel<boolean>('automatic', { default: false })
const { t } = useI18n()
const auth = useAuthStore()
watch(enabled, value => { if (!value) automatic.value = false })
</script>
