<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Subsite } from '@/api/subsites'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import { formatTeamUsd } from '@/utils/teamFormat'

defineProps<{ site: Subsite }>()
const { t } = useI18n()
const tones: Record<string, BadgeTone> = { active: 'success', pending: 'warning', suspended: 'danger', closed: 'neutral' }
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <StatusBadge :status="site.status" :tone="tones[site.status]" :label="t(`companySites.status.${site.status}`)" />
    <span v-if="site.opening_fee_status === 'charged'" class="tabular-nums">
      {{ t('companySites.feeStatus.charged') }} {{ formatTeamUsd(site.opening_fee_amount) }}
    </span>
    <span v-else-if="site.opening_fee_status === 'refunded'">{{ t('companySites.feeStatus.refunded') }}</span>
  </div>
</template>
