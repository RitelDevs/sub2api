<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { subsitesAPI, type SubsiteCreatePayload, type SubsiteOpeningConfig, type SubsiteOpeningResult } from '@/api/subsites'
import CaptchaChallenge from '@/components/CaptchaChallenge.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { extractApiErrorCode, extractApiErrorMetadata } from '@/utils/apiError'
import { extractTeamErrorMessage, formatTeamUsd } from '@/utils/teamFormat'
import { validName, validDomain } from '@/components/user/subsite/validation'
import { useAuthStore } from '@/stores'
import OpeningPreview from './OpeningPreview.vue'
import SubsiteLogoField from './SubsiteLogoField.vue'
import { useOpeningCaptcha } from './useOpeningCaptcha'

type DomainMode = SubsiteCreatePayload['domain_mode']
const props = defineProps<{ config: SubsiteOpeningConfig; busy: boolean }>()
const emit = defineEmits<{ opened: [result: SubsiteOpeningResult] }>()
const { t } = useI18n()
const submitting = ref(false)
const error = ref('')
const name = ref('')
const logo = ref('')
const auth = useAuthStore()
const invalidLogo = ref(false)
const domainFailure = ref('')
const declarations = ['declaration1', 'declaration2', 'declaration3']
const accepted = ref<string[]>([])
const suffixes = computed(() => props.config.platform_domain_suffixes ?? [])
const min = computed(() => props.config.platform_prefix_min_length ?? 5)
const mode = ref<DomainMode>(suffixes.value.length ? 'platform' : 'custom')
const prefix = ref('')
const suffix = ref(suffixes.value[0] ?? '')
const customDomain = ref('')
const { captcha, challenge, token, verify, reset } = useOpeningCaptcha()
const domainOptions = computed(() => [
  ...(suffixes.value.length ? [{ value: 'platform' as const, label: t('companySites.opening.domainPlatform') }] : []),
  { value: 'custom' as const, label: t('companySites.opening.domainCustom') },
  { value: 'none' as const, label: t('companySites.opening.domainLater') },
])
watch(suffixes, options => {
  if (!options.includes(suffix.value)) suffix.value = options[0] ?? ''
  if (!options.length && mode.value === 'platform') mode.value = 'custom'
})
watch(() => props.config.opening_fee, () => { accepted.value = [] })

const address = computed(() => {
  if (mode.value === 'platform') return `${prefix.value.trim() || 'my-site'}.${suffix.value}`
  return mode.value === 'custom' ? customDomain.value.trim() : ''
})
watch([mode, prefix, suffix, customDomain], () => { domainFailure.value = '' })
const domainError = computed(() => {
  if (domainFailure.value) return domainFailure.value
  if (mode.value === 'none') return ''
  if (mode.value === 'custom') return validDomain(customDomain.value.trim()) ? '' : t('companySites.opening.invalidDomain')
  const value = prefix.value.trim()
  if (value.length < min.value) return t('companySites.opening.prefixTooShort', { min: min.value })
  if (props.config.platform_reserved_prefixes?.includes(value.toLowerCase())) return t('companySites.opening.prefixReserved')
  if (value.length > 63 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value)) return t('companySites.opening.invalidPrefix')
  return ''
})
const agreed = computed(() => accepted.value.length === declarations.length)
const payload = computed<SubsiteCreatePayload | null>(() => {
  if (!props.config.enabled || !validName(name.value) || invalidLogo.value || domainError.value || !agreed.value) return null
  const data: SubsiteCreatePayload = { site_name: name.value.trim(), domain_mode: mode.value }
  if (logo.value) data.logo_url = logo.value
  if (mode.value === 'platform') {
    if (!suffixes.value.includes(suffix.value)) return null
    data.platform_prefix = prefix.value.trim()
    data.platform_suffix = suffix.value
  } else if (mode.value === 'custom') {
    data.custom_domain = customDomain.value.trim()
  }
  return data
})

let disposed = false
onBeforeUnmount(() => { disposed = true })
defineExpose({ submitting })
async function submit() {
  const data = payload.value
  if (!data || props.busy || submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    const proof = await verify()
    if (disposed) return
    if (!proof) {
      error.value = t('companySites.opening.captchaRequired')
      return
    }
    const result = await subsitesAPI.create({ ...data, ...proof })
    if (!disposed) emit('opened', result)
  } catch (cause) {
    challenge.value?.reportFailure(cause)
    const code = extractApiErrorCode(cause)
    const fields = extractApiErrorMetadata(cause)
    if (code === 'SUBSITE_DOMAIN_TAKEN' || fields?.platform_prefix || fields?.platform_suffix || fields?.custom_domain) {
      domainFailure.value = t('companySites.opening.domainUnavailable')
    } else if (fields?.logo_url) invalidLogo.value = true
    else if (fields?.captcha) error.value = t('companySites.opening.captchaRequired')
    else if (fields?.site_name) error.value = t('companySites.opening.invalidName')
    else if (code === 'SUBSITE_INSUFFICIENT_BALANCE') error.value = t('companySites.opening.insufficient')
    else error.value = extractTeamErrorMessage(cause, t('common.error'))
  } finally {
    reset()
    submitting.value = false
  }
}
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]">
    <OpeningPreview :name="name" :logo="invalidLogo ? '' : logo" :address="address" />
    <form class="card card-body grid min-w-0 gap-5" @submit.prevent="submit">
      <AppHeading as="h2" variant="section">{{ t('companySites.opening.formTitle') }}</AppHeading>
      <fieldset :disabled="busy || submitting" class="grid min-w-0 gap-5">
        <label>
          <span class="input-label">{{ t('companySites.name') }}</span>
          <input id="site-name" v-model="name" class="input" required maxlength="100" :aria-invalid="!validName(name)" />
          <span v-if="!validName(name)" class="input-error-text" aria-live="polite">{{ t('companySites.opening.invalidName') }}</span>
        </label>
        <SubsiteLogoField v-model="logo" v-model:invalid="invalidLogo" :label="t('companySites.opening.logoUpload')" />
        <fieldset class="min-w-0">
          <legend class="input-label">{{ t('companySites.opening.domainMode') }}</legend>
          <SegmentedControl v-model="mode" :options="domainOptions" :label="t('companySites.opening.domainMode')" />
          <template v-if="mode === 'platform'">
            <div class="mt-3 grid gap-3 sm:grid-cols-2">
              <label class="min-w-0">
                <span class="input-label">{{ t('companySites.opening.prefix') }}</span>
                <input v-model="prefix" name="platform_prefix" class="input" required maxlength="63" placeholder="my-site" autocomplete="off" autocapitalize="none" :aria-invalid="!!domainError" aria-describedby="subsite-prefix-hint" />
              </label>
              <label class="min-w-0">
                <span class="input-label">{{ t('companySites.opening.suffix') }}</span>
                <select v-model="suffix" required class="input">
                  <option v-for="option in suffixes" :key="option" :value="option">{{ option }}</option>
                </select>
              </label>
            </div>
            <p id="subsite-prefix-hint" :class="domainError ? 'input-error-text' : 'input-hint'" aria-live="polite">
              {{ domainError || t('companySites.opening.prefixHint', { min }) }}
            </p>
          </template>
          <label v-else-if="mode === 'custom'" class="mt-3 block">
            <span class="sr-only">{{ t('companySites.opening.customDomain') }}</span>
            <input v-model="customDomain" name="custom_domain" :aria-invalid="!!domainError" required class="input" placeholder="ai.example.com" autocomplete="off" autocapitalize="none" />
            <span v-if="domainError" class="input-error-text" aria-live="polite">{{ domainError }}</span>
            <span class="input-hint block">{{ t('companySites.opening.customDomainHint') }}</span>
          </label>
        </fieldset>
        <div class="rounded-3xl bg-surface-2 p-5">
          <template v-if="config.opening_fee > 0">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              {{ t('companySites.opening.feeLabel') }}
              <strong class="ritel-number-display text-2xl">{{ formatTeamUsd(config.opening_fee) }}</strong>
            </div>
            <p class="input-hint">{{ t('companySites.opening.feeHint') }}</p>
            <p v-if="auth.user && auth.user.balance < config.opening_fee" class="input-error-text">{{ t('companySites.opening.insufficient') }}</p>
          </template>
          <p v-else class="font-semibold">{{ t('companySites.opening.feeFree') }}</p>
        </div>
        <fieldset class="min-w-0">
          <legend class="input-label">{{ t('companySites.opening.declarationTitle') }}</legend>
          <div class="choice-list !max-h-none">
            <label v-for="key in declarations" :key="key">
              <input v-model="accepted" type="checkbox" :value="key" />
              <span>{{ t(`companySites.opening.${key}`) }}</span>
            </label>
          </div>
          <p v-if="!agreed" class="input-error-text">{{ t('companySites.opening.agreeRequired') }}</p>
        </fieldset>
      </fieldset>
      <CaptchaChallenge v-if="captcha" ref="challenge" v-bind="captcha" @verify="token = $event" @expire="token = ''" @error="token = ''" />
      <p v-if="captcha?.turnstileEnabled && !token && error !== t('companySites.opening.captchaRequired')" class="input-error-text">{{ t('companySites.opening.captchaRequired') }}</p>
      <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
      <button type="submit" class="btn btn-primary" :disabled="busy || submitting || !payload || (captcha?.turnstileEnabled && !token)">
        {{ t(submitting ? 'common.submitting' : 'companySites.opening.submit') }}
      </button>
    </form>
  </div>
</template>
