<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { WeChatConnectMode } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import CallbackField from './CallbackField.vue'
import SecurityField from './SecurityField.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { syncWeChatConnectMode } from './wechatConnect'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const modes = [
  {
    key: 'open', field: 43, label: 'consoleInline.pCApp_9e22d1',
    hint: 'consoleInline.desktopBrowsersSignInThroughWeChatOpen_1f4fe6',
    appId: 'consoleInline.pCAppID_364b63', secret: 'consoleInline.pCAppSecret_5a7f0b',
    appIdPlaceholder: 'consoleInline.weChatOpenPlatformPCAppID_f9817d',
    secretPlaceholder: 'consoleInline.weChatOpenPlatformPCAppSecret_001e29',
  },
  {
    key: 'mp', field: 45, label: 'consoleInline.officialAccount_0e2ef7',
    hint: 'consoleInline.onlyAvailableInsideTheWeChatBrowserIt_f7b561',
    appId: 'consoleInline.officialAccountAppID_ded9b5', secret: 'consoleInline.officialAccountAppSecret_8b5fbc',
  },
  {
    key: 'mobile', field: 47, label: 'consoleInline.mobileApp_5eb88a',
    hint: 'consoleInline.nativeMobileClientsStartAuthorizationThroughThe_dee3e4',
    appId: 'consoleInline.mobileAppID_36857d', secret: 'consoleInline.mobileAppSecret_823fa8',
  },
] as const

function setMode(mode: WeChatConnectMode, enabled: boolean) {
  form[`wechat_connect_${mode}_enabled`] = enabled
  Object.assign(form, syncWeChatConnectMode(form, enabled ? mode : undefined))
}
</script>

<template>
  <SettingsSection
    anchor="settings-section-wechat-connect"
    :title="t('admin.settings.wechatConnect.title')" :description="t('admin.settings.wechatConnect.description')"
  >
    <SwitchField
      v-model="form.wechat_connect_enabled" data-testid="wechat-connect-enabled"
      :label="t('admin.settings.wechatConnect.enabledLabel')" :hint="t('admin.settings.wechatConnect.enabledHint')"
    />
    <template v-if="form.wechat_connect_enabled">
      <div v-for="mode in modes" :key="mode.key">
        <SwitchField
          :model-value="form[`wechat_connect_${mode.key}_enabled`]" :data-testid="`wechat-connect-${mode.key}-enabled`"
          heading :label="t(mode.label)" :hint="t(mode.hint)" @update:model-value="setMode(mode.key, $event)"
        />
        <div v-if="form[`wechat_connect_${mode.key}_enabled`]" class="mt-4 grid gap-4 md:grid-cols-2">
          <SecurityField
            v-model="form[`wechat_connect_${mode.key}_app_id`]" :data-testid="`wechat-connect-${mode.key}-app-id`"
            :field="mode.field" :label="t(mode.appId)" :placeholder="t(mode.key === 'open' ? mode.appIdPlaceholder : mode.appId)"
          />
          <SecurityField
            v-model="form[`wechat_connect_${mode.key}_app_secret`]" :data-testid="`wechat-connect-${mode.key}-app-secret`"
            :field="mode.field + 1" :label="t(mode.secret)" type="password"
            :placeholder="form[`wechat_connect_${mode.key}_app_secret_configured`]
              ? t('consoleInline.secretConfiguredLeaveEmptyToKeepThe_603947') : t(mode.key === 'open' ? mode.secretPlaceholder : mode.secret)"
          />
        </div>
      </div>
      <p
        v-if="form.wechat_connect_open_enabled && (form.wechat_connect_mp_enabled || form.wechat_connect_mobile_enabled)"
        class="rounded-2xl bg-surface-2 p-4 text-sm text-ink-muted"
      >{{ t('consoleInline.whenPCAppIsEnabledTogetherWith_3e7200') }}</p>
      <CallbackField
        v-model="form.wechat_connect_redirect_url" :field="49" test-id="wechat-connect-redirect-url"
        provider="wechat" :api-base="form.api_base_url"
      />
      <SecurityField
        v-model="form.wechat_connect_frontend_redirect_url" :field="50" data-testid="wechat-connect-frontend-redirect-url"
        :label="t('admin.settings.wechatConnect.frontendRedirectUrlLabel')"
        :placeholder="t('admin.settings.wechatConnect.frontendRedirectUrlPlaceholder')"
        :hint="t('admin.settings.wechatConnect.frontendRedirectUrlHint')"
      />
    </template>
  </SettingsSection>
</template>
