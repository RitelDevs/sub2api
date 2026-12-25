import { computed, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type CaptchaChallenge from '@/components/CaptchaChallenge.vue'
import type { ActionCaptchaRequestProof, PublicSettings } from '@/types'

/** Password, registration and recovery share the widget. Password login alone
 * may send an empty Turnstile token for the server to decide on exemptions. */
export function useAuthCaptcha() {
  const { t } = useI18n()
  const widget = ref<InstanceType<typeof CaptchaChallenge> | null>(null)
  const error = ref('')
  const token = ref('')
  const randstr = ref('')
  const settings = shallowRef<PublicSettings>()
  const options = computed(() => {
    const s = settings.value
    return {
      turnstileEnabled: s?.turnstile_enabled === true,
      turnstileSiteKey: s?.turnstile_site_key || '',
      tencentEnabled: s?.tencent_captcha_enabled === true,
      tencentAppId: s?.tencent_captcha_app_id || '',
      tencentRegion: s?.tencent_captcha_region || 'cn',
      aliyunEnabled: s?.aliyun_captcha_enabled === true,
      aliyunSceneId: s?.aliyun_captcha_scene_id || '',
      aliyunPrefix: s?.aliyun_captcha_prefix || '',
      aliyunRegion: s?.aliyun_captcha_region || 'cn'
    }
  })
  const actionEnabled = computed(() => {
    const config = options.value
    return Boolean((config.tencentEnabled && config.tencentAppId) ||
      (config.aliyunEnabled && config.aliyunSceneId && config.aliyunPrefix))
  })
  const enabled = computed(() => actionEnabled.value || Boolean(options.value.turnstileEnabled && options.value.turnstileSiteKey))
  const pending = computed(() => options.value.turnstileEnabled && !token.value)

  function configure(value: PublicSettings) {
    settings.value = value
    verified('')
  }

  function verified(value: string, random = '') {
    token.value = value
    randstr.value = random
    error.value = ''
  }

  function clear(message = '') {
    verified('')
    error.value = message
  }

  const events = {
    verify: verified,
    expire: () => clear(t('auth.turnstileExpired')),
    error: () => clear(t('auth.turnstileFailed'))
  }

  function reset() {
    widget.value?.reset()
    clear()
  }

  async function formProof(): Promise<ActionCaptchaRequestProof | null> {
    if (actionEnabled.value) {
      const proof = await widget.value?.verifyAction()
      if (!proof) return null
      verified(proof.token, proof.randstr)
    }
    const config = options.value
    return {
      turnstile_token: config.turnstileEnabled || config.aliyunEnabled ? token.value : undefined,
      tencent_captcha_ticket: config.tencentEnabled ? token.value : undefined,
      tencent_captcha_randstr: config.tencentEnabled ? randstr.value : undefined
    }
  }

  // OAuth and Passkey use only the result of a fresh action challenge.
  async function actionProof(): Promise<ActionCaptchaRequestProof | null> {
    const proof = await widget.value?.verifyAction()
    if (!proof) return null
    return options.value.tencentEnabled
      ? { tencent_captcha_ticket: proof.token, tencent_captcha_randstr: proof.randstr }
      : { turnstile_token: proof.token }
  }

  const captcha = reactive({
    options, events, enabled, actionEnabled, pending, error, configure, reset, formProof, actionProof,
    reportFailure: (error: unknown) => widget.value?.reportFailure(error)
  })
  return { widget, captcha }
}
