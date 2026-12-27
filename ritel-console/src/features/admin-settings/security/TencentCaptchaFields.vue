<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import type { SettingsForm } from '../settingsForm'
import SecurityField from './SecurityField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const international = computed(() => form.tencent_captcha_region === 'intl')
const links = [
  {
    label: 'openCaptchaConsole',
    cn: 'https://console.cloud.tencent.com/captcha',
    intl: 'https://console.tencentcloud.com/captcha/graphical',
  },
  {
    label: 'createCloudKeys',
    cn: 'https://console.cloud.tencent.com/cam/capi',
    intl: 'https://console.tencentcloud.com/cam/capi',
  },
  {
    label: 'openWebDocs',
    cn: 'https://cloud.tencent.com/document/product/1110/36841',
    intl: 'https://www.tencentcloud.com/document/product/1159/49680',
  },
]

function credentialHint(configured: boolean) {
  return configured ? t('admin.settings.tencentCaptcha.configured') : t('admin.settings.tencentCaptcha.required')
}
</script>

<template>
  <div>
    <p class="input-label mb-2">{{ t('admin.settings.tencentCaptcha.region') }}</p>
    <SegmentedControl
      :label="t('admin.settings.tencentCaptcha.region')" test-id-prefix="tencent-captcha-region"
      :model-value="international ? 'intl' : 'cn'" @update:model-value="form.tencent_captcha_region = $event"
      :options="[
        { value: 'cn', label: t('admin.settings.tencentCaptcha.regionCn') },
        { value: 'intl', label: t('admin.settings.tencentCaptcha.regionIntl') },
      ] as const"
    />
    <p class="input-hint">{{ t('admin.settings.tencentCaptcha.regionHint') }}</p>
  </div>
  <div>
    <AppHeading variant="subsection" as="h3">{{ t('admin.settings.tencentCaptcha.appCredentialsTitle') }}</AppHeading>
    <p class="input-hint">{{ t('admin.settings.tencentCaptcha.appCredentialsHint') }}</p>
    <div class="mt-4 grid gap-4 md:grid-cols-2">
      <SecurityField
        v-model="form.tencent_captcha_app_id" :field="24" :label="t('admin.settings.tencentCaptcha.appId')"
        inputmode="numeric" placeholder="123456789"
      />
      <SecurityField
        v-model="form.tencent_captcha_app_secret_key" :field="25" type="password" :label="t('admin.settings.tencentCaptcha.appSecretKey')"
        :placeholder="t('admin.settings.tencentCaptcha.keepExisting')" :hint="credentialHint(form.tencent_captcha_app_secret_key_configured)"
      />
    </div>
  </div>
  <div>
    <AppHeading variant="subsection" as="h3">{{ t('admin.settings.tencentCaptcha.cloudCredentialsTitle') }}</AppHeading>
    <p class="input-hint">{{ t('admin.settings.tencentCaptcha.cloudCredentialsHint') }}</p>
    <div class="mt-4 grid gap-4 md:grid-cols-2">
      <SecurityField
        v-model="form.tencent_captcha_cloud_secret_id" :field="26" type="password" :label="t('admin.settings.tencentCaptcha.cloudSecretId')"
        :placeholder="t('admin.settings.tencentCaptcha.keepExisting')" :hint="credentialHint(form.tencent_captcha_cloud_secret_id_configured)"
      />
      <SecurityField
        v-model="form.tencent_captcha_cloud_secret_key" :field="27" type="password" :label="t('admin.settings.tencentCaptcha.cloudSecretKey')"
        :placeholder="t('admin.settings.tencentCaptcha.keepExisting')" :hint="credentialHint(form.tencent_captcha_cloud_secret_key_configured)"
      />
    </div>
    <p class="mt-4 text-sm text-ink-muted">{{ t('admin.settings.tencentCaptcha.camPermissionHint') }}</p>
    <p class="input-hint">{{ t('admin.settings.tencentCaptcha.aidEncryptedHint') }}</p>
  </div>
  <div class="flex flex-wrap gap-2">
    <a
      v-for="link in links" :key="link.label" :href="international ? link.intl : link.cn"
      target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm"
    >{{ t(`admin.settings.tencentCaptcha.${link.label}`) }}</a>
  </div>
</template>
