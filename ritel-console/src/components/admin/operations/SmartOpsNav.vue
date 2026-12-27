<template>
  <nav
    ref="nav"
    :aria-label="t(SMART_OPS_GROUP.label)"
    class="flex w-fit max-w-full gap-1 overflow-x-auto p-1 sm:flex-wrap"
  >
    <div v-for="item in items" :key="item.path" class="flex shrink-0 items-center">
      <RouterLink
        :to="item.path"
        :aria-current="activePath === item.path ? 'page' : undefined"
        class="btn btn-sm"
        :class="activePath === item.path ? 'btn-tonal' : 'btn-ghost'"
      >{{ item.label }}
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
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { SMART_OPS, SMART_OPS_GROUP } from '@/constants/smartOpsMenu'
import { smartOpsMenuPath } from '@/utils/smartOpsSidebar'

const { t, locale } = useI18n()
const route = useRoute()
const { adminNavItems } = useConsoleNav()
const authStore = useAuthStore()
const activePath = computed(() => smartOpsMenuPath(route.path))
const nav = ref<HTMLElement>()

const notices = new Map<string, string>([
  [SMART_OPS.pelicanTests.path, NEW_FEATURE_NOTICES.pelicanSelfTests],
  [SMART_OPS.loadBalancer.path, NEW_FEATURE_NOTICES.loadBalancer],
  [SMART_OPS.collaboration.path, NEW_FEATURE_NOTICES.companyCollaboration],
])
const items = computed(() => {
  const group = adminNavItems.value.find(item => item.path === SMART_OPS_GROUP.path)
  return group?.children?.map(item => ({ ...item, noticeId: item.noticeId ?? notices.get(item.path) })) ?? []
})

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
