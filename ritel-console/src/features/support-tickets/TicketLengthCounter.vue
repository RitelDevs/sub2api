<template>
  <span class="text-sm tabular-nums" :class="max != null && count > max ? 'font-semibold text-[var(--ritel-danger)]' : 'text-ink-muted'">
    <template v-if="max != null">{{ t('supportTickets.form.counter', { count, max }) }}</template>
    <span v-else-if="max === undefined" role="status">{{ t('supportTickets.form.checkingLimit') }}</span>
    <template v-else>
      <span role="alert">{{ t('supportTickets.form.limitUnavailable') }}</span>
      <button type="button" class="btn btn-ghost btn-sm" data-testid="ticket-limit-retry" @click="emit('retry')">{{ t('common.retry') }}</button>
    </template>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ count: number; max: number | null | undefined }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>
