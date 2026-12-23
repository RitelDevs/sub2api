<template>
  <BaseDialog
    :show="controller.visible.value"
    :title="t('stepUp.title')"
    :description="centralAccountEnabled ? t('consoleFields.reauthenticateHint') : t('stepUp.hint')"
    width="narrow"
    :z-index="60"
    :show-close-button="false"
    :close-on-escape="!verifying"
    :close-on-click-outside="!verifying"
    @close="handleCancel"
  >
    <a v-if="centralAccountEnabled" :href="accountReauthenticationURL()" target="_blank" rel="noopener noreferrer" class="btn btn-primary w-full">{{ t('consoleFields.reauthenticate') }}</a>
    <template v-else>
      <OtpCode ref="otp" v-model="code" :label="t('stepUp.hint')" :disabled="verifying" />
      <p v-if="verifying" role="status" class="mt-4 flex items-center gap-2 text-ink-muted"><span class="spinner" aria-hidden="true" />{{ t('common.verifying') }}</p>
    </template>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="verifying" @click="handleCancel">{{ t('common.cancel') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import OtpCode from './OtpCode.vue'
import { useAppStore } from '@/stores'
import { totpAPI } from '@/api'
import type { StepUpController } from '@/composables/useStepUp'
import { accountReauthenticationURL, centralAccountEnabled } from '@/utils/accountConfig'

const props = defineProps<{
  controller: StepUpController
}>()

const { t } = useI18n()
const appStore = useAppStore()
const verifying = ref(false)
const code = ref('')
const otp = ref<InstanceType<typeof OtpCode> | null>(null)

watch(() => props.controller.visible.value, async (open) => {
  if (!open) return
  code.value = ''
  await nextTick()
  otp.value?.reset()
})

// 六位输满即提交。
watch(code, (value) => {
  if (!centralAccountEnabled && value.length === 6 && !verifying.value) void submit(value)
})

async function submit(value: string) {
  verifying.value = true
  try {
    await totpAPI.stepUp(value)
    verifying.value = false
    code.value = ''
    props.controller.onVerified()
  } catch (err: any) {
    verifying.value = false
    appStore.showError(err?.message || t('stepUp.verifyFailed'))
    await nextTick()
    otp.value?.reset()
  }
}

function handleCancel() {
  if (!verifying.value) props.controller.onCancel()
}
</script>
