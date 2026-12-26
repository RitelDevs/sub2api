<script setup lang="ts">
import { computed, onScopeDispose, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sendNotifyEmailCode, verifyNotifyEmail } from '@/api/user'
import AuthField from '@/components/auth/AuthField.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import { useProfileEmailCode } from './useProfileEmailCode'

const props = defineProps<{ email: string; saved?: boolean }>()
const emit = defineEmits<{ verified: [email: string]; discard: [] }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const id = useId()
const code = ref('')
const open = ref(false)
const verifying = ref(false)
const { sending, countdown, request, reset } = useProfileEmailCode(() => props.email, sendNotifyEmailCode)
const busy = computed(() => sending.value || verifying.value)
let revision = 0
watch([() => props.email, () => auth.user?.id], () => {
  revision++
  reset()
  open.value = false
  verifying.value = false
  code.value = ''
}, { flush: 'sync' })
onScopeDispose(() => { revision++ })

async function send() {
  if (busy.value) return
  const current = revision
  const reopening = countdown.value > 0
  if (!await request() || current !== revision) return
  if (!reopening) code.value = ''
  open.value = true
}

async function verify() {
  if (!auth.user?.id || busy.value || !open.value || code.value.length !== 6) return
  const current = revision
  const email = props.email
  verifying.value = true
  try {
    await verifyNotifyEmail(email, code.value)
    if (current !== revision) return
    code.value = ''
    open.value = false
    reset()
    app.showSuccess(t('common.saved'))
    emit('verified', email)
  } catch (error) {
    if (current === revision) app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (current === revision) verifying.value = false
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-end gap-2" role="group" :aria-label="email">
    <button v-if="!open" type="button" class="btn btn-secondary" :disabled="busy" @click="send">
      {{ sending ? t('auth.sendingCode') : saved ? t('profile.totp.verify') : t('auth.sendCode') }}
    </button>
    <template v-else>
      <AuthField :id="id" v-model.trim="code" class="min-w-0 flex-1" inputmode="numeric" maxlength="6" autocomplete="one-time-code"
        :label="t('auth.verificationCode')" :disabled="busy" @keyup.enter.prevent="verify" />
      <button type="button" class="btn btn-tonal" :disabled="busy || code.length !== 6" @click="verify">{{ t('profile.totp.verify') }}</button>
      <button type="button" class="btn btn-secondary tabular-nums" :disabled="busy || countdown > 0" @click="send">
        {{ countdown > 0 ? `${countdown}s` : t('auth.resendCode') }}
      </button>
      <button v-if="saved" type="button" class="btn btn-ghost" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</button>
    </template>
    <button v-if="!saved" type="button" class="btn btn-danger" :disabled="verifying" @click="emit('discard')">{{ t('common.remove') }}</button>
  </div>
</template>
