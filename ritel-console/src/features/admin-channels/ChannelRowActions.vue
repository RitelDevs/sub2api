<template>
  <div class="flex flex-wrap items-center justify-end gap-1" role="group" :aria-label="name">
    <button
      v-for="action in actions" :key="action.id" type="button" class="btn btn-ghost btn-icon min-h-11 !w-11"
      :class="action.id === 'delete' ? 'text-[var(--ritel-danger)]' : 'text-ink'"
      :data-testid="action.testId" :title="t(action.label)" :aria-label="`${t(action.label)} · ${name}`"
      :disabled="busy && (action.id === 'copy' || action.id === 'export')" @click="emit('action', action.id)"
    >
      <Icon :name="action.icon" size="sm" />
      <span class="sr-only">{{ t(action.label) }}</span>
    </button>
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.channelPricingListActions" :user-id="noticeUserId" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'

defineProps<{ name: string; busy: boolean; noticeUserId?: number }>()
const { t } = useI18n()
const actions = [
  { id: 'edit', icon: 'edit', label: 'common.edit', testId: undefined },
  { id: 'copy', icon: 'copy', label: 'admin.channels.pricingTransfer.copy', testId: 'copy-channel-pricing' },
  { id: 'export', icon: 'download', label: 'admin.channels.pricingTransfer.export', testId: 'export-channel-pricing' },
  { id: 'delete', icon: 'trash', label: 'common.delete', testId: undefined },
] as const
const emit = defineEmits<{ action: [id: typeof actions[number]['id']] }>()
</script>
