<template>
  <nav
    ref="nav"
    :aria-label="t(SMART_OPS_GROUP.label)"
    class="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl p-1 sm:flex-wrap bg-surface-2"
  >
    <div v-for="item in items" :key="item.path" class="flex shrink-0 items-center">
      <RouterLink
        :to="item.path"
        :aria-current="activePath === item.path ? 'page' : undefined"
        class="rounded-lg px-4 py-2 text-sm transition-colors"
        :class="activePath === item.path
          ? 'bg-gray-900 font-medium text-white dark:bg-gray-100 dark:text-gray-900'
          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-dark-800'"
      >
        {{ t(item.label) }}
      </RouterLink>
      <NewFeatureBadge v-if="item.noticeId" :notice-id="item.noticeId" :user-id="authStore.user?.id" class="mx-1" />
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { RouterLink, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { SMART_OPS, SMART_OPS_GROUP } from '@/constants/smartOpsMenu'
import { smartOpsMenuPath } from '@/utils/smartOpsSidebar'

const { t, locale } = useI18n()
const route = useRoute()
const adminSettingsStore = useAdminSettingsStore()
const authStore = useAuthStore()
const activePath = computed(() => smartOpsMenuPath(route.path))
const nav = ref<HTMLElement>()

interface SmartOpsNavItem { path: string; label: string; noticeId?: string }
// These tabs keep the individual channel panels and their notices, independent of sidebar preferences.
const items = computed((): SmartOpsNavItem[] => [
  SMART_OPS.lottery,
  SMART_OPS.autoConfig,
  SMART_OPS.priorityScheduling,
  ...(authStore.isAdmin ? [SMART_OPS.qqBot] : []),
  SMART_OPS.channelOperations,
  SMART_OPS.profitOperations,
  SMART_OPS.accountQuality,
  SMART_OPS.controlledExperiments,
  SMART_OPS.accountOps,
  SMART_OPS.tokenGuardV2,
  { ...SMART_OPS.pelicanTests, noticeId: NEW_FEATURE_NOTICES.pelicanSelfTests },
  SMART_OPS.groupCacheTests,
  ...(adminSettingsStore.requestCaptureEnabled ? [SMART_OPS.requestCaptures] : []),
  ...(authStore.isAdmin ? [
    SMART_OPS.aiOps,
    ...(!authStore.isSimpleMode ? [SMART_OPS.usageDiscount] : []),
    { ...SMART_OPS.loadBalancer, noticeId: NEW_FEATURE_NOTICES.loadBalancer },
    ...(!authStore.isSimpleMode ? [{ ...SMART_OPS.collaboration, noticeId: NEW_FEATURE_NOTICES.companyCollaboration }] : []),
    SMART_OPS.oauthApps,
  ] : []),
])

// On narrow screens scroll only the tab strip, leaving the page scroll position alone.
function revealActiveTab() {
  const strip = nav.value
  if (!strip) return
  const current = strip.querySelector<HTMLElement>('a[aria-current="page"]')
  if (!current || strip.scrollWidth <= strip.clientWidth) return
  const bounds = strip.getBoundingClientRect()
  const tab = current.getBoundingClientRect()
  if (tab.left < bounds.left || tab.right > bounds.right) {
    strip.scrollLeft += tab.left - bounds.left - (bounds.width - tab.width) / 2
  }
}

watch([nav, activePath, items, locale], revealActiveTab, { flush: 'post' })
useResizeObserver(nav, revealActiveTab)
</script>

<style scoped>
@media (max-width: 639px) {
  nav {
    mask-image: linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent);
  }
}
</style>
