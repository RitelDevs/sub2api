<template>
  <div class="bindings">
    <AppHeading variant="section" class="mb-3">{{ copy.bindings }}</AppHeading>
    <div class="segmented">
      <details id="email" :open="isEmailFormExpanded" @toggle="toggleEmailForm">
        <summary class="segmented-row">
          <BrandShape shape="cookie9" tone="blue" :size="44"><Icon name="mail" size="md" aria-hidden="true" /></BrandShape>
          <span class="min-w-0 flex-1">
            <strong class="block" data-testid="profile-binding-email-toggle">
              {{ emailBound ? t('profile.authBindings.manageEmailAction') : t('profile.authBindings.confirmEmailBindAction') }}
            </strong>
            <span data-testid="profile-binding-email-status" :class="emailBound ? 'sr-only' : 'text-sm text-ink-muted'">
              {{ t(emailBound ? 'profile.authBindings.status.bound' : 'profile.authBindings.status.notBound') }}
            </span>
            <span v-for="line in emailLines" :key="line" class="block text-sm text-ink-muted">{{ line }}</span>
          </span>
        </summary>
        <form v-if="isEmailFormExpanded" data-testid="profile-binding-email-form" class="email-form" novalidate @submit.prevent="bindEmail">
          <div class="grid gap-2 sm:flex sm:items-end">
            <AuthField id="profile-binding-email" v-model.trim="emailBindingForm.email" class="min-w-0 flex-1" data-testid="profile-binding-email-input" type="email" autocomplete="email" :label="t('profile.authBindings.emailPlaceholder')" :disabled="isSendingEmailCode || isBindingEmail" @input="isEmailBindingFormDirty = true" />
            <button data-testid="profile-binding-email-send-code" type="button" class="btn btn-secondary"
              :disabled="isSendingEmailCode || isBindingEmail || bindingCountdown > 0" @click="sendEmailCode">
              {{ isSendingEmailCode ? t('common.loading') : bindingCountdown > 0 ? `${bindingCountdown}s` : t('profile.authBindings.sendCodeAction') }}
            </button>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <AuthField id="profile-binding-code" v-model.trim="emailBindingForm.verifyCode" data-testid="profile-binding-email-code-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" :label="t('profile.authBindings.codePlaceholder')" :disabled="isBindingEmail" @input="isEmailBindingFormDirty = true" />
            <AuthField id="profile-binding-password" v-model="emailBindingForm.password" data-testid="profile-binding-email-password-input" type="password" :autocomplete="emailBound ? 'current-password' : 'new-password'" :label="emailPasswordLabel" :disabled="isBindingEmail" @input="isEmailBindingFormDirty = true" />
          </div>
          <button data-testid="profile-binding-email-submit" type="submit" class="btn btn-tonal justify-self-start" :disabled="isBindingEmail || isSendingEmailCode">{{ isBindingEmail ? t('common.loading') : emailSubmitActionLabel }}</button>
        </form>
      </details>
      <details v-if="providerItems.length" id="bindings">
        <summary class="segmented-row provider-summary">
          <BrandShape shape="clover" tone="violet" :size="44"><Icon name="link" size="md" aria-hidden="true" /></BrandShape>
          <span class="provider-label min-w-0 flex-1">
            <strong class="block">{{ copy.providers }}</strong>
            <span class="block text-sm text-ink-muted">{{ linkedNames ? copy.linked(linkedNames) : t('profile.authBindings.status.notBound') }}</span>
          </span>
          <span class="provider-preview" aria-hidden="true">
            <ProviderMark v-for="item in providerItems" :id="item.provider" :key="item.provider" :name="item.label" />
          </span>
        </summary>
        <ul class="pb-2">
          <li v-for="item in providerItems" :key="item.provider" class="segmented-row">
            <span class="provider-mark"><ProviderMark :id="item.provider" :name="item.label" /></span>
            <span class="min-w-0 flex-1">
              <strong>{{ item.label }}</strong>
              <StatusBadge :data-testid="`profile-binding-${item.provider}-status`" :class="item.bound ? 'ml-2' : 'sr-only'"
                :status="item.bound ? 'active' : 'unbound'" :label="t(item.bound ? 'profile.authBindings.status.bound' : 'profile.authBindings.status.notBound')" />
              <span v-for="line in bindingLines(item.details)" :key="line" class="block text-sm text-ink-muted">{{ line }}</span>
            </span>
            <button v-if="item.canBind" :data-testid="`profile-binding-${item.provider}-action`" type="button" class="btn btn-tonal btn-sm"
              :aria-label="`${t('profile.authBindings.bindAction', { providerName: item.label })} ${item.label}`" @click="startBinding(item.provider)">
              {{ t('profile.authBindings.bindAction', { providerName: item.label }) }}
            </button>
            <button v-else-if="item.canUnbind" :data-testid="`profile-binding-${item.provider}-unbind`" type="button" class="btn btn-danger btn-sm"
              :aria-label="`${t('profile.authBindings.unbindAction')} ${item.label}`" @click="handleUnbind(item.provider, item.label)">
              {{ t('profile.authBindings.unbindAction') }}
            </button>
          </li>
        </ul>
      </details>
      <slot />
    </div>
    <ConfirmationPrompt :confirmation="unlink" />
  </div>
</template>

<script setup lang="ts">
import BrandShape from '@/components/brand/BrandShape.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation, useConfirmedAction } from '@/composables/useConfirmation'
import { profileCopy } from '@/i18n/profileTasks'
import { identityBinding, identityDefaults, profileEmail, type ProfileIdentityProps } from './profileIdentity'
import { useProfileEmailCode } from './useProfileEmailCode'
import AuthField from '@/components/auth/AuthField.vue'
import ProviderMark from '@/components/auth/ProviderMark.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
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
import type { User, UserAuthBindingStatus } from '@/types'

const providers = ['linuxdo', 'dingtalk', 'oidc', 'qq', 'wechat'] as const
type BindableProvider = typeof providers[number]

const props = withDefaults(defineProps<ProfileIdentityProps & { compact?: boolean }>(), identityDefaults)
const { t, locale } = useI18n()
const copy = computed(() => profileCopy(locale?.value))
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()

const localUser = ref<User | null>(null)
const owner = computed(() => props.user?.id)
const bindAction = useConfirmedAction(() => ({ active: owner.value != null, identity: owner.value }))
const isBindingEmail = bindAction.busy
const isEmailBindingFormDirty = ref(false)
const isEmailFormExpanded = ref(!props.compact)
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
    if (user?.id !== previousUser?.id) {
      resetEmailCode()
      if (props.compact) isEmailFormExpanded.value = false
    }
    // Profile polling must not overwrite an in-progress email verification flow.
    if (user?.id !== previousUser?.id || !isEmailBindingFormDirty.value) {
      resetEmailBindingForm(user)
    }
  },
  { immediate: true }
)

const currentUser = computed(() => localUser.value ?? props.user)
const email = computed(() => identityBinding(currentUser.value, 'email'))
const emailBound = computed(() => email.value.bound)
const emailLines = computed(() => bindingLines(email.value.details, [profileEmail(currentUser.value)]))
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

const providerItems = computed(() => {
  const enabled = {
    linuxdo: props.linuxdoEnabled, dingtalk: props.dingtalkEnabled, oidc: props.oidcEnabled,
    qq: appStore.cachedPublicSettings?.qq_oauth_enabled, wechat: resolvedWeChatBinding.value.mode !== null
  }
  return providers.map(provider => {
    const { bound, details } = identityBinding(currentUser.value, provider)
    const label = t(`profile.authBindings.providers.${provider}`, { providerName: props.oidcProviderName })
    const canBind = !bound && enabled[provider] && (details?.can_bind ?? true)
    return { provider, label, bound, details, canBind, canUnbind: bound && details?.can_unbind === true }
  }).filter(item => item.bound || item.canBind)
})
const linkedNames = computed(() => providerItems.value.filter(item => item.bound).map(item => item.label).join(' · '))
// Balance polling replaces the user object. Only revoke a pending confirmation
// when the owner, the linked identity or permission to unlink actually changes.
const unlinkTargets = computed(() => JSON.stringify(providerItems.value.filter(item => item.canUnbind)
  .map(({ provider, details }) => [provider, details?.provider_subject, details?.subject_hint])))
const unlink = useConfirmation(() => ({ active: owner.value != null, identity: [owner.value, unlinkTargets.value] }))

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

function bindingLines(details: UserAuthBindingStatus | null, identity = [details?.display_name, details?.subject_hint]): string[] {
  return [...new Set([...identity, bindingCountLabel(details), bindingNote(details)])].filter((line): line is string => Boolean(line))
}

async function toggleEmailForm(event: Event) {
  const panel = event.currentTarget as HTMLDetailsElement
  isEmailFormExpanded.value = panel.open
  if (panel.open && props.compact) {
    // The fields mount after the native disclosure opens. Keep the whole
    // form in view above the mobile navigation, including its first label.
    await nextTick()
    if (panel.isConnected && panel.open) panel.scrollIntoView({ block: 'nearest' })
  } else if (!panel.open) {
    emailBindingForm.password = ''
    emailBindingForm.verifyCode = ''
  }
}

function startBinding(provider: BindableProvider): void {
  startOAuthBinding(provider, {
    redirectTo: route.fullPath || '/profile',
    wechatOAuthSettings: provider === 'wechat' ? wechatOAuthSettings.value : null,
  })
}

function applyUpdatedUser(user: User): void {
  localUser.value = user
  authStore.user = user
}

async function handleUnbind(provider: BindableProvider, providerLabel: string) {
  const action = t('profile.authBindings.unbindAction')
  try {
    await unlink.run({
      title: `${action} · ${providerLabel}`, message: copy.value.unlink(providerLabel), confirmText: action, danger: true
    }, async isCurrent => {
      const user = await unbindAuthIdentity(provider)
      if (!isCurrent()) return
      applyUpdatedUser(user)
      appStore.showSuccess(t('profile.authBindings.unbindSuccess', { providerName: providerLabel }))
    })
  } catch (error) {
    appStore.showError((error as { message?: string }).message || t('common.tryAgain'))
  }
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

async function bindEmail() {
  if (isSendingEmailCode.value || !validateEmailBindingForm(true)) return
  const replacingBoundEmail = emailBound.value
  isEmailBindingFormDirty.value = true
  try {
    await bindAction.run(async isCurrent => {
      const user = await bindEmailIdentity({
        email: emailBindingForm.email,
        verify_code: emailBindingForm.verifyCode,
        password: emailBindingForm.password,
      })
      if (!isCurrent()) return
      applyUpdatedUser(user)
      resetEmailCode()
      resetEmailBindingForm(user)
      if (props.compact) isEmailFormExpanded.value = false
      appStore.showSuccess(t(replacingBoundEmail ? 'profile.authBindings.replaceSuccess' : 'profile.authBindings.bindSuccess'))
    })
  } catch (error) {
    appStore.showError((error as { message?: string }).message || t('common.tryAgain'))
  }
}
</script>

<style scoped>
.bindings { overflow-wrap: anywhere; }
.provider-mark { display: grid; width: 44px; height: 44px; flex: none; place-items: center; border-radius: 50%; background: var(--ritel-surface-1); }
.provider-preview { display: flex; flex-wrap: wrap; justify-content: end; gap: 6px; max-width: 46%; }
.email-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding: 8px 20px 22px; }
@media (max-width: 480px) {
  .provider-preview { gap: 3px; max-width: 44%; }
  .provider-preview > :deep(*) { width: 18px; height: 18px; }
  .email-form { padding-inline: 12px; }
}
@media (max-width: 415px) {
  .provider-summary { flex-wrap: wrap; }
  .provider-summary .provider-label { flex-basis: 104px; }
  .provider-preview { margin-inline-start: auto; max-width: 100%; }
}
</style>
