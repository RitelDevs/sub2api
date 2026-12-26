<template>
  <div v-if="error || stats?.updated_at" class="mt-1 max-w-56 text-xs text-ink-muted" data-testid="account-stats-read-status">
    <span v-if="stats?.updated_at">{{ t('admin.accounts.statsRead.updated', { time: formatTimestamp(stats.updated_at) }) }}</span>
    <div v-if="error" role="alert" class="text-[var(--ritel-gold-deep)]">
      {{ error }} <span v-if="stats">{{ t('admin.accounts.statsRead.stale') }}</span>
      <button type="button" :disabled="loading" class="underline" @click="$emit('retry')">{{ t('admin.accounts.statsRead.retry') }}</button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { WindowStats } from '@/types'
import { formatTimestamp } from '@/utils/consoleDisplay'
defineProps<{ stats?: WindowStats | null; error?: string | null; loading?: boolean }>()
defineEmits<{ (e: 'retry'): void }>()
const { t } = useI18n()
</script>
