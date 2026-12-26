<template>
  <div class="flex flex-wrap items-center gap-1.5" role="group" :aria-label="label">
    <span v-for="preset in presets" :key="preset" class="inline-flex items-center gap-1.5">
      <button type="button" class="chip" :data-testid="testId(preset)"
        :data-on="active === preset" :aria-pressed="active === preset" :disabled="loading"
        @click="emit('select', preset)">{{ t(`profitOps.${preset}`) }}</button>
      <NewFeatureBadge v-if="preset === 'today'" :notice-id="NEW_FEATURE_NOTICES.profitOperationsToday" :user-id="userId" />
      <NewFeatureBadge v-if="preset === 'lastMonth' && userId && notices.isDismissed(userId, NEW_FEATURE_NOTICES.profitOperationsToday)"
        :notice-id="NEW_FEATURE_NOTICES.profitOperationsTimeRanges" :user-id="userId" />
    </span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import { presets, type TimePreset } from './timeRange'

defineProps<{
  active: TimePreset | '' | null
  loading: boolean
  label: string
  userId?: number
  testId: (preset: TimePreset) => string
}>()
const emit = defineEmits<{ select: [preset: TimePreset] }>()
const { t } = useI18n()
const notices = useNewFeatureNoticeStore()
</script>
