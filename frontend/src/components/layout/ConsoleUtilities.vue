<template>
  <FeatureSearch v-if="showSearch"
    :items="searchItems"
    :collapsed="true"
    @navigate="handleNavigate"
  />
  <slot name="caption" />
  <AnnouncementTicker v-if="user" class="!flex-none w-[clamp(10rem,16vw,20rem)] max-lg:!hidden" @open="announcementBell?.openDetail($event)" />
  <router-link v-if="isAdmin" to="/admin/public-transit" class="console-icon-btn" :aria-label="t('publicTransit.nav')" :title="t('publicTransit.nav')">
    <Icon name="globe" size="sm" aria-hidden="true" />
  </router-link>
  <NewFeatureBadge v-if="isAdmin" class="hidden sm:inline-flex" :notice-id="NEW_FEATURE_NOTICES.publicTransit" :user-id="user?.id" />
  <AnnouncementBell v-if="user" ref="announcementBell" />
  <a
    v-if="docUrl && !compact"
    :href="docUrl"
    target="_blank"
    rel="noopener noreferrer"
    class="console-icon-btn console-docs-link"
    :aria-label="t('nav.docs')"
  >
    <Icon name="book" size="sm" aria-hidden="true" />
  </a>
  <ThemeSwitcher v-if="!compact" class="console-theme" />
  <LocaleSwitcher v-if="!compact" class="console-locale" />
  <SubscriptionProgressMini
    v-if="!compact && showBalance && workspace === 'personal' && subscriptionFeatureEnabled"
  />
  <component
    v-if="!compact && showBalance && workspace === 'personal'"
    :is="canPurchase ? 'router-link' : 'div'"
    v-bind="purchaseAttrs"
    class="console-balance"
  >
    <span class="console-balance-amount" :aria-label="`${shellCopy.available}: ${formatMoney(availableBalance)}`">{{ formatMoney(availableBalance) }}</span>
    <span v-if="frozenBalance > 0" class="console-balance-frozen">{{ shellCopy.frozen }} {{ formatMoney(frozenBalance) }}</span>
  </component>
  <div v-if="user" class="relative" ref="dropdownRef" :class="{ 'console-account-compact': compact }">
    <button
      type="button"
      class="console-avatar-btn"
      :aria-label="t('common.userMenu')"
      :aria-controls="dropdownOpen ? dropdownId : undefined"
      :aria-expanded="dropdownOpen"
      @click="toggleDropdown"
    >
      <div class="console-avatar">
        <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" class="h-full w-full object-cover" />
        <span v-else>{{ userInitials }}</span>
      </div>
      <Icon v-if="compact" class="console-account-chevron" name="chevronDown" size="xs" aria-hidden="true" />
    </button>

    <transition name="dropdown">
      <div v-if="dropdownOpen" :id="dropdownId" class="dropdown console-dropdown" @keydown.esc.stop.prevent="closeDropdownAndFocus">
        <div class="border-b border-gray-100 px-4 py-3 dark:border-dark-700">
          <div class="text-sm font-medium text-gray-900 dark:text-white">{{ displayName }}</div>
          <div class="text-xs text-gray-500 dark:text-dark-400">{{ user.email }}</div>
          <VersionBadge v-if="isAdmin" :version="siteVersion" class="mt-2" />
          <div v-if="compact && showBalance && workspace === 'personal'" class="console-account-billing">
            <SubscriptionProgressMini v-if="subscriptionFeatureEnabled" />
            <component :is="canPurchase ? 'router-link' : 'div'" v-bind="purchaseAttrs" class="console-account-balance">
              <span>{{ shellCopy.available }}</span><strong>{{ formatMoney(availableBalance) }}</strong>
              <span v-if="frozenBalance > 0">{{ shellCopy.frozen }} {{ formatMoney(frozenBalance) }}</span>
            </component>
          </div>
        </div>

        <div class="py-1">
          <a v-if="centralAccountEnabled" :href="accountPageURL()" class="dropdown-item" @click="closeDropdown">{{ t('consoleExperience.accountLink') }}</a>
          <router-link v-else to="/profile" class="dropdown-item" @click="closeDropdown">{{ t('consoleExperience.accountLink') }}</router-link>
          <div v-if="yesterdaySiteRank" class="dropdown-item" data-testid="yesterday-site-rank">
            <Icon name="trophy" size="sm" aria-hidden="true" />
            {{ t('common.yesterdaySiteRank', { rank: yesterdaySiteRank }) }}
          </div>
          <slot name="account" :close="closeDropdown" />
        </div>

        <div v-if="contactInfo" class="border-t border-gray-100 px-4 py-2.5 dark:border-dark-700">
          <div class="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <span>{{ t('common.contactSupport') }}:</span>
            <span class="font-medium text-gray-700 dark:text-gray-300">{{ contactInfo }}</span>
          </div>
        </div>

        <div class="border-t border-gray-100 py-1 dark:border-dark-700">
          <button
            type="button"
            class="dropdown-item w-full text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
            :disabled="logoutPending"
            @click="handleLogout"
          >
            <svg class="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75"/></svg>
            {{ t('nav.logout') }}
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore } from '@/stores'
import { SETTINGS_LEAVE_GUARD } from '@/composables/useSettingsDrafts'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { yesterdaySiteRankKey } from '@/navigation/consoleNavigation'
import { accountPageURL, centralAccountEnabled } from '@/utils/accountConfig'
import { formatMoney } from '@/utils/consoleDisplay'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { sanitizeUrl } from '@/utils/url'
import AnnouncementBell from '@/components/common/AnnouncementBell.vue'
import AnnouncementTicker from '@/components/common/AnnouncementTicker.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import SubscriptionProgressMini from '@/components/common/SubscriptionProgressMini.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import VersionBadge from '@/components/common/VersionBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import FeatureSearch from './FeatureSearch.vue'

withDefaults(defineProps<{ compact?: boolean; showSearch?: boolean }>(), { compact: false, showSearch: true })
const { t, locale } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const { searchItems, workspace, canPurchase, handleNavigate } = useConsoleNav()
const yesterdaySiteRank = inject(yesterdaySiteRankKey, null)
const purchaseAttrs = computed(() => canPurchase.value ? {
  to: '/purchase', title: t('nav.recharge'), onClick: () => handleNavigate('/purchase'),
} : {})
const shellCopy = computed(() => consoleShellCopy(locale.value))
const siteVersion = computed(() => appStore.siteVersion)
const isAdmin = computed(() => authStore.isAdmin)
const user = computed(() => authStore.user)
const announcementBell = ref<InstanceType<typeof AnnouncementBell> | null>(null)
const contactInfo = computed(() => appStore.contactInfo)
const docUrl = computed(() => sanitizeUrl(appStore.docUrl))
const avatarUrl = computed(() => user.value?.avatar_url?.trim() || '')
const availableBalance = computed(() => Number(user.value?.balance || 0))
const frozenBalance = computed(() => Number(user.value?.frozen_balance || 0))
const showBalance = computed(() => !!user.value && !authStore.isObserver && !appStore.backendModeEnabled)
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

const displayName = computed(() => {
  if (!user.value) return ''
  return user.value.username || user.value.email?.split('@')[0] || ''
})

const userInitials = computed(() => displayName.value.slice(0, 2).toUpperCase())

const dropdownOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)
const dropdownId = `console-account-${useId()}`

function toggleDropdown() { dropdownOpen.value = !dropdownOpen.value }
function closeDropdown() { dropdownOpen.value = false }
function closeDropdownAndFocus() { closeDropdown(); dropdownRef.value?.querySelector<HTMLButtonElement>('button')?.focus() }

const settingsLeaveGuard = inject(SETTINGS_LEAVE_GUARD, null)
const logoutPending = ref(false)
async function handleLogout() {
  if (logoutPending.value) return
  if (settingsLeaveGuard && !(await settingsLeaveGuard())) return
  closeDropdown()
  logoutPending.value = true
  try {
    await authStore.logout()
    if (!centralAccountEnabled) await router.push('/login')
  } catch (error) {
    appStore.showError(error instanceof Error ? error.message : '退出结果未确认，请重新检查会话。')
  } finally { logoutPending.value = false }
}

function handleClickOutside(event: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) closeDropdown()
}

watch(() => router.currentRoute.value.fullPath, () => {
  if (dropdownOpen.value && dropdownRef.value?.contains(document.activeElement)) closeDropdownAndFocus()
  else closeDropdown()
})

onMounted(() => document.addEventListener('click', handleClickOutside))
onBeforeUnmount(() => document.removeEventListener('click', handleClickOutside))
</script>

<style scoped>
.console-balance {
  display: flex;
  align-items: baseline;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--ritel-radius-pill);
  background: var(--theme-surface);
  border: 1px solid var(--ritel-border);
}
a.console-balance:hover { background: var(--theme-hover); }
.console-balance-amount {
  font-size: 13px;
  font-weight: 600;
  color: var(--ritel-focus);
  font-variant-numeric: lining-nums tabular-nums;
}
.console-balance-frozen {
  font-size: 12px;
  color: var(--ritel-muted);
}
.console-avatar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--ritel-radius-pill);
  padding: 2px;
  transition: background 0.15s;
}
.console-avatar-btn:hover { background: var(--theme-hover); }
.console-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--ritel-radius-pill);
  background: var(--theme-control-fill);
  color: var(--theme-on-control);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  flex-shrink: 0;
}
.console-dropdown {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  min-width: 200px;
  max-width: calc(100vw - 32px);
  max-height: calc(100dvh - 80px);
  overflow-y: auto;
}
.console-account-compact .console-avatar-btn { align-items: center; gap: 4px; padding: 4px; min-width: 36px; min-height: 40px; color: var(--console-muted); }
.console-account-compact .console-avatar { width: 27px; height: 27px; color: var(--console-on-accent); background: var(--console-accent); }
.console-account-chevron { width: 11px; height: 11px; }
.console-account-compact .console-dropdown { width: min(272px, calc(100vw - 44px)); min-width: 0; right: 0; border-radius: 12px; border: 1px solid var(--console-line); background: var(--console-panel-solid); color: var(--console-text); overflow-wrap: anywhere; }
.console-account-billing { display: grid; align-items: start; gap: 6px; margin-top: 9px; }
.console-account-balance { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; font-size: .8rem; text-decoration: none; color: var(--console-muted); }
.console-account-balance strong { font-size: .9rem; color: var(--console-text); font-variant-numeric: tabular-nums; }
@media (hover: hover) and (pointer: fine) { a.console-account-balance:hover { text-decoration: underline; text-underline-offset: 3px; } }
@media (pointer: coarse) { .console-account-compact .console-avatar-btn { min-width: 44px; min-height: 44px; } }

.console-docs-link {
  display: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: var(--console-muted, var(--ritel-muted));
}
.console-docs-link:hover { color: var(--console-text, var(--ritel-fg)); }
@media (min-width: 1280px) { .console-docs-link { display: inline-flex; } }
@media (max-width: 1279px) { .console-balance { display: none; } }
@media (max-width: 639px) { .console-theme, .console-locale { display: none; } }
</style>
