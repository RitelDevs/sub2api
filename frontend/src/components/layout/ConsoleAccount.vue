<template>
  <div v-if="user" ref="root" class="account">
    <Transition name="account-menu">
      <div v-if="open" :id="menuId" class="account-menu" @keydown.esc="escapeMenu">
        <div class="account-who">
          <strong>{{ displayName }}</strong>
          <span>{{ user.email }}</span>
          <VersionBadge v-if="authStore.isAdmin" :version="appStore.siteVersion" class="mt-2" />
        </div>
        <component :is="canPurchase ? 'router-link' : 'div'" v-if="showBalance" :to="canPurchase ? '/purchase' : undefined" class="account-balance">
          <span>{{ copy.available }}</span><strong class="ritel-number-display">{{ formatMoney(balance) }}</strong>
          <small v-if="frozen > 0">{{ copy.frozen }} {{ formatMoney(frozen) }}</small>
        </component>
        <a v-if="centralAccountEnabled && !user.supplier_id" :href="accountPageURL()" class="dropdown-item"><Icon name="userCircle" aria-hidden="true" />{{ t('consoleExperience.accountLink') }}</a>
        <router-link v-else-if="!user.supplier_id" to="/profile" class="dropdown-item"><Icon name="userCircle" aria-hidden="true" />{{ t('consoleExperience.accountLink') }}</router-link>
        <router-link v-if="security" :to="security.path" class="dropdown-item"><Icon name="shield" aria-hidden="true" />{{ security.label }}</router-link>
        <div class="account-setting"><span>{{ copy.theme }}</span><SegmentedControl :model-value="preference" :options="themes" :label="copy.theme" @update:model-value="setTheme"><template #default="{ option }"><Icon :name="themeIcons[option.value]" size="md" :stroke-width="2" aria-hidden="true" /><span class="sr-only">{{ option.label }}</span></template></SegmentedControl></div>
        <div class="account-setting"><span>{{ copy.language }}</span><LocaleSwitcher /></div>
        <p v-if="appStore.contactInfo" class="account-contact">{{ t('common.contactSupport') }}<span>{{ appStore.contactInfo }}</span></p>
        <button type="button" class="dropdown-item text-red-600 dark:text-red-300" :disabled="logoutPending" @click="logout"><Icon name="login" aria-hidden="true" />{{ t('nav.logout') }}</button>
      </div>
    </Transition>
    <button ref="trigger" type="button" class="account-pill" :aria-label="copy.account" :aria-expanded="open" :aria-controls="open ? menuId : undefined" @click="toggleMenu" @keydown.esc="escapeMenu">
      <BrandShape shape="cookie9" tone="solid" :size="42" class="account-avatar"><img v-if="avatar" :src="avatar" alt="" /><b v-else>{{ initial }}</b></BrandShape>
      <span class="account-name">{{ displayName }}</span>
      <Icon name="chevronUp" size="sm" :stroke-width="2.2" class="account-chevron" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { onClickOutside } from '@vueuse/core'
import { useAppStore, useAuthStore } from '@/stores'
import { SETTINGS_LEAVE_GUARD } from '@/composables/useSettingsDrafts'
import { useTheme, type ThemePreference } from '@/composables/useTheme'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { accountPageURL, centralAccountEnabled } from '@/utils/accountConfig'
import { formatMoney } from '@/utils/consoleDisplay'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import VersionBadge from '@/components/common/VersionBadge.vue'
import Icon from '@/components/icons/Icon.vue'

const { t, locale } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const { workspace, canPurchase, sections } = useConsoleNav()
const security = computed(() => sections.value.find(section => section.key === 'account')?.tabs.find(tab => tab.path === '/security-records'))
const { preference, setTheme } = useTheme()
const copy = computed(() => consoleShellCopy(locale.value))
const user = computed(() => authStore.user)
const displayName = computed(() => user.value?.username || user.value?.email?.split('@')[0] || '')
const initial = computed(() => Array.from(displayName.value)[0]?.toUpperCase() ?? '')
const avatar = computed(() => user.value?.avatar_url?.trim() || '')
const balance = computed(() => Number(user.value?.balance || 0))
const frozen = computed(() => Number(user.value?.frozen_balance || 0))
const showBalance = computed(() => !authStore.isSimpleMode && workspace.value === 'personal' && !authStore.isObserver && !appStore.backendModeEnabled)
const themeIcons = { system: 'monitor', light: 'sun', dark: 'moon' } as const
const themes = computed(() => (['system', 'light', 'dark'] as ThemePreference[]).map(value => ({ value, label: t(`common.theme.${value}`) })))

const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const menuId = `account-menu-${useId()}`
async function toggleMenu(event: MouseEvent) {
  open.value = !open.value
  if (open.value && event.detail === 0) {
    await nextTick()
    root.value?.querySelector<HTMLElement>('.account-menu :is(a,button:not(:disabled))')?.focus()
  }
}
function escapeMenu(event: KeyboardEvent) {
  // Let the innermost popover or the mobile drawer handle its own Escape.
  if (!open.value || event.defaultPrevented || root.value?.querySelector('.account-menu [aria-expanded="true"]')) return
  event.preventDefault()
  event.stopPropagation()
  open.value = false
  trigger.value?.focus()
}
onClickOutside(root, () => { open.value = false }, { ignore: ['.version-panel'] })
watch(() => router.currentRoute.value.fullPath, () => { open.value = false })

const leaveGuard = inject(SETTINGS_LEAVE_GUARD, null)
const logoutPending = ref(false)
async function logout() {
  if (logoutPending.value || (leaveGuard && !(await leaveGuard()))) return
  open.value = false
  logoutPending.value = true
  try {
    await authStore.logout()
    if (!centralAccountEnabled) await router.push('/login')
  } catch (error) {
    appStore.showError(error instanceof Error ? error.message : t('common.error'))
  } finally { logoutPending.value = false }
}
</script>

<style scoped>
.account { position: relative; flex: none; }
.account-pill { display: flex; width: 100%; align-items: center; gap: 12px; padding: 10px 14px 10px 12px; border-radius: 31px; background: var(--ritel-surface-2); text-align: left; transition: background-color var(--ritel-duration-fx); }
.account-pill:hover { background: var(--ritel-surface-3); }
.account-pill:hover .account-avatar { transform: rotate(40deg); }
.account-pill:hover .account-avatar > * { transform: rotate(-40deg); }
.account-avatar > * { transition: transform var(--ritel-move-slow); }
.account-avatar img { width: 100%; height: 100%; object-fit: cover; }
.account-name { overflow: hidden; flex: 1; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.account-chevron { transition: transform var(--ritel-move-fast); }
.account-pill[aria-expanded='true'] .account-chevron { transform: rotate(180deg); }
.account-menu { position: absolute; z-index: 60; bottom: calc(100% + 8px); left: 0; display: grid; width: min(320px, calc(100vw - 28px)); max-height: calc(100dvh - 140px); gap: 4px; overflow-y: auto; padding: 12px; border-radius: 30px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); }
.account-who { display: grid; padding: 8px 12px; overflow-wrap: anywhere; }
.account-who strong { font-size: 1.125rem; }
.account-who span { color: var(--ritel-muted); font-size: .875rem; }
.account-balance { display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 12px 18px; border-radius: 22px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.account-balance strong { font-size: 1.5rem; }
.account-balance small { grid-column: 1 / -1; font-size: .875rem; }
.account-setting { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 4px 4px 14px; font-weight: 500; }
.account-setting :deep(.button-group > button) { min-height: 40px; padding-inline: 14px; }
.account-contact { display: grid; padding: 8px 14px; color: var(--ritel-muted); font-size: .875rem; overflow-wrap: anywhere; }
.account-contact span { color: var(--ritel-fg); font-weight: 600; }
@media (max-width: 960px) {
  .account { --menu-origin: 0; display: flex; flex-direction: column-reverse; }
  .account-menu { position: static; width: 100%; margin-top: 8px; max-height: none; overflow: visible; box-shadow: none; grid-template-columns: minmax(0, 1fr); }
  .account-balance { grid-template-columns: repeat(auto-fit, minmax(min(100%, 112px), 1fr)); overflow-wrap: anywhere; }

  .account-setting { flex-wrap: wrap; gap: 6px; padding-inline: 6px; }
  .account-setting :deep(.button-group > button) { min-height: 44px; }
}
.account-menu-enter-active { transform-origin: 30px var(--menu-origin, 100%); transition: opacity var(--ritel-duration-fx), transform var(--ritel-move-fast); }
.account-menu-leave-active { transition: opacity .12s; }
.account-menu-enter-from { opacity: 0; transform: translateY(16px) scale(.94); }
.account-menu-leave-to { opacity: 0; }
</style>
