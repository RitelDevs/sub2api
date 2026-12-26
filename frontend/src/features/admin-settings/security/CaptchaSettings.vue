<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { SettingsForm } from '../settingsForm'
import SecurityField from './SecurityField.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import TencentCaptchaFields from './TencentCaptchaFields.vue'

const props = defineProps<{ form: SettingsForm; userId?: number }>()
const form = props.form
const { t } = useI18n()

type Provider = 'turnstile' | 'tencent' | 'aliyun'
// Always read the enabled provider from the form, including after discard or readback.
// Only remember the last choice while the master switch is off.
const previous = ref<Provider>('turnstile')
const provider = computed<Provider | null>(() => {
  if (form.tencent_captcha_enabled) return 'tencent'
  if (form.aliyun_captcha_enabled) return 'aliyun'
  if (form.turnstile_enabled) return 'turnstile'
  return null
})

function selectProvider(value: Provider | null) {
  if (!value && provider.value) previous.value = provider.value
  form.turnstile_enabled = value === 'turnstile'
  form.tencent_captcha_enabled = value === 'tencent'
  form.aliyun_captcha_enabled = value === 'aliyun'
}
</script>

<template>
  <SettingsSection
    anchor="settings-section-captcha"
    :title="t('admin.settings.captcha.title')" :description="t('admin.settings.captcha.description')"
  >
    <SwitchField
      :model-value="provider !== null" data-testid="captcha-enabled-toggle"
      :label="t('admin.settings.captcha.enable')" :hint="t('admin.settings.captcha.enableHint')"
      @update:model-value="selectProvider($event ? previous : null)"
    />
    <template v-if="provider">
      <div>
        <p class="input-label mb-2">{{ t('admin.settings.captcha.provider') }}</p>
        <SegmentedControl
          :label="t('admin.settings.captcha.provider')" test-id-prefix="captcha-provider"
          :model-value="provider" @update:model-value="selectProvider"
          :options="[
            { value: 'turnstile', label: t('admin.settings.captcha.providerTurnstile') },
            { value: 'tencent', label: t('admin.settings.captcha.providerTencent') },
            { value: 'aliyun', label: t('admin.settings.captcha.providerAliyun') },
          ] as const"
        />
      </div>
      <div v-if="provider === 'turnstile'" class="grid gap-4 md:grid-cols-2">
        <SecurityField v-model="form.turnstile_site_key" :field="22" :label="t('admin.settings.turnstile.siteKey')" placeholder="0x4AAAAAAA...">
          <p class="input-hint">
            {{ t('admin.settings.turnstile.siteKeyHint') }}
            <a class="font-medium text-primary-600 hover:underline" href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">
              {{ t('admin.settings.turnstile.cloudflareDashboard') }}
            </a>
          </p>
        </SecurityField>
        <SecurityField
          v-model="form.turnstile_secret_key" :field="23" type="password" placeholder="0x4AAAAAAA..."
          :label="t('admin.settings.turnstile.secretKey')"
          :hint="form.turnstile_secret_key_configured ? t('admin.settings.turnstile.secretKeyConfiguredHint') : t('admin.settings.turnstile.secretKeyHint')"
        />
        <div class="md:col-span-2">
          <div class="flex items-center gap-2">
            <label class="input-label" for="turnstile-login-exempt-threshold">{{ t('admin.settings.turnstile.loginExemptThreshold') }}</label>
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.turnstileLoginRechargeExemption" :user-id="userId" />
          </div>
          <input
            id="turnstile-login-exempt-threshold" v-model.number="form.turnstile_login_exempt_threshold"
            data-testid="turnstile-login-exempt-threshold" type="number" min="0" step="0.01" class="input max-w-52"
            aria-describedby="turnstile-login-exempt-hint"
          />
          <p id="turnstile-login-exempt-hint" class="input-hint">{{ t('admin.settings.turnstile.loginExemptThresholdHint') }}</p>
        </div>
      </div>
      <TencentCaptchaFields v-else-if="provider === 'tencent'" :form="form" />
      <template v-else>
        <div>
          <p class="input-label mb-2">{{ t('admin.settings.aliyunCaptcha.region') }}</p>
          <SegmentedControl
            :label="t('admin.settings.aliyunCaptcha.region')" test-id-prefix="aliyun-captcha-region"
            :model-value="form.aliyun_captcha_region === 'sgp' ? 'sgp' : 'cn'"
            @update:model-value="form.aliyun_captcha_region = $event"
            :options="[
              { value: 'cn', label: t('admin.settings.aliyunCaptcha.regionCn') },
              { value: 'sgp', label: t('admin.settings.aliyunCaptcha.regionSgp') },
            ] as const"
          />
          <p class="input-hint">{{ t('admin.settings.aliyunCaptcha.regionHint') }}</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <SecurityField
            v-model="form.aliyun_captcha_prefix" :field="28" placeholder="14xxxxx"
            :label="t('admin.settings.aliyunCaptcha.prefix')" :hint="t('admin.settings.aliyunCaptcha.prefixHint')"
          />
          <SecurityField
            v-model="form.aliyun_captcha_scene_id" :field="29" placeholder="1cxxxxxx"
            :label="t('admin.settings.aliyunCaptcha.sceneId')" :hint="t('admin.settings.aliyunCaptcha.sceneIdHint')"
          />
          <SecurityField
            v-model="form.aliyun_captcha_access_key_id" :field="30" placeholder="LTAI..."
            :label="t('admin.settings.aliyunCaptcha.accessKeyId')" :hint="t('admin.settings.aliyunCaptcha.accessKeyIdHint')"
          />
          <SecurityField
            v-model="form.aliyun_captcha_access_key_secret" :field="31" type="password" placeholder="••••••••"
            :label="t('admin.settings.aliyunCaptcha.accessKeySecret')"
            :hint="form.aliyun_captcha_access_key_secret_configured
              ? t('admin.settings.aliyunCaptcha.accessKeySecretConfiguredHint') : t('admin.settings.aliyunCaptcha.accessKeySecretHint')"
          />
        </div>
      </template>
    </template>
  </SettingsSection>
</template>
