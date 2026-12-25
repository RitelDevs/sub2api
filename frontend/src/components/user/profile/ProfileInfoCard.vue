<template>
  <div class="profile">
    <section data-testid="profile-overview-hero" class="hero card-tone-primary">
      <ProfileAvatarCard v-if="!centralAccountEnabled" :user="user" />
      <BrandShape v-else shape="cookie9" tone="solid" :size="148" class="hero-avatar">
        <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" />
        <span v-else class="ritel-number-display" aria-hidden="true">{{ avatarInitial }}</span>
      </BrandShape>
      <div class="hero-body" data-testid="profile-basics-panel">
        <ProfileEditForm v-if="editing" :initial-username="user?.username || ''" @close="editing = false" />
        <div v-else class="hero-name">
          <AppHeading as="h2" variant="page">{{ displayName }}</AppHeading>
          <button v-if="!centralAccountEnabled" type="button" class="btn btn-ghost btn-icon btn-sm !px-0" :aria-label="t('profile.editProfile')" :title="t('profile.editProfile')" @click="editing = true"><Icon name="edit" size="md" aria-hidden="true" /></button>
          <span v-if="user?.role === 'admin'" class="badge hero-badge">{{ t('profile.administrator') }}</span>
          <span v-if="user && user.status !== 'active'" class="badge badge-danger">{{ t('common.disabled') }}</span>
        </div>
        <p v-if="primaryEmailDisplay && primaryEmailDisplay !== displayName" class="[overflow-wrap:anywhere]">{{ primaryEmailDisplay }}</p>
        <p class="hero-meta">
          <span data-testid="profile-overview-metric-member-since">{{ t('profile.memberSince') }} {{ memberSinceLabel }}</span>
          <span v-for="hint in sourceHints" :key="hint.key">{{ hint.text }}</span>
        </p>
      </div>
    </section>
    <div data-testid="profile-overview-metric-balance" class="balance">
      <MetricTile :label="t('profile.accountBalance')" :value="Number.isFinite(user?.balance) ? formatMoney(user?.balance) : '—'" icon="dollar" tone="orange" class="flex-1" />
      <UserAutoCredit v-if="user" :key="user.id" />
    </div>
    <MetricTile data-testid="profile-overview-metric-concurrency" :label="t('profile.concurrencyLimit')" :value="String(user?.concurrency || 0)" icon="bolt" shape="clover" tone="blue" pill />

    <div data-testid="profile-main-column" class="column">
      <section v-if="!centralAccountEnabled" data-testid="profile-auth-bindings-panel" class="card card-body">
        <ProfileIdentityBindingsSection
          :user="user"
          :linuxdo-enabled="linuxdoEnabled"
          :dingtalk-enabled="dingtalkEnabled"
          :oidc-enabled="oidcEnabled"
          :oidc-provider-name="oidcProviderName"
          :wechat-enabled="wechatEnabled"
          :wechat-open-enabled="wechatOpenEnabled"
          :wechat-mp-enabled="wechatMpEnabled"
          compact
        />
      </section>
      <nav v-else class="segmented">
        <a v-for="link in accountLinks" :key="link.page" :href="accountPageURL(link.page)" class="segmented-row is-interactive font-semibold">
          <span class="flex-1">{{ link.label }}</span><Icon name="externalLink" size="md" aria-hidden="true" />
        </a>
      </nav>
      <BalanceNotifyRecipients v-if="user?.balance_notify_enabled && appStore.cachedPublicSettings?.balance_low_notify_enabled"
        :key="user.id" :owner="user.id" :entries="user.balance_notify_extra_emails ?? []" :primary-email="primaryEmailDisplay" />
      <slot name="main" />
    </div>
    <div data-testid="profile-side-column" class="column"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { useAppStore } from '@/stores/app'
import BalanceNotifyRecipients from './BalanceNotifyRecipients.vue'
import { formatMoney } from '@/utils/consoleDisplay'

import { accountPageURL, centralAccountEnabled } from '@/utils/accountConfig'
import BrandShape from '@/components/brand/BrandShape.vue'
import MetricTile from '@/components/brand/MetricTile.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, ref } from 'vue'
import UserAutoCredit from '@/components/user/UserAutoCredit.vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import ProfileAvatarCard from '@/components/user/profile/ProfileAvatarCard.vue'
import ProfileEditForm from '@/components/user/profile/ProfileEditForm.vue'
import ProfileIdentityBindingsSection from '@/components/user/profile/ProfileIdentityBindingsSection.vue'
import type { User, UserAuthBindingStatus, UserAuthProvider, UserProfileSourceContext } from '@/types'

const props = withDefaults(defineProps<{
  user: User | null
  linuxdoEnabled?: boolean
  dingtalkEnabled?: boolean
  oidcEnabled?: boolean
  oidcProviderName?: string
  wechatEnabled?: boolean
  wechatOpenEnabled?: boolean
  wechatMpEnabled?: boolean
}>(), {
  linuxdoEnabled: false,
  dingtalkEnabled: false,
  oidcEnabled: false,
  oidcProviderName: 'OIDC',
  wechatEnabled: false,
  wechatOpenEnabled: undefined,
  wechatMpEnabled: undefined,
})

const { t } = useI18n()
const appStore = useAppStore()
const editing = ref(false)
const accountLinks = computed(() => [
  { page: 'profile' as const, label: t('profile.basicsTitle') },
  { page: 'security' as const, label: t('consoleFields.accountSecurity') },
  { page: 'sessions' as const, label: t('consoleFields.sessions') },
])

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

function isEmailBound(user: User | null | undefined): boolean {
  if (typeof user?.email_bound === 'boolean') {
    return user.email_bound
  }

  const nested = user?.auth_bindings?.email ?? user?.identity_bindings?.email
  const normalized = normalizeBindingStatus(nested)
  return normalized ?? false
}

const avatarUrl = computed(() => props.user?.avatar_url?.trim() || '')
const displayName = computed(() => props.user?.username?.trim() || primaryEmailDisplay.value || t('profile.user'))
const primaryEmailDisplay = computed(() => {
  const email = props.user?.email?.trim() || ''
  if (!email) {
    return ''
  }
  if (email.endsWith('.invalid') && !isEmailBound(props.user)) {
    return ''
  }
  return email
})
const avatarInitial = computed(() => Array.from(displayName.value)[0]?.toUpperCase() || 'U')
const memberSinceLabel = computed(() => {
  const raw = props.user?.created_at?.trim()
  if (!raw) {
    return '-'
  }

  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
  }).format(date)
})

const providerLabels = computed<Record<UserAuthProvider, string>>(() => ({
  email: t('profile.authBindings.providers.email'),
  linuxdo: t('profile.authBindings.providers.linuxdo'),
  dingtalk: t('profile.authBindings.providers.dingtalk'),
  oidc: t('profile.authBindings.providers.oidc', { providerName: props.oidcProviderName }),
  wechat: t('profile.authBindings.providers.wechat'),
  qq: t('profile.authBindings.providers.qq'),
  github: 'GitHub',
  google: 'Google'
}))

function normalizeProvider(value: string): UserAuthProvider | null {
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'email' ||
    normalized === 'linuxdo' ||
    normalized === 'dingtalk' ||
    normalized === 'wechat' ||
    normalized === 'qq' ||
    normalized === 'github' ||
    normalized === 'google'
  ) {
    return normalized
  }
  if (normalized === 'oidc' || normalized.startsWith('oidc:') || normalized.startsWith('oidc/')) {
    return 'oidc'
  }
  return null
}

function readObjectString(source: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function resolveThirdPartySource(
  rawSource: string | UserProfileSourceContext | null | undefined
): { provider: UserAuthProvider; label: string } | null {
  if (!rawSource) {
    return null
  }

  if (typeof rawSource === 'string') {
    const provider = normalizeProvider(rawSource)
    if (!provider || provider === 'email') {
      return null
    }
    return {
      provider,
      label: providerLabels.value[provider]
    }
  }

  const sourceRecord = rawSource as Record<string, unknown>
  const provider = normalizeProvider(
    readObjectString(sourceRecord, 'provider', 'source', 'provider_type', 'auth_provider')
  )
  if (!provider || provider === 'email') {
    return null
  }

  const explicitLabel = readObjectString(
    sourceRecord,
    'provider_label',
    'label',
    'provider_name',
    'providerName'
  )

  return {
    provider,
    label: explicitLabel || providerLabels.value[provider]
  }
}

const sourceHints = computed(() => {
  const currentUser = props.user
  if (!currentUser) {
    return []
  }

  const hints: Array<{ key: string; text: string }> = []
  const avatarSource = resolveThirdPartySource(
    currentUser.profile_sources?.avatar ?? currentUser.avatar_source
  )
  const usernameSource = resolveThirdPartySource(
    currentUser.profile_sources?.username ??
      currentUser.profile_sources?.display_name ??
      currentUser.profile_sources?.nickname ??
      currentUser.display_name_source ??
      currentUser.username_source ??
      currentUser.nickname_source
  )

  if (avatarSource) {
    hints.push({
      key: 'avatar',
      text: t('profile.authBindings.source.avatar', { providerName: avatarSource.label })
    })
  }

  if (usernameSource) {
    hints.push({
      key: 'username',
      text: t('profile.authBindings.source.username', { providerName: usernameSource.label })
    })
  }

  return hints
})
</script>

<style scoped>
.profile { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--ritel-gap); }
.hero { display: flex; grid-column: span 6; align-items: center; gap: clamp(20px, 2.6vw, 36px); padding: 28px clamp(24px, 2.6vw, 36px); border-radius: var(--ritel-radius-card); }
.hero-avatar { overflow: hidden; font-size: 3.5rem; }
.hero-avatar img { width: 100%; height: 100%; object-fit: cover; }
.hero-body { display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; min-width: 0; flex: 1; gap: 6px; }
.hero-name { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.hero-badge { background: var(--ritel-primary-mid); color: inherit; }
.hero-meta { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: .9375rem; opacity: .85; }
.hero :deep(.btn-ghost) { color: inherit; }
.balance { display: flex; grid-column: span 3; min-width: 0; flex-direction: column; }
.profile > .metric-tile { grid-column: span 3; }
.column { display: grid; grid-column: span 7; min-width: 0; align-content: start; gap: var(--ritel-gap); }
.column + .column { grid-column: span 5; }
@media (max-width: 1180px) {
  .hero { grid-column: 1 / -1; }
  .balance, .profile > .metric-tile { grid-column: span 6; }
  .column, .column + .column { grid-column: 1 / -1; }
}
@media (max-width: 767px) {
  .hero { flex-direction: column; align-items: flex-start; border-radius: 28px; }
  .hero-body { width: 100%; }
  .balance, .profile > .metric-tile { grid-column: 1 / -1; }
}
</style>
