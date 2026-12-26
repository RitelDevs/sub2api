<template>
  <fieldset class="space-y-3" data-testid="initial-proxy-pool">
    <div class="flex flex-wrap items-center gap-2">
      <label class="flex items-center gap-2 text-sm"><input :checked="enabled" type="checkbox" data-testid="auto-proxy-enabled" @change="emit('update:enabled', ($event.target as HTMLInputElement).checked)" />{{ t('autoConfig.staticProxy.enable') }}</label>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthProxyPoolManagement" :user-id="userId" />
    </div>
    <p class="text-sm text-muted">{{ t('autoConfig.oauthPool.assignmentHint') }}</p>
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 p-3">
      <span data-testid="oauth-pool-count" class="text-sm">{{ t('autoConfig.oauthPool.summary', { count: modelValue?.length ?? 0 }) }}</span>
      <RouterLink to="/admin/proxies#oauth" data-testid="manage-oauth-pool" class="text-sm font-medium text-[var(--ritel-primary)] underline">{{ t('autoConfig.oauthPool.manage') }}</RouterLink>
    </div>
    <p v-if="enabled && !modelValue?.length" role="alert" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('autoConfig.oauthPool.empty') }}</p>
  </fieldset>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
defineProps<{ enabled?: boolean; modelValue?: number[]; userId?: number }>()
const emit = defineEmits<{ 'update:enabled': [value: boolean] }>()
const { t } = useI18n()
</script>
