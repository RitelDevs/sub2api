<template>
  <p v-if="banned" class="rounded-[22px] bg-surface-2 px-5 py-3.5 text-[var(--ritel-danger)]" role="alert" data-testid="ticket-banned">
    {{ t('supportTickets.bannedNotice') }}
    <slot />
  </p>
  <p v-else-if="until" class="card-tone-orange rounded-[22px] px-5 py-3.5" role="status" data-testid="ticket-temp-banned">
    {{ t('supportTickets.tempBannedNotice', { time: formatTimestamp(until) }) }}
    <slot />
  </p>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatTimestamp } from '@/utils/consoleDisplay'

defineProps<{ banned?: boolean; until?: string }>()
const { t } = useI18n()
</script>
