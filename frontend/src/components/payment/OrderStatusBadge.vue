<template>
  <StatusBadge :status="status" :label="statusLabel" :tone="statusMap[status] ?? 'neutral'" />
</template>

<script setup lang="ts">
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OrderStatus } from '@/types/payment'

const props = defineProps<{
  status: OrderStatus
}>()

const { t } = useI18n()

const statusMap: Record<OrderStatus, BadgeTone> = {
  PENDING: 'warning',
  PAID: 'info',
  RECHARGING: 'info',
  COMPLETED: 'success',
  EXPIRED: 'neutral',
  CANCELLED: 'neutral',
  FAILED: 'danger',
  REFUND_REQUESTED: 'primary',
  REFUNDING: 'primary',
  REFUND_PENDING: 'primary',
  REFUNDED: 'violet',
  PARTIALLY_REFUNDED: 'violet',
  REFUND_FAILED: 'danger',
}
const statusLabel = computed(() => statusMap[props.status] ? t(`payment.status.${props.status.toLowerCase()}`) : props.status)
</script>
