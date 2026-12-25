<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { VideoTask } from '@/api/videoTasks'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useVideoPresentation } from './presentation'
import VideoTaskOutput from './VideoTaskOutput.vue'

const props = defineProps<{ task: VideoTask; visible: boolean; loading: boolean; error: boolean }>()
defineEmits<{ close: []; refresh: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const { badge, duration, keyName } = useVideoPresentation()
const interrupted = computed(() => ['failed', 'cancelled'].includes(props.task.status))
const unavailable = computed(() => props.error || !!props.task.refresh_error)
const groups = computed(() => {
  const { task } = props
  const unknown = t('videoTasks.unknown')
  const seconds = (value: number | null) => value == null ? unknown : `${value} s`
  const cost = (value?: string | null) => value == null ? unknown : `$${value} USD`
  const state = (value: string, allowed: string[]) => allowed.includes(value) ? t(`videoTasks.${value}`) : unknown
  const settlement = state(task.settlement_status, ['precharged', 'review', 'settling', 'settled', 'released'])
  const billing = {
    title: 'billing', summary: settlement,
    fields: [
      ['refund', state(task.refund_status, ['pending', 'refunded'])], ['refundAmount', cost(task.refund_amount)],
      ['actualCost', cost(task.actual_cost)], ['holdAmount', cost(task.precharged_amount)], ['settlement', settlement],
    ],
  }
  const parameters = {
    title: 'parameters', summary: task.model,
    fields: [
      ['model', task.model || unknown], ['apiKey', task.api_key_name ? `${task.api_key_name} (#${task.api_key_id})` : keyName(task.api_key_id, '')],
      ['endpoint', task.endpoint || unknown], ['requestedResolution', task.requested_resolution || unknown],
      ['requestedDuration', seconds(task.requested_duration_seconds)], ['resolution', task.resolution || unknown],
      ['videoDuration', seconds(task.video_duration_seconds)], ['generationDuration', duration(task.generation_duration_ms)],
      ['createdAt', formatTimestamp(task.created_at) || unknown],
    ],
  }
  return interrupted.value ? [billing, parameters] : [parameters, billing]
})
</script>

<template>
  <BaseDialog show :title="t('videoTasks.details')" :width="task.outputs?.length > 1 ? 'extra-wide' : 'wide'" @close="$emit('close')">
    <div class="grid min-w-0 grid-cols-1 gap-4" data-testid="video-task-detail">
      <header class="flex items-center gap-3">
        <StatusBadge v-bind="badge(task.status)" />
        <p class="min-w-0 flex-1 text-lg [overflow-wrap:anywhere]">{{ task.prompt_summary || task.model }}</p>
        <RefreshButton v-if="!unavailable" class="shrink-0" :label="t('videoTasks.refreshStatus')" :spinning="loading" :disabled="loading" @click="$emit('refresh')" />
      </header>
      <div v-if="unavailable" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-3">
        {{ t('videoTasks.statusUnavailable') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('refresh')">{{ t('videoTasks.retry') }}</button>
      </div>
      <div v-if="task.outputs?.length" class="grid min-w-0 grid-cols-1 gap-3" :class="{ 'lg:grid-cols-2': task.outputs.length > 1 }">
        <VideoTaskOutput v-for="(output, index) in task.outputs" :key="output.id" :task-id="task.id" :output="output" :index="index" :visible="visible" />
      </div>
      <div v-else-if="interrupted" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[26px] p-5">
        <p class="min-w-0 flex-[1_1_18rem]">{{ t('videoTasks.resubmitHint') }}</p>
        <button v-if="task.prompt_summary" type="button" class="btn btn-secondary" @click="copyToClipboard(task.prompt_summary)">
          <Icon name="copy" size="sm" />{{ t('videoTasks.copySummary') }}
        </button>
      </div>
      <p v-else-if="!unavailable" role="status" class="card-tone-blue rounded-[26px] px-5 py-4">{{ t(loading ? 'videoTasks.loading' : 'videoTasks.noMedia') }}</p>
      <div class="flex flex-wrap items-center justify-between gap-x-3">
        <code class="min-w-0 break-all">{{ task.task_id }}</code>
        <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="copyToClipboard(task.task_id)">
          <Icon name="copy" size="sm" />{{ t('videoTasks.copy') }}
        </button>
      </div>
      <div class="grid min-w-0 grid-cols-1 gap-2">
        <details v-for="group in groups" :key="group.title" :open="interrupted && group.title === 'billing'" class="rounded-[22px] bg-surface-2 px-5">
          <summary tabindex="0" class="flex-wrap justify-between gap-x-3 py-3 font-semibold">
            {{ t(`videoTasks.${group.title}`) }}<span class="font-normal text-ink-muted">{{ group.summary }}</span>
          </summary>
          <dl class="grid gap-x-6 gap-y-4 pb-5 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="[label, value] in group.fields" :key="label" class="min-w-0 max-sm:flex max-sm:flex-wrap max-sm:justify-between max-sm:gap-x-3">
              <dt class="text-ink-muted">{{ t(`videoTasks.${label}`) }}</dt>
              <dd class="mt-0.5 font-medium tabular-nums [overflow-wrap:anywhere]">{{ value }}</dd>
            </div>
          </dl>
        </details>
      </div>
    </div>
  </BaseDialog>
</template>
