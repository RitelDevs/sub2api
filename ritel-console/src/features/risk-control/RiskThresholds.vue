<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading as="h3" variant="subsection">{{ engineDefaults[engine].label }} · {{ t('admin.riskControl.riskThresholds') }}</AppHeading>
      <button type="button" class="btn btn-secondary" @click="thresholds = { ...defaults }">{{ t('admin.riskControl.riskThresholdReset') }}</button>
    </div>
    <p class="input-hint">{{ t('admin.riskControl.riskThresholdsHint') }}</p>
    <p v-if="engine === 'typesafe'" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('admin.riskControl.typeSafeThresholds') }}</p>
    <div class="grid gap-2 md:grid-cols-2">
      <div v-for="(value, category) in defaults" :key="category" class="space-y-2 rounded-[18px] bg-surface-2 p-3">
        <label class="flex items-center justify-between gap-3">
          <span class="min-w-0 text-sm [overflow-wrap:anywhere]">
            {{ category }} <span class="sr-only">{{ t('admin.riskControl.riskThresholdPercent') }}</span>
            <span class="block text-ink-muted">{{ t('admin.riskControl.riskThresholdDefault', { value: `${value.toFixed(1)}%` }) }}</span>
          </span>
          <span class="flex shrink-0 items-center gap-2">
            <input v-model.number="thresholds[category]" :data-test="`risk-threshold-${category}`" type="number" min="0" max="100"
              step="0.1" class="input w-24 font-mono" :disabled="settings[category]?.enabled === false" />%
          </span>
        </label>
        <template v-if="settings[category]">
          <label class="flex items-center gap-2 text-sm">
            <input v-model="settings[category].enabled" type="checkbox" :data-test="`risk-enabled-${category}`"
              :aria-label="`${category} ${t('admin.riskControl.categoryEnabled')}`" />
            {{ t('admin.riskControl.categoryEnabled') }}
          </label>
          <p class="text-sm text-[var(--ritel-orange-deep)]">{{ t(`admin.riskControl.categoryDescriptions.${category}`) }}</p>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import type { ModerationCategorySettings, ModerationEngine } from '@/api/admin/riskControl'
import { moderationThresholdDefaults } from '@/utils/contentModerationCategories'
import { engineDefaults } from './riskControlRules'

const props = defineProps<{ engine: ModerationEngine }>()
const thresholds = defineModel<Record<string, number>>('thresholds', { required: true })
const settings = defineModel<ModerationCategorySettings>('settings', { required: true })
const defaults = computed(() => moderationThresholdDefaults(props.engine))
const { t } = useI18n()
</script>
