<template>
  <BaseDialog
    :show="true"
    :title="t('auth.totpTitle')"
    :description="userEmailMasked ? `${t('auth.totpHint')} · ${userEmailMasked}` : t('auth.totpHint')"
    width="narrow"
    :show-close-button="false"
    :close-on-escape="!verifying"
    @close="handleCancel"
  >
    <OtpCode ref="otp" v-model="code" :label="t('auth.totpHint')" :disabled="verifying" />
    <p v-if="verifying" role="status" class="mt-4 flex items-center gap-2 text-ink-muted"><span class="spinner" aria-hidden="true" />{{ t('common.verifying') }}</p>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="verifying" @click="handleCancel">{{ t('common.cancel') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import OtpCode from './OtpCode.vue'
import { useAppStore } from '@/stores'

defineProps<{
  tempToken: string
  userEmailMasked?: string
}>()
const emit = defineEmits<{
  verify: [code: string]
  cancel: []
}>()

const { t } = useI18n()
const appStore = useAppStore()
const verifying = ref(false)
const code = ref('')
const otp = ref<InstanceType<typeof OtpCode> | null>(null)

// 六位输满即提交。
watch(code, (value) => {
  if (value.length === 6 && !verifying.value) emit('verify', value)
})

defineExpose({
  setVerifying: (value: boolean) => { verifying.value = value },
  setError: (message: string) => {
    if (message) appStore.showError(message)
    otp.value?.reset()
  }
})

function handleCancel() {
  if (!verifying.value) emit('cancel')
}

onMounted(() => otp.value?.focus())
</script>
