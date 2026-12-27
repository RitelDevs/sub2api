<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { TestSmtpRequest } from '@/api/admin/settings'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAppStore, useAuthStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import EmailTemplateEditor from './EmailTemplateEditor.vue'
import type { SettingsForm } from '../settingsForm'

const props = defineProps<{ form: SettingsForm; active: boolean }>()
const form = props.form
const smtpPasswordManuallyEdited = defineModel<boolean>('smtpPasswordManuallyEdited', { required: true })
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const currentOrigin = typeof window !== 'undefined' ? window.location.origin : ''
const fieldLabelScope = useId()
const fieldId = (id: number) => `field-${fieldLabelScope}-${id}`

const smtpFields = [
  { id: 156, key: 'smtp_host', label: 'host', type: 'text' },
  { id: 157, key: 'smtp_port', label: 'port', type: 'number' },
  { id: 158, key: 'smtp_username', label: 'username', type: 'text' },
  { id: 159, key: 'smtp_password', label: 'password', type: 'password' },
] as const
const senderFields = [
  { id: 160, key: 'smtp_from_email', label: 'fromEmail', type: 'email' },
  { id: 161, key: 'smtp_from_name', label: 'fromName', type: 'text' },
] as const
const isSmtp = computed(() => form.email_provider === 'smtp')
const providerFields = computed(() => isSmtp.value ? [...smtpFields, ...senderFields] : senderFields)

const testEmailAddress = ref('')
const testingSmtp = ref(false)
const sendingTestEmail = ref(false)
const sendLabel = computed(() => sendingTestEmail.value
  ? t('admin.settings.testEmail.sending')
  : t('admin.settings.testEmail.sendTestEmail'))

function smtpTestCredentials(): TestSmtpRequest {
  return {
    smtp_host: form.smtp_host,
    smtp_port: form.smtp_port,
    smtp_username: form.smtp_username,
    // 浏览器自动填充的密码不参与测试，留空沿用已保存的密码。
    smtp_password: smtpPasswordManuallyEdited.value ? form.smtp_password : '',
    smtp_use_tls: form.smtp_use_tls,
  }
}

async function testSmtpConnection() {
  testingSmtp.value = true
  try {
    const result = await adminAPI.settings.testSmtpConnection(smtpTestCredentials())
    appStore.showSuccess(result.message || t('admin.settings.smtpConnectionSuccess'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToTestSmtp')))
  } finally {
    testingSmtp.value = false
  }
}

async function sendTestEmail() {
  if (!testEmailAddress.value) {
    appStore.showError(t('admin.settings.testEmail.enterRecipientHint'))
    return
  }
  sendingTestEmail.value = true
  try {
    const result = await adminAPI.settings.sendTestEmail({
      ...smtpTestCredentials(),
      email: testEmailAddress.value,
      email_provider: form.email_provider,
      resend_api_key: form.resend_api_key || undefined,
      smtp_from_email: form.smtp_from_email,
      smtp_from_name: form.smtp_from_name,
    })
    appStore.showSuccess(result.message || t('admin.settings.testEmailSent'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToSendTestEmail')))
  } finally {
    sendingTestEmail.value = false
  }
}

function addQuotaNotifyEmail() {
  const entries = form.account_quota_notify_emails ??= []
  entries.push({ email: '', disabled: false, verified: true })
}

// 普通字段由父页管理草稿，只有邮件模板单独保存。
const templateEditor = ref<InstanceType<typeof EmailTemplateEditor> | null>(null)
const dirty = computed(() => !!templateEditor.value?.dirty)
const busy = computed(() => !!templateEditor.value?.busy)
function discard() {
  templateEditor.value?.discard?.()
}
async function saveTemplate() {
  await templateEditor.value?.saveTemplate()
}

defineExpose({ dirty, busy, discard, save: saveTemplate })
</script>

<template>
    <div v-if="!form.email_verify_enabled" class="open-section" data-settings-start>
      <div class="flex items-start gap-3">
        <Icon name="mail" size="md" class="mt-0.5 shrink-0 text-ink-muted" />
        <div>
          <AppHeading variant="subsection">{{ t('admin.settings.emailTabDisabledTitle') }}</AppHeading>
          <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.emailTabDisabledHint') }}</p>
        </div>
      </div>
    </div>

    <template v-else>
      <div class="open-settings-section">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <AppHeading id="settings-section-smtp" variant="section" as="h2" tabindex="-1">
              {{ t('admin.settings.smtp.title') }}
            </AppHeading>
            <NewFeatureBadge
              :notice-id="NEW_FEATURE_NOTICES.resendEmailProvider"
              :user-id="authStore.user?.id"
              class="mt-2"
            />
            <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.smtp.description') }}</p>
          </div>
          <button
            v-if="isSmtp"
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="testingSmtp"
            @click="testSmtpConnection"
          >
            <LoadingSpinner v-if="testingSmtp" size="sm" />
            {{ testingSmtp ? t('admin.settings.smtp.testing') : t('admin.settings.smtp.testConnection') }}
          </button>
          <button v-else type="button" class="btn btn-secondary btn-sm" :disabled="sendingTestEmail" @click="sendTestEmail">
            {{ sendLabel }}
          </button>
        </div>
        <div class="settings-section-fields space-y-6">
          <div>
            <label :for="`provider-${fieldLabelScope}`" class="input-label">{{ t('admin.settings.smtp.provider') }}</label>
            <select :id="`provider-${fieldLabelScope}`" v-model="form.email_provider" class="input" data-testid="email-provider-select">
              <option value="smtp">SMTP</option>
              <option value="resend">Resend</option>
            </select>
            <p class="input-hint">{{ isSmtp ? t('admin.settings.smtp.smtpHint') : t('admin.settings.smtp.resendHint') }}</p>
          </div>
          <div v-if="form.email_provider === 'resend'">
            <label :for="`resend-${fieldLabelScope}`" class="input-label">{{ t('admin.settings.smtp.resendAPIKey') }}</label>
            <input
              :id="`resend-${fieldLabelScope}`"
              v-model="form.resend_api_key"
              type="password"
              class="input"
              autocomplete="new-password"
              autocapitalize="off"
              spellcheck="false"
              data-testid="resend-api-key"
              :placeholder="form.resend_api_key_configured
                ? t('admin.settings.smtp.resendKeyConfiguredPlaceholder')
                : t('admin.settings.smtp.resendKeyPlaceholder')"
            />
            <p class="input-hint">
              {{ form.resend_api_key_configured ? t('admin.settings.smtp.resendKeyConfiguredHint') : t('admin.settings.smtp.resendKeyHint') }}
            </p>
          </div>
          <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div v-for="field in providerFields" :key="field.key">
              <label :id="fieldId(field.id)" :for="`${fieldId(field.id)}-input`" class="input-label">
                {{ t(`admin.settings.smtp.${field.label}`) }}
              </label>
              <template v-if="field.type === 'password'">
                <input
                  :id="`${fieldId(field.id)}-input`"
                  v-model="form.smtp_password"
                  :aria-labelledby="fieldId(field.id)"
                  type="password"
                  class="input"
                  autocomplete="new-password"
                  autocapitalize="off"
                  spellcheck="false"
                  :placeholder="form.smtp_password_configured
                    ? t('admin.settings.smtp.passwordConfiguredPlaceholder')
                    : t('admin.settings.smtp.passwordPlaceholder')"
                  @keydown="smtpPasswordManuallyEdited = true"
                  @paste="smtpPasswordManuallyEdited = true"
                />
                <p class="input-hint">
                  {{ form.smtp_password_configured ? t('admin.settings.smtp.passwordConfiguredHint') : t('admin.settings.smtp.passwordHint') }}
                </p>
              </template>
              <input
                v-else-if="field.type === 'number'"
                :id="`${fieldId(field.id)}-input`"
                v-model.number="form.smtp_port"
                :aria-labelledby="fieldId(field.id)"
                type="number"
                min="1"
                max="65535"
                class="input"
                :placeholder="t('admin.settings.smtp.portPlaceholder')"
              />
              <input
                v-else
                :id="`${fieldId(field.id)}-input`"
                v-model="form[field.key]"
                :aria-labelledby="fieldId(field.id)"
                :type="field.type"
                class="input"
                :placeholder="t(`admin.settings.smtp.${field.label}Placeholder`)"
              />
            </div>
          </div>
          <div v-if="isSmtp" class="flex items-center justify-between gap-4 pt-4">
            <div>
              <span class="font-medium text-ink">{{ t('admin.settings.smtp.useTls') }}</span>
              <p class="text-sm text-ink-muted">{{ t('admin.settings.smtp.useTlsHint') }}</p>
            </div>
            <Toggle v-model="form.smtp_use_tls" :aria-label="t('admin.settings.smtp.useTls')" />
          </div>
        </div>
      </div>

      <div class="open-settings-section">
        <div>
          <AppHeading id="settings-section-test-email" variant="section" as="h2" tabindex="-1">
            {{ t('admin.settings.testEmail.title') }}
          </AppHeading>
          <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.testEmail.description') }}</p>
        </div>
        <div class="settings-section-fields">
          <div class="flex flex-wrap items-end gap-4">
            <div class="min-w-0 flex-1 basis-48">
              <label :id="fieldId(162)" :for="`${fieldId(162)}-input`" class="input-label">
                {{ t('admin.settings.testEmail.recipientEmail') }}
              </label>
              <input
                :id="`${fieldId(162)}-input`"
                v-model="testEmailAddress"
                :aria-labelledby="fieldId(162)"
                type="email"
                class="input"
                :placeholder="t('admin.settings.testEmail.recipientEmailPlaceholder')"
              />
            </div>
            <button type="button" class="btn btn-secondary" :disabled="sendingTestEmail || !testEmailAddress" @click="sendTestEmail">
              <LoadingSpinner v-if="sendingTestEmail" size="sm" />
              {{ sendLabel }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <div class="open-settings-section">
      <div>
        <AppHeading variant="subsection">{{ t('admin.settings.subscriptionExpiryNotify.title') }}</AppHeading>
        <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.subscriptionExpiryNotify.description') }}</p>
      </div>
      <div class="settings-section-fields flex items-center justify-between gap-4">
        <div>
          <span class="text-sm font-medium text-ink">{{ t('admin.settings.subscriptionExpiryNotify.enabled') }}</span>
          <p class="mt-1 text-xs text-ink-muted">{{ t('admin.settings.subscriptionExpiryNotify.enabledHint') }}</p>
        </div>
        <Toggle v-model="form.subscription_expiry_notify_enabled" :aria-label="t('admin.settings.subscriptionExpiryNotify.enabled')" />
      </div>
    </div>

    <EmailTemplateEditor ref="templateEditor" :active="active" />

    <div class="open-settings-section">
      <div>
        <AppHeading variant="subsection">{{ t('admin.settings.balanceNotify.title') }}</AppHeading>
        <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.balanceNotify.description') }}</p>
      </div>
      <div class="settings-section-fields space-y-4">
        <div class="flex items-center justify-between gap-4">
          <span class="text-sm font-medium text-ink">{{ t('admin.settings.balanceNotify.enabled') }}</span>
          <Toggle v-model="form.balance_low_notify_enabled" :aria-label="t('admin.settings.balanceNotify.enabled')" />
        </div>
        <div v-if="form.balance_low_notify_enabled">
          <label :id="fieldId(163)" :for="`${fieldId(163)}-input`" class="input-label">
            {{ t('admin.settings.balanceNotify.threshold') }}
          </label>
          <div class="relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">$</span>
            <input
              :id="`${fieldId(163)}-input`"
              v-model.number="form.balance_low_notify_threshold"
              :aria-labelledby="fieldId(163)"
              type="number"
              min="0"
              step="0.01"
              class="input pl-7"
            />
          </div>
          <p class="input-hint">{{ t('admin.settings.balanceNotify.thresholdHint') }}</p>
        </div>
        <div>
          <label :id="fieldId(164)" :for="`${fieldId(164)}-input`" class="input-label">
            {{ t('admin.settings.balanceNotify.rechargeUrl') }}
          </label>
          <input
            :id="`${fieldId(164)}-input`"
            v-model="form.balance_low_notify_recharge_url"
            :aria-labelledby="fieldId(164)"
            type="url"
            class="input"
            :placeholder="currentOrigin"
          />
          <p class="input-hint">{{ t('admin.settings.balanceNotify.rechargeUrlHint') }}</p>
        </div>
      </div>
    </div>

    <div class="open-settings-section">
      <div>
        <AppHeading variant="subsection">{{ t('admin.settings.quotaNotify.title') }}</AppHeading>
        <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.quotaNotify.description') }}</p>
      </div>
      <div class="settings-section-fields space-y-4">
        <div class="flex items-center justify-between gap-4">
          <span class="text-sm font-medium text-ink">{{ t('admin.settings.quotaNotify.enabled') }}</span>
          <Toggle v-model="form.account_quota_notify_enabled" :aria-label="t('admin.settings.quotaNotify.enabled')" />
        </div>
        <div v-if="form.account_quota_notify_enabled">
          <span :id="fieldId(165)" class="input-label">{{ t('admin.settings.quotaNotify.emails') }}</span>
          <div class="space-y-2">
            <div v-for="(entry, index) in form.account_quota_notify_emails" :key="index" class="flex items-center gap-2">
              <Toggle
                :aria-labelledby="fieldId(165)"
                :model-value="!entry.disabled"
                @update:model-value="entry.disabled = !$event"
              />
              <input
                v-model="entry.email"
                :aria-labelledby="fieldId(165)"
                type="email"
                class="input min-w-0 flex-1"
                :placeholder="t('admin.settings.quotaNotify.emailPlaceholder')"
              />
              <button
                type="button"
                class="btn btn-secondary px-2"
                :aria-label="t('consoleFields.remove')"
                @click="form.account_quota_notify_emails.splice(index, 1)"
              >
                <Icon name="x" size="xs" class="h-4 w-4" />
              </button>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" @click="addQuotaNotifyEmail">
              + {{ t('admin.settings.quotaNotify.addEmail') }}
            </button>
          </div>
          <p class="input-hint">{{ t('admin.settings.quotaNotify.emailsHint') }}</p>
        </div>
      </div>
    </div>
</template>
