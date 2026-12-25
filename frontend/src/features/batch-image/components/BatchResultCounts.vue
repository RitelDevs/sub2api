<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BatchImageJob } from '@/api/batchImage'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import { terminal } from '../batchImageDomain'

defineProps<{ job: BatchImageJob }>()
const { t } = useI18n()
</script>
<template>
  <div class="inline-block max-w-full tabular-nums">
    <div class="flex flex-wrap items-baseline gap-x-2">
      <span class="text-[var(--ritel-leaf-deep)]"><span class="sr-only">{{ t('batchImage.itemStatus.succeeded') }}</span>{{ job.success_count }}</span>
      <span aria-hidden="true" class="text-ink-muted">/</span>
      <span :class="job.fail_count ? 'text-[var(--ritel-danger)]' : 'text-ink-muted'"><span class="sr-only">{{ t('batchImage.itemStatus.failed') }}</span>{{ job.fail_count }}</span>
      <span class="text-xs text-ink-muted">{{ t('batchImage.list.totalCount', { n: job.item_count }) }}</span>
    </div>
    <WavyProgress v-if="!terminal(job) && job.item_count" :value="(job.success_count + job.fail_count) / job.item_count * 100" :label="t('batchImage.columns.result')" />
  </div>
</template>
