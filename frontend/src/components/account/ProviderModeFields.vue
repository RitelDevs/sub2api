<template>
  <div v-if="options.length > 1 || domestic" :data-testid="testId">
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <span class="input-label mb-0">{{ label }}</span>
      <slot name="notice" />
    </div>
    <SegmentedControl v-model="mode" :label="label" :options="options" />
    <p v-if="hint" class="input-hint">{{ hint }}</p>
    <label v-if="platform === 'ollama_cloud' && mode === 'ollama_credits'" class="mt-3 block" :data-testid="editing ? 'edit-ollama-monthly-credit' : undefined">
      <span class="input-label">{{ t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsd') }}</span>
      <input v-model="credit" type="number" min="0" step="any" class="input"
        :placeholder="t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdPlaceholder')"
        :data-testid="editing ? 'edit-ollama-monthly-credit-usd' : 'ollama-monthly-credit-usd'" />
    </label>
    <div v-if="platform === 'ollama_cloud' && mode === 'ollama_credits' && !editing" class="mt-2 flex gap-2">
      <button v-for="value in ['60', '300']" :key="value" class="chip min-h-11" type="button"
        :data-testid="`ollama-credit-preset-${value}`" @click="credit = value">{{ value }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { isCNProviderPlatform, providerAccountModes, providerModeLabel } from './credentialsBuilder'

const props = defineProps<{ platform: string; editing?: boolean }>()
const mode = defineModel<string>({ required: true })
const credit = defineModel<string | number>('credit')
const { t } = useI18n()
const domestic = computed(() => isCNProviderPlatform(props.platform))
const label = computed(() => t(props.platform === 'ollama_cloud'
  ? 'admin.accounts.ollamaCloud.accountMode.title' : 'admin.accounts.cnProviders.accountMode.title'))
const testId = computed(() => {
  if (domestic.value) return 'account-form-mode'
  if (props.platform === 'opencode_go') return undefined
  return props.editing ? 'edit-generic-account-mode' : 'generic-account-mode'
})
const options = computed(() => {
  const modes = props.platform === 'opencode_go' ? ['zen', 'go'] : providerAccountModes(props.platform)
  return modes.map(value => ({ value, label: providerModeLabel(value, t) }))
})
const hint = computed(() => {
  if (domestic.value) return t(`admin.accounts.cnProviders.accountMode.${mode.value}Desc`)
  if (props.platform === 'opencode_go') return t(`admin.accounts.opencodeGo.accountMode.${mode.value}Desc`)
  if (props.platform === 'ollama_cloud') return t(mode.value === 'ollama_credits'
    ? 'admin.accounts.ollamaCloud.accountMode.creditsDesc' : 'admin.accounts.ollamaCloud.accountMode.legacyDesc')
  return ''
})
</script>
