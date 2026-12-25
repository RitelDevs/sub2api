<template>
  <div class="space-y-4 [overflow-wrap:anywhere]" data-testid="temp-unsched-rules-editor">
    <div class="flex items-center gap-3">
      <div class="min-w-0 flex-1">
        <label :for="id" class="input-label mb-0">{{ t('admin.accounts.tempUnschedulable.title') }}</label>
        <p :id="`${id}-hint`" class="input-hint">{{ t('admin.accounts.tempUnschedulable.hint') }}</p>
      </div>
      <Toggle :id="id" v-model="enabled" :aria-label="t('admin.accounts.tempUnschedulable.title')" :aria-describedby="`${id}-hint`" />
    </div>

    <template v-if="enabled">
      <p class="text-sm text-ink-muted">{{ t('admin.accounts.tempUnschedulable.notice') }}</p>
      <div class="flex flex-wrap gap-2">
        <button v-for="preset in presets" :key="preset.error_code" type="button" class="chip max-w-full whitespace-normal bg-surface-3"
          @click="addRule(preset)">
          <Icon name="plus" size="sm" class="shrink-0" aria-hidden="true" />{{ preset.label }}
        </button>
      </div>

      <div v-for="(rule, index) in rules" :key="ruleKey(rule)" class="min-w-0 space-y-3" role="group"
        :aria-labelledby="`${id}-${index}`" data-testid="temp-unsched-rule">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <span :id="`${id}-${index}`" class="font-semibold">
            {{ t('admin.accounts.tempUnschedulable.ruleIndex', { index: index + 1 }) }}
          </span>
          <div class="flex items-center gap-1">
            <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('consoleFields.moveUp')"
              :disabled="index === 0" @click="moveRule(index, -1)">
              <Icon name="arrowUp" size="sm" aria-hidden="true" />
            </button>
            <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('consoleFields.moveDown')"
              :disabled="index === rules.length - 1" @click="moveRule(index, 1)">
              <Icon name="arrowDown" size="sm" aria-hidden="true" />
            </button>
            <button type="button" class="btn btn-ghost btn-icon text-[var(--ritel-danger)]" :aria-label="t('consoleFields.remove')"
              @click="rules = rules.filter(item => item !== rule)">
              <Icon name="trash" size="sm" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="min-w-0">
            <span class="input-label">{{ t('admin.accounts.tempUnschedulable.errorCode') }}</span>
            <input v-model.number="rule.error_code" type="number" min="100" max="599" class="input"
              :placeholder="t('admin.accounts.tempUnschedulable.errorCodePlaceholder')" />
          </label>
          <label class="min-w-0">
            <span class="input-label">{{ t('admin.accounts.tempUnschedulable.durationMinutes') }}</span>
            <input v-model.number="rule.duration_minutes" type="number" min="1" class="input"
              :placeholder="t('admin.accounts.tempUnschedulable.durationPlaceholder')" />
            <span class="input-hint block">{{ t('admin.accounts.tempUnschedulable.durationHint') }}</span>
          </label>
        </div>

        <div>
          <span class="input-label">{{ t('admin.accounts.tempUnschedulable.scope') }}</span>
          <SegmentedControl v-model="rule.scope" :options="scopeOptions" class="choices" test-id-prefix="temp-unsched-scope"
            :label="t('admin.accounts.tempUnschedulable.scope')" />
          <p class="input-hint">{{ rule.scope === 'model' ? t('admin.accounts.tempUnschedulable.scopeModelDesc') : t('admin.accounts.tempUnschedulable.scopeAccountDesc') }}</p>
          <p v-if="rule.scope === 'model'" class="input-hint">{{ t('admin.accounts.tempUnschedulable.scopeHint') }}</p>
        </div>
        <div>
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <span class="input-label mb-0">{{ t('admin.accounts.tempUnschedulable.streamTiming') }}</span>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.tempUnschedStreamCountWindow" :user-id="userId" />
          </div>
          <SegmentedControl :model-value="displayTiming(rule)" :options="timingOptions" class="choices" test-id-prefix="temp-unsched-stream"
            :label="t('admin.accounts.tempUnschedulable.streamTiming')" @update:model-value="rule.stream_timing = $event"
            @click="confirmImplicitTiming($event, rule)" />
          <p v-if="!rule.stream_timing" class="input-hint">{{ t('admin.accounts.tempUnschedulable.streamTimingHint') }}</p>
          <p v-else class="input-hint">{{ rule.stream_timing === 'after_stream' ? t('admin.accounts.tempUnschedulable.streamTimingAfterDesc') : t('admin.accounts.tempUnschedulable.streamTimingBeforeDesc') }}</p>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="min-w-0">
            <span class="input-label">{{ t('admin.accounts.tempUnschedulable.triggerCount') }}</span>
            <input v-model.number="rule.trigger_count" type="number" min="1" max="1000" class="input" data-testid="temp-unsched-trigger-count"
              :placeholder="t('admin.accounts.tempUnschedulable.triggerCountPlaceholder')" />
            <span class="input-hint block">{{ t('admin.accounts.tempUnschedulable.triggerCountHint') }}</span>
          </label>
          <label class="min-w-0">
            <span class="input-label">{{ t('admin.accounts.tempUnschedulable.triggerWindowMinutes') }}</span>
            <input v-model.number="rule.trigger_window_minutes" type="number" min="1" class="input" data-testid="temp-unsched-trigger-window"
              :placeholder="t('admin.accounts.tempUnschedulable.triggerWindowPlaceholder')" />
            <span class="input-hint block">{{ t('admin.accounts.tempUnschedulable.triggerWindowHint') }}</span>
          </label>
        </div>
        <label class="block">
          <span class="input-label">{{ t('admin.accounts.tempUnschedulable.keywords') }}</span>
          <input v-model="rule.keywords" type="text" class="input" :placeholder="t('admin.accounts.tempUnschedulable.keywordsPlaceholder')" />
          <span class="input-hint block">{{ t('admin.accounts.tempUnschedulable.keywordsHint') }}</span>
        </label>
        <label class="block">
          <span class="input-label">{{ t('admin.accounts.tempUnschedulable.description') }}</span>
          <input v-model="rule.description" type="text" class="input" :placeholder="t('admin.accounts.tempUnschedulable.descriptionPlaceholder')" />
        </label>
      </div>

      <button type="button" class="btn btn-secondary w-full whitespace-normal" @click="addRule()">
        <Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.accounts.tempUnschedulable.addRule') }}
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import { displayTiming, type TempUnschedRuleForm } from './tempUnschedulableRules'

defineProps<{ userId?: number }>()
const enabled = defineModel<boolean>('enabled', { required: true })
const rules = defineModel<TempUnschedRuleForm[]>('rules', { required: true })
const { t } = useI18n()
const id = useId()
const ruleKey = createStableObjectKeyResolver<TempUnschedRuleForm>('temp-unsched-rule')
const scopeOptions = computed(() => [
  { value: 'model', label: t('admin.accounts.tempUnschedulable.scopeModel') },
  { value: 'account', label: t('admin.accounts.tempUnschedulable.scopeAccount') }
] as const)
const timingOptions = computed(() => [
  { value: 'before_stream', label: t('admin.accounts.tempUnschedulable.streamTimingBefore') },
  { value: 'after_stream', label: t('admin.accounts.tempUnschedulable.streamTimingAfter') }
] as const)
const presets = computed(() => [
  {
    error_code: 529, keywords: 'overloaded, too many', duration_minutes: 60,
    label: t('admin.accounts.tempUnschedulable.presets.overloadLabel'),
    description: t('admin.accounts.tempUnschedulable.presets.overloadDesc')
  },
  {
    error_code: 429, keywords: 'rate limit, too many requests', duration_minutes: 10,
    label: t('admin.accounts.tempUnschedulable.presets.rateLimitLabel'),
    description: t('admin.accounts.tempUnschedulable.presets.rateLimitDesc')
  },
  {
    error_code: 503, keywords: 'unavailable, maintenance', duration_minutes: 30,
    label: t('admin.accounts.tempUnschedulable.presets.unavailableLabel'),
    description: t('admin.accounts.tempUnschedulable.presets.unavailableDesc')
  }
])

function addRule(preset?: (typeof presets.value)[number]) {
  rules.value = [...rules.value, {
    error_code: preset?.error_code ?? null,
    keywords: preset?.keywords ?? '',
    duration_minutes: preset?.duration_minutes ?? 30,
    description: preset?.description ?? '',
    scope: 'model',
    stream_timing: preset ? 'after_stream' : 'before_stream',
    trigger_count: 1,
    trigger_window_minutes: 5
  }]
}

function moveRule(index: number, step: -1 | 1) {
  const target = index + step
  const next = [...rules.value]
  if (target < 0 || target >= next.length) return
  next.splice(target, 0, ...next.splice(index, 1))
  rules.value = next
}

// SegmentedControl 只在值变化时发出更新。主动再次点选回显项也算明确选择。
function confirmImplicitTiming(event: MouseEvent, rule: TempUnschedRuleForm) {
  if (!rule.stream_timing && event.target instanceof Element && event.target.closest('[role="radio"]')) {
    rule.stream_timing = displayTiming(rule)
  }
}
</script>

<style scoped>
.choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.choices :deep(button[role='radio']) { min-width: 0; white-space: normal; padding: 8px 10px; }
</style>
