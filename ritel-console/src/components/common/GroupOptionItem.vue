<script setup lang="ts">
import type { GroupPlatform, SubscriptionType } from '@/types'
import GroupBadge from './GroupBadge.vue'
import Icon from '@/components/icons/Icon.vue'

withDefaults(defineProps<{
  name: string
  platform: GroupPlatform
  subscriptionType?: SubscriptionType
  rateMultiplier?: number
  userRateMultiplier?: number | null
  peakRateEnabled?: boolean
  peakStart?: string
  peakEnd?: string
  peakRateMultiplier?: number
  description?: string | null
  selected?: boolean
  showCheckmark?: boolean
  alwaysShowRate?: boolean
}>(), { showCheckmark: true })
</script>

<template>
  <div class="flex min-w-0 flex-1 items-start gap-2 text-left">
    <GroupBadge option always-show-rate :truncate="false" :name="name" :platform="platform" :subscription-type="subscriptionType"
      :rate-multiplier="rateMultiplier" :user-rate-multiplier="userRateMultiplier" :peak-rate-enabled="peakRateEnabled"
      :peak-start="peakStart" :peak-end="peakEnd" :peak-rate-multiplier="peakRateMultiplier">
      <span v-if="description" class="mt-1.5 block whitespace-pre-line text-sm text-ink-muted [overflow-wrap:anywhere]">{{ description }}</span>
    </GroupBadge>
    <Icon v-if="selected && showCheckmark" name="check" size="sm" class="mt-1 shrink-0 text-[var(--ritel-primary)]" />
  </div>
</template>
