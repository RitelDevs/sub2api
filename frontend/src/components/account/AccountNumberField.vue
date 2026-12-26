<template>
  <div class="min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-x-2">
      <label v-if="bulk" :id="`${id}-label`" class="input-label mb-0 flex w-full items-center justify-between gap-2">
        {{ title }}
        <input v-model="enabled" :id="`${id}-enabled`" type="checkbox" :aria-controls="id" />
      </label>
      <label v-else :for="id" class="input-label">{{ title }}</label>
      <slot name="action" />
    </div>
    <div v-show="!bulk || enabled">
      <input ref="control" :id="id" v-model.number="number" type="number" :min="integer ? 1 : 0"
        :max="cost ? 1000000 : undefined" :step="step" :required="cost" :disabled="disabled || (bulk && !enabled)"
        :placeholder="placeholder" :aria-label="title" :data-testid="bulk ? undefined : testId" class="input" />
      <p v-if="field !== 'concurrency'" class="input-hint">{{ hint || t(`admin.accounts.${field}Hint`) }}</p>
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { loadFactorOrNull } from './accountScheduling'

const keys = {
  concurrency: 'concurrency', loadFactor: 'load-factor', priority: 'priority',
  billingRateMultiplier: 'rate-multiplier', costMultiplier: 'cost-multiplier', groupBillingRateMultiplier: 'group-rate-multiplier'
}
const props = defineProps<{
  field: keyof typeof keys
  disabled?: boolean
  hint?: string
  placeholder?: string
}>()
const value = defineModel<number | null>({ required: true })
const enabled = defineModel<boolean | null>('enabled', { default: null })
const { t } = useI18n()
const uid = useId()
const bulk = computed(() => enabled.value !== null)
const cost = computed(() => props.field === 'costMultiplier')
const integer = computed(() => ['concurrency', 'priority', 'loadFactor'].includes(props.field))
const step = computed(() => integer.value ? 1 : cost.value || (!bulk.value && props.field === 'billingRateMultiplier') ? 0.001 : 0.01)
const title = computed(() => t(`admin.accounts.${props.field}`))
const id = computed(() => bulk.value ? `bulk-edit-${keys[props.field]}` : uid)
const testId = computed(() => props.field === 'priority' ? 'account-form-priority' : `account-${keys[props.field]}`)
const control = ref<HTMLInputElement | null>(null)
const number = computed({
  get: () => value.value,
  set(next: number | null) {
    let normalized = next
    if (props.field === 'concurrency') normalized = Math.max(1, next || 1)
    if (props.field === 'loadFactor') normalized = loadFactorOrNull(next)
    // 归一化后若与原值相同，Vue 不会重新渲染，浏览器仍会用输入的无效数值阻止提交。
    if (control.value && normalized !== next) control.value.value = String(normalized ?? '')
    value.value = normalized
  }
})
</script>
