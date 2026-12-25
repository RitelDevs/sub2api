<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDateTimeToMinute } from '@/utils/format'
import { getRemainingExpiryDuration } from '@/utils/subscriptionQuota'

const props = defineProps<{ expiresAt: string | null }>()
const { t } = useI18n()
const duration = computed(() => props.expiresAt && getRemainingExpiryDuration(props.expiresAt))
const remaining = computed(() => {
  const value = duration.value
  if (!value) return null
  if (value.unit === 'days') return t('admin.subscriptions.daysRemaining', { days: value.days })
  return t(value.hours ? 'admin.subscriptions.hoursMinutesRemaining' : 'admin.subscriptions.minutesRemaining', {
    hours: value.hours, minutes: value.minutes
  })
})
</script>

<template>
  <template v-if="expiresAt">
    <span class="block whitespace-nowrap">{{ formatDateTimeToMinute(expiresAt) }}</span>
    <span v-if="remaining && duration" class="block text-sm"
      :class="duration.unit === 'days' && duration.days > 7 ? 'text-ink-muted' : 'font-semibold text-[var(--ritel-orange-deep)]'">
      {{ remaining }}
    </span>
  </template>
  <span v-else class="text-ink-muted">{{ t('admin.subscriptions.noExpiration') }}</span>
</template>
