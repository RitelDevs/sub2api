<template>
  <div class="mt-3 space-y-3" :data-testid="prefix + '-modes'">
    <div class="grid gap-3 sm:grid-cols-2">
      <div v-for="choice in choices" :key="choice" class="rounded-[18px] p-3 transition-colors bg-surface-2" :class="enabled && mode === choice ? 'badge-primary' : 'bg-surface-2'">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-medium">{{ t('autoConfig.bps.mode.' + choice) }}</p>
            <p class="mt-1 text-xs leading-5 text-ink-muted">{{ t('autoConfig.bps.mode.' + choice + 'Hint') }}</p>
          </div>
          <Toggle :model-value="enabled && mode === choice" :aria-label="t('autoConfig.bps.mode.' + choice)" :disabled="loading || choice === 'defaults' && !available && !(enabled && mode === choice)" :data-testid="choice === 'initial' ? prefix + '-toggle' : prefix + '-defaults-toggle'" :data-mode="choice" @click="$emit('toggle', choice)" />
        </div>
      </div>
    </div>
    <div class="flex flex-wrap items-start justify-between gap-2 text-xs leading-5">
      <p class="text-ink-muted">{{ t('autoConfig.bps.modeHint') }}</p>
      <a v-if="available" href="/admin/auto-config" target="_blank" rel="noopener noreferrer" class="shrink-0 text-[var(--ritel-primary)] hover:underline">{{ t('autoConfig.bps.manage') }} ↗</a>
    </div>
    <p v-if="loading" role="status" class="text-xs text-ink-muted">{{ t('autoConfig.bps.applying') }}</p>
    <p v-else-if="failed" role="alert" class="text-xs text-[var(--ritel-danger)]">{{ t('autoConfig.bps.loadFailed') }}</p>
    <p v-else-if="applied && enabled" role="status" class="text-xs text-[var(--ritel-primary)]">{{ t('autoConfig.bps.mode.' + mode + 'Applied') }}</p>
    <p v-if="!available" class="text-xs text-ink-muted">{{ t('autoConfig.bps.adminOnly') }}</p>
  </div>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { useI18n } from 'vue-i18n'
import type { ExcelBPSMode } from '@/utils/excelBPSDefaults'
withDefaults(defineProps<{ enabled: boolean; mode: ExcelBPSMode; loading: boolean; failed: boolean; applied: boolean; available?: boolean; prefix?: string }>(), { available: true, prefix: 'excel-bps' })
defineEmits<{ toggle: [mode: ExcelBPSMode] }>()
const { t } = useI18n()
const choices = ['defaults', 'initial'] as const
</script>
