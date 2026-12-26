<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import { callbackUrl, type CallbackProvider } from './callbackUrl'
import SecurityField from './SecurityField.vue'

const value = defineModel<string>({ required: true })
const props = defineProps<{
  provider: Exclude<CallbackProvider, 'qq'>
  apiBase: string
  field: number
  testId?: string
}>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const suggestion = computed(() => callbackUrl(props.apiBase, props.provider))
const copy = computed(() => {
  const provider = props.provider
  if (provider === 'google' || provider === 'github') {
    return {
      label: t('consoleInline.backendCallbackURL_ea490d'),
      placeholder: `https://your-domain.com/api/v1/auth/oauth/${provider}/callback`,
      action: t('consoleInline.generateAndCopy_bca8e4'),
      success: t('consoleInline.callbackURLSetAndCopied_76fff5'),
    }
  }
  if (provider === 'wechat') {
    return {
      label: t('consoleInline.browserRedirectURL_ba8067'),
      placeholder: t('admin.settings.wechatConnect.redirectUrlPlaceholder'),
      hint: t('consoleInline.usedByPCAppAndOfficialAccount_b3f077'),
      action: t('admin.settings.wechatConnect.generateAndCopy'),
      success: t('admin.settings.wechatConnect.redirectUrlSetAndCopied'),
    }
  }
  return {
    label: t(`admin.settings.${provider}.redirectUrl`),
    placeholder: t(`admin.settings.${provider}.redirectUrlPlaceholder`),
    hint: t(`admin.settings.${provider}.redirectUrlHint`),
    action: t(`admin.settings.${provider}.quickSetCopy`),
    success: t(`admin.settings.${provider}.redirectUrlSetAndCopied`),
  }
})

function setAndCopy() {
  value.value = suggestion.value
  return copyToClipboard(suggestion.value, copy.value.success)
}
</script>

<template>
  <SecurityField
    v-model="value" type="url" :field="field" :label="copy.label" :hint="copy.hint"
    :placeholder="copy.placeholder" :data-testid="testId"
  >
    <div class="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" class="btn btn-secondary btn-sm" @click="setAndCopy">{{ copy.action }}</button>
      <code class="min-w-0 flex-1 basis-48 break-all font-mono text-sm text-ink-muted">{{ suggestion }}</code>
    </div>
  </SecurityField>
</template>
