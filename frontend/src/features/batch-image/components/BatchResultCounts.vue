<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BatchImageJob } from '@/api/batchImage'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import { terminal } from '../batchImageDomain'

defineProps<{ job: BatchImageJob; alignEnd?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <div class="grid w-full min-w-0 grid-cols-1 gap-1 tabular-nums">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1" :class="{ 'max-md:justify-end': alignEnd }">
      <span>{{ t('batchImage.itemStatus.succeeded') }} <strong>{{ job.success_count }}</strong> / {{ job.item_count }}</span>
      <slot v-if="job.fail_count" name="failures">
        <span class="font-medium text-[var(--ritel-danger)]">{{ t('batchImage.itemStatus.failed') }} {{ job.fail_count }}</span>
      </slot>
    </div>
    <WavyProgress v-if="!terminal(job) && job.item_count" :value="(job.success_count + job.fail_count) / job.item_count * 100" :label="t('batchImage.columns.result')" />
  </div>
</template>
