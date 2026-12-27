<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { messages } from './messages'
import type { StatsTarget } from './useRowStats'

defineProps<{ target: StatsTarget }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
const { lazy, ready, retry } = useTaskDialogs()
const RowStatsPanel = lazy(() => import('./RowStatsPanel.vue'))
</script>

<template>
  <DialogLoadError v-if="retry" @retry="retry" @close="$emit('close')" />
  <BaseDialog v-else show :title="local(target.kind)" @close="$emit('close')">
    <p class="mb-4 font-semibold [overflow-wrap:anywhere]">{{ target.name }} <span class="text-sm text-ink-muted">#{{ target.id }}</span></p>
    <LoadingRegion v-if="!ready"><div class="skeleton h-28"></div></LoadingRegion>
    <RowStatsPanel :target="target" @vue:mounted="ready = true" />
    <template #footer>
      <button type="button" class="btn btn-secondary" data-testid="stats-close" @click="$emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>
