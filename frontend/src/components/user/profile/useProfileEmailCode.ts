import { computed, effectScope, onScopeDispose, ref, shallowRef, type EffectScope, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { retryEmailCodeAfter, useEmailCodeCooldown } from '@/composables/useEmailCodeCooldown'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

// Each notification row owns its cooldown. The editable binding form can change recipients.
export function useProfileEmailCode(
  address: () => string,
  sendCode: (email: string) => Promise<{ countdown?: number }>
) {
  const { t } = useI18n()
  const app = useAppStore()
  const sending = ref(false)
  const cooldown = shallowRef<{ scope: EffectScope; recipient: string; seconds: Ref<number> }>()
  const countdown = computed(() => {
    const active = cooldown.value
    return active?.recipient === address().trim().toLowerCase() ? active.seconds.value : 0
  })
  let revision = 0

  function reset() {
    revision++
    sending.value = false
    cooldown.value?.scope.stop()
    cooldown.value = undefined
  }
  onScopeDispose(reset)

  // Verification can finish before the row is removed. Stop its timer immediately.
  function startCooldown(email: string, duration = 60) {
    cooldown.value?.scope.stop()
    const scope = effectScope(true)
    const { seconds, start } = scope.run(useEmailCodeCooldown)!
    start(duration)
    cooldown.value = { scope, recipient: email.toLowerCase(), seconds }
  }

  // A throttled request can still have a usable code in the recipient's inbox.
  async function request() {
    const email = address().trim()
    if (!email || sending.value) return false
    if (countdown.value > 0) return true
    const current = ++revision
    sending.value = true
    try {
      const result = await sendCode(email)
      if (current !== revision) return false
      startCooldown(email, result?.countdown)
      app.showSuccess(t('profile.authBindings.codeSentTo', { email }))
      return true
    } catch (error) {
      if (current !== revision) return false
      const remaining = retryEmailCodeAfter(error)
      if (remaining) startCooldown(email, remaining)
      app.showError(extractApiErrorMessage(error, t('auth.sendCodeFailed')))
      return remaining > 0
    } finally {
      if (current === revision) sending.value = false
    }
  }
  return { sending, countdown, request, reset }
}
