import { computed, ref, watch } from 'vue'
import type CaptchaChallenge from '@/components/CaptchaChallenge.vue'
import type { SubsiteCreatePayload } from '@/api/subsites'
import { useAppStore } from '@/stores'

type Proof = Pick<SubsiteCreatePayload, 'turnstile_token' | 'tencent_ticket' | 'tencent_randstr'>

export function useOpeningCaptcha() {
  const app = useAppStore()
  const challenge = ref<InstanceType<typeof CaptchaChallenge> | null>(null)
  const token = ref('')
  const captcha = computed(() => {
    const settings = app.cachedPublicSettings
    if (!settings) return null
    const turnstileEnabled = Boolean(settings.turnstile_enabled && settings.turnstile_site_key)
    const tencentEnabled = Boolean(settings.tencent_captcha_enabled && settings.tencent_captcha_app_id)
    const aliyunEnabled = Boolean(settings.aliyun_captcha_enabled && settings.aliyun_captcha_scene_id && settings.aliyun_captcha_prefix)
    if (!turnstileEnabled && !tencentEnabled && !aliyunEnabled) return null
    return {
      turnstileEnabled, turnstileSiteKey: settings.turnstile_site_key ?? '',
      tencentEnabled, tencentAppId: settings.tencent_captcha_app_id ?? '', tencentRegion: settings.tencent_captcha_region ?? 'cn',
      aliyunEnabled, aliyunSceneId: settings.aliyun_captcha_scene_id ?? '',
      aliyunPrefix: settings.aliyun_captcha_prefix ?? '', aliyunRegion: settings.aliyun_captcha_region ?? 'cn',
    }
  })
  watch(captcha, () => { token.value = '' })

  async function verify(): Promise<Proof | null> {
    const config = captcha.value
    if (!config) return {}
    if (config.turnstileEnabled) return token.value ? { turnstile_token: token.value } : null
    const proof = await challenge.value?.verifyAction()
    if (!proof?.token || config !== captcha.value) return null
    return config.tencentEnabled
      ? { tencent_ticket: proof.token, tencent_randstr: proof.randstr }
      : { turnstile_token: proof.token }
  }

  function reset() {
    token.value = ''
    challenge.value?.reset()
  }

  return { captcha, challenge, token, verify, reset }
}
