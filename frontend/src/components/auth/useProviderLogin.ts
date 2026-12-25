import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildOAuthLoginStartURL, startOAuthLogin, type OAuthLoginStart } from '@/api/auth'
import { useAppStore } from '@/stores'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { useAuthCaptcha } from './useAuthCaptcha'

export function useProviderLogin(captcha: ReturnType<typeof useAuthCaptcha>['captcha']) {
  const { t } = useI18n()
  const app = useAppStore()
  const starting = ref(false)

  async function start(request: OAuthLoginStart) {
    if (starting.value) return
    if (!captcha.actionEnabled) {
      window.location.href = buildOAuthLoginStartURL(request)
      return
    }

    starting.value = true
    try {
      const proof = await captcha.actionProof()
      if (!proof) return
      const result = await startOAuthLogin(request, proof)
      window.location.href = result.authorize_url
    } catch (error) {
      captcha.reportFailure(error)
      app.showError(extractI18nErrorMessage(error, t, 'auth.errors', t('auth.turnstileFailed')))
    } finally {
      captcha.reset()
      starting.value = false
    }
  }

  return { starting, start }
}
