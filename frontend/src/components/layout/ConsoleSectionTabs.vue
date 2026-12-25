<template>
  <select v-if="compact" class="input tab-select" :value="activeLocation?.tab.path" :aria-label="activeLocation?.section.label" @change="switchPage">
    <option v-for="tab in tabs" :key="tab.path" :value="tab.path">{{ tab.label }}</option>
  </select>
  <nav v-if="tabs.length > 1" ref="root" class="section-tabs button-group is-scrollable" :class="{ 'has-select': compact, 'mobile-only': workspace === 'personal' && activeLocation?.section.key === 'keys' }" :aria-label="activeLocation?.section.label">
    <template v-for="tab in tabs" :key="tab.path">
      <router-link :to="tab.path" :aria-current="activeLocation?.tab === tab ? 'page' : undefined" @click="handleNavigate(tab.path)">
        {{ tab.label }}
        <span v-if="tabBadge(tab)" class="section-badge" :aria-label="copy.unread(tabBadge(tab))">{{ formatNavBadge(tabBadge(tab)) }}</span>
      </router-link>
      <span v-if="tab.item.noticeId" class="tab-notice">
        <NewFeatureBadge :notice-id="tab.item.noticeId" :user-id="auth.user?.id" />
      </span>
    </template>
  </nav>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { useAuthStore } from '@/stores'
import { consoleShellCopy, formatNavBadge } from '@/utils/consoleShellUi'
import { tabBadge } from '@/navigation/consoleNavigation'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'

const { activeLocation, workspace, handleNavigate } = useConsoleNav()
const auth = useAuthStore()
const route = useRoute()
const { locale } = useI18n()
const copy = computed(() => consoleShellCopy(locale.value))
const tabs = computed(() => {
  const section = activeLocation.value?.section
  // Usage owns the query and keeps filters when switching views.
  if (workspace.value === 'personal') {
    if (section?.key === 'usage' && !auth.isObserver) return []
    if (activeLocation.value?.tab.path === '/teams' && route.path.startsWith('/teams/')) return []
  }
  return section?.tabs ?? []
})
const router = useRouter()
const compact = computed(() => workspace.value === 'personal' && tabs.value.length >= 4 && !tabs.value.some(tab => tab.item.noticeId || tabBadge(tab)))
function switchPage(event: Event) {
  const select = event.target as HTMLSelectElement
  const target = select.value
  select.value = activeLocation.value?.tab.path ?? ''
  if (tabs.value.some(tab => tab.path === target)) void router.push(target)
}
const root = ref<HTMLElement | null>(null)

async function revealActive() {
  await nextTick()
  const strip = root.value
  const active = strip?.querySelector<HTMLElement>('[aria-current="page"]')
  if (strip && active) strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2
}
watch(activeLocation, revealActive)
onMounted(revealActive)
</script>

<style scoped>
.section-tabs { position: relative; display: flex; width: fit-content; margin-bottom: var(--ritel-gap); }
.section-tabs > a { flex: 0 0 auto; }
/* Keep the dismiss button outside the link and release its space when dismissed. */
.section-tabs > a:has(+ .tab-notice:not(:empty)) { padding-inline-end: 40px; }
.section-tabs > a:has(+ .tab-notice:last-child) { border-start-end-radius: 22px; border-end-end-radius: 22px; }
.tab-notice { position: relative; display: grid; width: 32px; margin-inline: -40px 4px; place-items: center; }
.tab-notice:empty { display: none; }
/* 导航是粉的（和侧栏同一个选中色），页内切换才是酒红。两排叠在一起也分得清层级。 */
.section-tabs > a[aria-current='page'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.section-badge { min-width: 22px; padding: 0 6px; border-radius: 11px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-size: .8125rem; font-weight: 700; text-align: center; }
@media (max-width: 960px) { .section-tabs { max-width: calc(100% + 28px); margin-inline: -14px; padding-inline: 14px; } }
@media (min-width: 961px) { .section-tabs.mobile-only { display: none; } }
.tab-select { display: none; }
@media (max-width: 640px) {
  .tab-select { display: block; margin-bottom: var(--ritel-gap); }
  .section-tabs.has-select { display: none; }
}
</style>
