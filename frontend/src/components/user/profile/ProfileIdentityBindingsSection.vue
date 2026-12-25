<template>
  <div>
    <AppHeading variant="section" class="mb-4">{{ t('profile.authBindings.title') }}</AppHeading>
    <div class="segmented">
      <div v-for="item in providerItems" :key="item.provider">
        <div class="segmented-row">
          <span class="provider-mark"><Icon v-if="item.provider === 'email'" name="mail" size="md" aria-hidden="true" /><ProviderMark v-else :id="item.provider" :name="item.label" /></span>
          <span class="min-w-0 flex-1">
            <strong class="block [overflow-wrap:anywhere]">{{ item.label }}</strong>
            <span v-for="line in bindingLines(item.provider, item.details)" :key="line" class="block text-sm text-ink-muted [overflow-wrap:anywhere]">{{ line }}</span>
          </span>
          <span :data-testid="`profile-binding-${item.provider}-status`" :class="item.canBind || item.canUnbind || (item.provider === 'email' && item.bound) ? 'sr-only' : ['badge', item.bound ? 'badge-success' : 'badge-gray']">{{ item.bound ? t('profile.authBindings.status.bound') : t('profile.authBindings.status.notBound') }}</span>
          <button v-if="item.provider === 'email' && compact" data-testid="profile-binding-email-toggle" type="button" class="btn btn-secondary btn-sm" :aria-expanded="showEmailForm" @click="toggleEmailForm">
            {{ showEmailForm ? t('profile.authBindings.hideEmailFormAction') : t('profile.authBindings.manageEmailAction') }}
          </button>
          <button v-if="item.canBind" :data-testid="`profile-binding-${item.provider}-action`" type="button" class="btn btn-tonal btn-sm" :aria-label="`${t('profile.authBindings.bindAction', { providerName: item.label })} ${item.label}`" @click="startBinding(item.provider)">
            {{ t('profile.authBindings.bindAction', { providerName: item.label }) }}
          </button>
          <button v-if="item.canUnbind" :data-testid="`profile-binding-${item.provider}-unbind`" type="button" class="btn btn-ghost btn-sm" :disabled="unbindingProvider === item.provider" @click="handleUnbindForItem(item.provider, item.label)">
            {{ unbindingProvider === item.provider ? t('common.loading') : t('profile.authBindings.unbindAction') }}
          </button>
        </div>
        <div v-if="item.provider === 'email' && showEmailForm" data-testid="profile-binding-email-form" class="email-form">
          <div class="grid gap-2 sm:flex sm:items-end">
            <AuthField id="profile-binding-email" v-model.trim="emailBindingForm.email" class="min-w-0 flex-1" data-testid="profile-binding-email-input" type="email" autocomplete="email" :label="t('profile.authBindings.emailPlaceholder')" :disabled="isSendingEmailCode || isBindingEmail" @input="isEmailBindingFormDirty = true" />
            <button data-testid="profile-binding-email-send-code" type="button" class="btn btn-secondary"
              :disabled="isSendingEmailCode || isBindingEmail || bindingCountdown > 0" @click="sendEmailCode">
              {{ isSendingEmailCode ? t('common.loading') : bindingCountdown > 0 ? `${bindingCountdown}s` : t('profile.authBindings.sendCodeAction') }}
            </button>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <AuthField id="profile-binding-code" v-model.trim="emailBindingForm.verifyCode" data-testid="profile-binding-email-code-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" :label="t('profile.authBindings.codePlaceholder')" :disabled="isBindingEmail" @input="isEmailBindingFormDirty = true" @keyup.enter="bindEmail" />
            <AuthField id="profile-binding-password" v-model="emailBindingForm.password" data-testid="profile-binding-email-password-input" type="password" :autocomplete="emailBound ? 'current-password' : 'new-password'" :label="emailPasswordLabel" :disabled="isBindingEmail" @input="isEmailBindingFormDirty = true" @keyup.enter="bindEmail" />
          </div>
          <button data-testid="profile-binding-email-submit" type="button" class="btn btn-primary justify-self-start" :disabled="isBindingEmail" @click="bindEmail">{{ isBindingEmail ? t('common.loading') : emailSubmitActionLabel }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useProfileEmailCode } from './useProfileEmailCode'
import AuthField from '@/components/auth/AuthField.vue'
import ProviderMark from '@/components/auth/ProviderMark.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  hasExplicitWeChatOAuthCapabilities,
  resolveWeChatOAuthStartStrict,
  type WeChatOAuthPublicSettings,
} from '@/api/auth'
import {
  bindEmailIdentity,
  sendEmailBindingCode,
  startOAuthBinding,
  unbindAuthIdentity,
} from '@/api/user'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore, useAuthStore } from '@/stores'
import type { User, UserAuthBindingStatus, UserAuthProvider } from '@/types'

type BindableProvider = Exclude<UserAuthProvider, 'email'>

const props = withDefaults(
  defineProps<{
    user: User | null
    linuxdoEnabled?: boolean
    dingtalkEnabled?: boolean
    oidcEnabled?: boolean
    oidcProviderName?: string
    wechatEnabled?: boolean
    wechatOpenEnabled?: boolean
    wechatMpEnabled?: boolean
    compact?: boolean
  }>(),
  {
    linuxdoEnabled: false,
    dingtalkEnabled: false,
    oidcEnabled: false,
    oidcProviderName: 'OIDC',
    wechatEnabled: false,
    wechatOpenEnabled: undefined,
    wechatMpEnabled: undefined,
    compact: false,
  }
)

const { t } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()

const localUser = ref<User | null>(null)
const isBindingEmail = ref(false)
const isEmailBindingFormDirty = ref(false)
const isEmailFormExpanded = ref(!props.compact)
const unbindingProvider = ref<BindableProvider | null>(null)
const emailBindingForm = reactive({
  email: '',
  verifyCode: '',
  password: '',
})

const {
  sending: isSendingEmailCode, countdown: bindingCountdown, request: requestEmailCode, reset: resetEmailCode
} = useProfileEmailCode(() => emailBindingForm.email, sendEmailBindingCode)

function resetEmailBindingForm(user: User | null): void {
  emailBindingForm.email =
    typeof user?.email === 'string' && !user.email.endsWith('.invalid') ? user.email : ''
  emailBindingForm.verifyCode = ''
  emailBindingForm.password = ''
  isEmailBindingFormDirty.value = false
}

watch(
  () => props.user,
  (user, previousUser) => {
    localUser.value = null
    if (user?.id !== previousUser?.id) resetEmailCode()
    // Profile polling must not overwrite an in-progress email verification flow.
    if (user?.id !== previousUser?.id || !isEmailBindingFormDirty.value) {
      resetEmailBindingForm(user)
    }
  },
  { immediate: true }
)

watch(
  () => props.compact,
  (value) => {
    if (!value) {
      isEmailFormExpanded.value = true
    }
  },
  { immediate: true }
)

const currentUser = computed(() => localUser.value ?? props.user)
const compact = computed(() => props.compact)
const emailBound = computed(() => getBindingStatus('email'))
const showEmailForm = computed(() => !compact.value || isEmailFormExpanded.value)
const emailPasswordLabel = computed(() =>
  emailBound.value
    ? t('profile.authBindings.replaceEmailPasswordPlaceholder')
    : t('profile.authBindings.passwordPlaceholder')
)
const emailSubmitActionLabel = computed(() =>
  emailBound.value
    ? t('profile.authBindings.confirmEmailReplaceAction')
    : t('profile.authBindings.confirmEmailBindAction')
)
const legacyBindingNoteKeys: Record<string, string> = {
  'Primary account email is managed from the profile form.': 'profile.authBindings.notes.emailManagedFromProfile',
  'You can unbind this sign-in method.': 'profile.authBindings.notes.canUnbind',
  'Bind another sign-in method before unbinding.': 'profile.authBindings.notes.bindAnotherBeforeUnbind',
}
/** 这两条只是在复述旁边的按钮。 */
const redundantNoteKeys = new Set(['profile.authBindings.notes.emailManagedFromProfile', 'profile.authBindings.notes.canUnbind'])

function resolveLegacyCompatibleWeChatSettings(
  settings: WeChatOAuthPublicSettings | null | undefined
): (WeChatOAuthPublicSettings & {
  wechat_oauth_open_enabled: boolean
  wechat_oauth_mp_enabled: boolean
}) | null {
  if (!settings) {
    return null
  }

  if (hasExplicitWeChatOAuthCapabilities(settings)) {
    return settings
  }

  if (typeof settings.wechat_oauth_enabled !== 'boolean') {
    return null
  }

  return {
    ...settings,
    wechat_oauth_open_enabled: settings.wechat_oauth_enabled,
    wechat_oauth_mp_enabled: settings.wechat_oauth_enabled,
  }
}

const wechatOAuthSettings = computed<WeChatOAuthPublicSettings | null>(() => {
  const cachedSettings = resolveLegacyCompatibleWeChatSettings(appStore.cachedPublicSettings)
  if (cachedSettings) {
    return cachedSettings
  }

  return resolveLegacyCompatibleWeChatSettings({
    wechat_oauth_enabled: props.wechatEnabled,
    wechat_oauth_open_enabled: props.wechatOpenEnabled,
    wechat_oauth_mp_enabled: props.wechatMpEnabled,
  })
})

const resolvedWeChatBinding = computed(() => resolveWeChatOAuthStartStrict(wechatOAuthSettings.value))

function normalizeBindingStatus(binding: boolean | UserAuthBindingStatus | undefined): boolean | null {
  if (typeof binding === 'boolean') {
    return binding
  }
  if (!binding) {
    return null
  }
  if (typeof binding.bound === 'boolean') {
    return binding.bound
  }
  return Boolean(binding.provider_subject || binding.issuer || binding.provider_key)
}

function getBindingStatus(provider: UserAuthProvider): boolean {
  return getBindingStatusForUser(currentUser.value, provider)
}

function getBindingStatusForUser(user: User | null | undefined, provider: UserAuthProvider): boolean {
  if (provider === 'email') {
    if (typeof user?.email_bound === 'boolean') {
      return user.email_bound
    }
    const nested = user?.auth_bindings?.email ?? user?.identity_bindings?.email
    const normalized = normalizeBindingStatus(nested)
    return normalized ?? false
  }

  const directFlag = user?.[`${provider}_bound` as keyof User]
  if (typeof directFlag === 'boolean') {
    return directFlag
  }

  const nested = user?.auth_bindings?.[provider] ?? user?.identity_bindings?.[provider]
  const normalized = normalizeBindingStatus(nested)
  return normalized ?? false
}

function getBindingDetails(provider: UserAuthProvider): UserAuthBindingStatus | null {
  const binding = currentUser.value?.auth_bindings?.[provider] ?? currentUser.value?.identity_bindings?.[provider]
  if (!binding || typeof binding === 'boolean') {
    return null
  }
  return binding
}

function getDisplayableEmail(user: User | null | undefined): string {
  const email = user?.email?.trim() || ''
  if (!email) {
    return ''
  }
  if (email.endsWith('.invalid') && !getBindingStatusForUser(user, 'email')) {
    return ''
  }
  return email
}

function isProviderEnabledForBinding(provider: BindableProvider): boolean {
  if (provider === 'linuxdo') {
    return props.linuxdoEnabled
  }
  if (provider === 'dingtalk') {
    return props.dingtalkEnabled
  }
  if (provider === 'qq') {
    return appStore.cachedPublicSettings?.qq_oauth_enabled ?? false
  }
  if (provider === 'oidc') {
    return props.oidcEnabled
  }
  return resolvedWeChatBinding.value.mode !== null
}

const providerItems = computed(() => [
  {
    provider: 'email' as const,
    label: t('profile.authBindings.providers.email'),
    bound: getBindingStatus('email'),
    canBind: false,
    canUnbind: false,
    details: getBindingDetails('email'),
  },
  {
    provider: 'linuxdo' as const,
    label: t('profile.authBindings.providers.linuxdo'),
    bound: getBindingStatus('linuxdo'),
    canBind:
      !getBindingStatus('linuxdo') &&
      isProviderEnabledForBinding('linuxdo') &&
      (getBindingDetails('linuxdo')?.can_bind ?? true),
    canUnbind: Boolean(getBindingStatus('linuxdo') && getBindingDetails('linuxdo')?.can_unbind),
    details: getBindingDetails('linuxdo'),
  },
  {
    provider: 'dingtalk' as const,
    label: t('profile.authBindings.providers.dingtalk'),
    bound: getBindingStatus('dingtalk'),
    canBind:
      !getBindingStatus('dingtalk') &&
      isProviderEnabledForBinding('dingtalk') &&
      (getBindingDetails('dingtalk')?.can_bind ?? true),
    canUnbind: Boolean(getBindingStatus('dingtalk') && getBindingDetails('dingtalk')?.can_unbind),
    details: getBindingDetails('dingtalk'),
  },
  {
    provider: 'oidc' as const,
    label: t('profile.authBindings.providers.oidc', { providerName: props.oidcProviderName }),
    bound: getBindingStatus('oidc'),
    canBind:
      !getBindingStatus('oidc') &&
      isProviderEnabledForBinding('oidc') &&
      (getBindingDetails('oidc')?.can_bind ?? true),
    canUnbind: Boolean(getBindingStatus('oidc') && getBindingDetails('oidc')?.can_unbind),
    details: getBindingDetails('oidc'),
  },
  {
    provider: 'qq' as const,
    label: t('profile.authBindings.providers.qq'),
    bound: getBindingStatus('qq'),
    canBind:
      !getBindingStatus('qq') &&
      isProviderEnabledForBinding('qq') &&
      (getBindingDetails('qq')?.can_bind ?? true),
    canUnbind: Boolean(getBindingStatus('qq') && getBindingDetails('qq')?.can_unbind),
    details: getBindingDetails('qq'),
  },
  {
    provider: 'wechat' as const,
    label: t('profile.authBindings.providers.wechat'),
    bound: getBindingStatus('wechat'),
    canBind:
      !getBindingStatus('wechat') &&
      isProviderEnabledForBinding('wechat') &&
      (getBindingDetails('wechat')?.can_bind ?? true),
    canUnbind: Boolean(getBindingStatus('wechat') && getBindingDetails('wechat')?.can_unbind),
    details: getBindingDetails('wechat'),
  },
].filter(item => item.provider === 'email' || item.bound || item.canBind))

function bindingCountLabel(details: UserAuthBindingStatus | null): string {
  if (!details || typeof details.bound_count !== 'number' || details.bound_count <= 1) {
    return ''
  }
  return t('profile.authBindings.boundCount', { count: details.bound_count })
}

function bindingNote(details: UserAuthBindingStatus | null): string {
  if (!details) {
    return ''
  }

  const noteKey = details.note_key?.trim() || legacyBindingNoteKeys[details.note?.trim() || ''] || ''
  if (redundantNoteKeys.has(noteKey)) return ''
  if (noteKey) {
    const translated = t(noteKey)
    if (translated !== noteKey) {
      return translated
    }
  }

  return details.note?.trim() || ''
}

function bindingLines(provider: UserAuthProvider, details: UserAuthBindingStatus | null): string[] {
  const identity = provider === 'email' ? [getDisplayableEmail(currentUser.value)] : [details?.display_name, details?.subject_hint]
  return [...new Set([...identity, bindingCountLabel(details), bindingNote(details)])].filter((line): line is string => Boolean(line))
}

function toggleEmailForm(): void {
  isEmailFormExpanded.value = !isEmailFormExpanded.value
}

function startBinding(provider: UserAuthProvider): void {
  if (provider === 'email') {
    return
  }
  startOAuthBinding(provider, {
    redirectTo: route.fullPath || '/profile',
    wechatOAuthSettings: provider === 'wechat' ? wechatOAuthSettings.value : null,
  })
}

function applyUpdatedUser(user: User): void {
  localUser.value = user
  authStore.user = user
}

async function handleUnbind(provider: BindableProvider, providerLabel: string): Promise<void> {
  unbindingProvider.value = provider
  try {
    const user = await unbindAuthIdentity(provider)
    applyUpdatedUser(user)
    appStore.showSuccess(t('profile.authBindings.unbindSuccess', { providerName: providerLabel }))
  } catch (error) {
    appStore.showError((error as { message?: string }).message || t('common.tryAgain'))
  } finally {
    unbindingProvider.value = null
  }
}

function handleUnbindForItem(provider: UserAuthProvider, providerLabel: string): void {
  if (provider === 'email') {
    return
  }
  void handleUnbind(provider, providerLabel)
}

function validateEmailBindingForm(requireCode: boolean): boolean {
  if (!emailBindingForm.email) {
    appStore.showError(t('auth.emailRequired'))
    return false
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailBindingForm.email)) {
    appStore.showError(t('auth.invalidEmail'))
    return false
  }
  if (requireCode && !emailBindingForm.verifyCode) {
    appStore.showError(t('auth.codeRequired'))
    return false
  }
  if (requireCode && !emailBindingForm.password) {
    appStore.showError(t('auth.passwordRequired'))
    return false
  }
  if (requireCode && !emailBound.value && emailBindingForm.password.length < 6) {
    appStore.showError(t('auth.passwordMinLength'))
    return false
  }
  return true
}

async function sendEmailCode(): Promise<void> {
  if (isBindingEmail.value || !validateEmailBindingForm(false)) return
  isEmailBindingFormDirty.value = true
  await requestEmailCode()
}

async function bindEmail(): Promise<void> {
  if (!validateEmailBindingForm(true)) {
    return
  }

  isEmailBindingFormDirty.value = true
  isBindingEmail.value = true
  try {
    const user = await bindEmailIdentity({
      email: emailBindingForm.email,
      verify_code: emailBindingForm.verifyCode,
      password: emailBindingForm.password,
    })
    const replacingBoundEmail = emailBound.value
    applyUpdatedUser(user)
    resetEmailCode()
    resetEmailBindingForm(user)
    if (compact.value) {
      isEmailFormExpanded.value = false
    }
    appStore.showSuccess(
      replacingBoundEmail
        ? t('profile.authBindings.replaceSuccess')
        : t('profile.authBindings.bindSuccess')
    )
  } catch (error) {
    appStore.showError((error as { message?: string }).message || t('common.tryAgain'))
  } finally {
    isBindingEmail.value = false
  }
}
</script>

<style scoped>
.provider-mark { display: grid; width: 44px; height: 44px; flex: none; place-items: center; border-radius: 50%; background: var(--ritel-surface-1); }
.email-form { display: grid; gap: 18px; padding: 8px 20px 22px; }
</style>
