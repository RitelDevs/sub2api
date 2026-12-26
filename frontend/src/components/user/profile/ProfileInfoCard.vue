<template>
  <div class="profile">
    <section id="profile" data-testid="profile-overview-hero" class="hero card-tone-primary">
      <ProfileAvatarCard v-if="!centralAccountEnabled" :user="user" />
      <BrandShape v-else shape="cookie9" tone="solid" size="var(--avatar-size)" class="hero-avatar">
        <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" />
        <span v-else class="ritel-number-display" aria-hidden="true">{{ avatarInitial }}</span>
      </BrandShape>
      <div class="hero-body" data-testid="profile-basics-panel">
        <div class="hero-name">
          <AppHeading as="h2" variant="dialog">{{ displayName }}</AppHeading>
          <button v-if="!centralAccountEnabled" type="button" class="btn btn-ghost btn-icon btn-sm !px-0" :aria-label="t('profile.editProfile')" :title="t('profile.editProfile')" @click="editing = true"><Icon name="edit" size="md" aria-hidden="true" /></button>
          <StatusBadge v-if="user?.role === 'admin'" status="admin" tone="primary" :label="t('profile.administrator')" />
          <StatusBadge v-if="user && user.status !== 'active'" status="disabled" tone="danger" :label="t('common.disabled')" />
        </div>
        <p v-if="primaryEmailDisplay && primaryEmailDisplay !== displayName" class="[overflow-wrap:anywhere]">{{ primaryEmailDisplay }}</p>
        <p class="hero-meta">
          <span data-testid="profile-overview-metric-member-since">{{ t('profile.memberSince') }} {{ memberSinceLabel }}</span>
          <span v-for="hint in sourceHints" :key="hint.key">{{ hint.text }}</span>
        </p>
      </div>
    </section>
    <div class="figures card-tone-primary">
      <dl>
        <div data-testid="profile-overview-metric-balance">
          <dt>{{ t('profile.accountBalance') }}</dt>
          <dd class="ritel-number-display">{{ Number.isFinite(user?.balance) ? formatMoney(user?.balance) : '—' }}</dd>
        </div>
        <div data-testid="profile-overview-metric-concurrency">
          <dt>{{ t('profile.concurrencyLimit') }}</dt>
          <dd class="ritel-number-display">{{ user?.concurrency ?? '—' }}</dd>
        </div>
      </dl>
      <UserAutoCredit v-if="user" :key="user.id" />
    </div>
    <BaseDialog v-if="!centralAccountEnabled" :show="editing" :title="t('profile.editProfile')"
      :show-close-button="!saving" :close-on-escape="!saving" @close="!saving && (editing = false)">
      <ProfileEditForm :initial-username="user?.username || ''" @pending="saving = $event" @close="editing = false" />
    </BaseDialog>

    <div class="tasks">
      <slot name="security" />
      <section v-if="!centralAccountEnabled" data-testid="profile-auth-bindings-panel" class="card card-body">
        <ProfileIdentityBindingsSection v-bind="props" compact><slot /></ProfileIdentityBindingsSection>
      </section>
      <div v-else class="segmented">
        <a v-for="link in accountLinks" :key="link.page" :href="accountPageURL(link.page)" class="segmented-row is-interactive font-semibold">
          <span class="flex-1">{{ link.label }}</span><Icon name="externalLink" size="md" aria-hidden="true" />
        </a>
      </div>
      <div v-if="centralAccountEnabled" class="segmented self-start"><slot /></div>
    </div>
    <BalanceNotifyRecipients v-if="user?.balance_notify_enabled && appStore.cachedPublicSettings?.balance_low_notify_enabled" class="notifications"
      :key="user.id" :owner="user.id" :entries="user.balance_notify_extra_emails ?? []" :primary-email="primaryEmailDisplay" />
  </div>
</template>

<script setup lang="ts">
import { useAppStore } from '@/stores/app'
import BalanceNotifyRecipients from './BalanceNotifyRecipients.vue'
import { formatMoney } from '@/utils/consoleDisplay'

import { accountPageURL, centralAccountEnabled } from '@/utils/accountConfig'
import BrandShape from '@/components/brand/BrandShape.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { identityDefaults, profileEmail, type ProfileIdentityProps } from './profileIdentity'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, ref } from 'vue'
import UserAutoCredit from '@/components/user/UserAutoCredit.vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import ProfileAvatarCard from '@/components/user/profile/ProfileAvatarCard.vue'
import ProfileEditForm from '@/components/user/profile/ProfileEditForm.vue'
import ProfileIdentityBindingsSection from '@/components/user/profile/ProfileIdentityBindingsSection.vue'
import type { UserAuthProvider, UserProfileSourceContext } from '@/types'

const props = withDefaults(defineProps<ProfileIdentityProps>(), identityDefaults)
const { t, locale } = useI18n()
const appStore = useAppStore()
const editing = ref(false)
const saving = ref(false)
const accountLinks = computed(() => [
  { page: 'profile' as const, label: t('profile.basicsTitle') },
  { page: 'security' as const, label: t('consoleFields.accountSecurity') },
  { page: 'sessions' as const, label: t('consoleFields.sessions') },
])

const avatarUrl = computed(() => props.user?.avatar_url?.trim() || '')
const displayName = computed(() => props.user?.username?.trim() || primaryEmailDisplay.value || t('profile.user'))
const primaryEmailDisplay = computed(() => profileEmail(props.user))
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

  return new Intl.DateTimeFormat(locale?.value, {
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
.profile { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); row-gap: var(--ritel-gap); }
.hero { --avatar-size: 112px; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 16px 28px; padding: 24px 0 24px 32px; border-radius: var(--ritel-radius-card) 0 0 var(--ritel-radius-card); overflow-wrap: anywhere; }
.hero-avatar { font-size: 2.75rem; }
.hero-avatar img { width: 100%; height: 100%; object-fit: cover; }
.hero-body { min-width: 0; display: grid; gap: 3px; }
.hero-name, .hero-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; }
.hero-meta, dt { font-size: .875rem; opacity: .85; }
.hero :deep(.btn-ghost) { color: inherit; }
.figures { display: grid; justify-items: end; align-content: center; padding: 20px 32px 20px 16px; border-radius: 0 var(--ritel-radius-card) var(--ritel-radius-card) 0; overflow-wrap: anywhere; }
dl { display: grid; max-width: 100%; grid-template-columns: repeat(2, minmax(0, auto)); gap: clamp(24px, 4vw, 72px); }
dd { margin-top: 4px; font-size: clamp(1.5rem, 2.4vw, 2.25rem); }
.tasks, .notifications { grid-column: 1 / -1; }
.tasks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ritel-gap); align-items: start; }
.tasks > :deep(.card) { min-width: 0; }
@media (max-width: 1100px) {
  .tasks { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
  .profile { grid-template-columns: minmax(0, 1fr); }
  .hero { --avatar-size: 76px; gap: 16px; padding: 12px 18px 14px; border-radius: 28px; }
  .hero-avatar { font-size: 2rem; }
  .tasks { grid-row: 2; }
  .figures { justify-items: stretch; background: var(--ritel-surface-1); color: var(--ritel-fg); border-radius: 28px; padding: 16px 20px; }
  dl { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 12px; }
  .tasks > :deep(.card) { padding: 14px; border-radius: 28px; }
  .tasks :deep(.ritel-type) { padding-inline: 6px; margin-bottom: 10px; }
  .tasks :deep(.segmented-row) { padding-block: 7px; padding-inline-start: 12px; gap: 10px; }
  .tasks :deep(.segmented-row:not(summary)) { padding-inline-end: 12px; }
}
</style>
