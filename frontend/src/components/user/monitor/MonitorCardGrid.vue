<template>
  <LoadingRegion v-if="loading && items.length === 0" class="segmented">
    <div v-for="i in 5" :key="i" class="skeleton h-36" />
  </LoadingRegion>
  <EmptyState v-else-if="items.length === 0" icon="monitorPulse" :title="t('channelStatus.empty.title')" />
  <div v-else class="segmented">
    <MonitorCard
      v-for="item in items"
      :key="item.id"
      :item="item"
      :window="window"
      :availability-value="resolveAvailability(item)"
      @click="emit('cardClick', item)"
    />
  </div>
</template>

<script setup lang="ts">
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { useI18n } from 'vue-i18n'
import type { UserMonitorView, UserMonitorDetail } from '@/api/channelMonitor'
import EmptyState from '@/components/common/EmptyState.vue'
import MonitorCard from './MonitorCard.vue'

const props = defineProps<{
  items: UserMonitorView[]
  window: '7d' | '15d' | '30d'
  loading: boolean
  detailCache: Record<number, UserMonitorDetail>
}>()

const emit = defineEmits<{
  (e: 'cardClick', item: UserMonitorView): void
}>()

const { t } = useI18n()

function resolveAvailability(item: UserMonitorView): number | null {
  if (props.window === '7d') {
    return item.availability_7d ?? null
  }
  const detail = props.detailCache[item.id]
  if (!detail) return null
  const primary = detail.models.find(m => m.model === item.primary_model)
  if (!primary) return null
  return props.window === '15d' ? primary.availability_15d ?? null : primary.availability_30d ?? null
}
</script>
