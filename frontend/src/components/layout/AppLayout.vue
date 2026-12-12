<template>
  <MaterialConsoleLayout v-if="appearance" :direction="appearance" :show-page-title="showPageTitle" :skip-label="skipLabel">
    <template v-if="$slots.activity" #activity><slot name="activity" /></template>
    <slot />
  </MaterialConsoleLayout>
  <div v-else class="ritel-app" :class="{ 'has-tabs': hasTabs, 'wide-layout': wide }">
    <a href="#console-main" class="console-skip" :inert="appStore.mobileOpen ? true : undefined" @click.prevent="focusMain">{{ skipLabel }}</a>
    <AppSidebar />
    <ConsoleTopBar />
    <ConsoleSectionTabs :inert="appStore.mobileOpen ? true : undefined" />
    <main id="console-main" ref="mainRef" class="ritel-main" :inert="appStore.mobileOpen ? true : undefined" tabindex="-1">
      <ConsolePageTitle v-if="showPageTitle" />
      <slot />
    </main>
    <ConsoleBottomNav :inert="appStore.mobileOpen ? true : undefined" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { provideConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import AppSidebar from './AppSidebar.vue'
import ConsoleTopBar from './ConsoleTopBar.vue'
import ConsoleSectionTabs from './ConsoleSectionTabs.vue'
import ConsolePageTitle from './ConsolePageTitle.vue'
import ConsoleBottomNav from './ConsoleBottomNav.vue'
import { consoleAppearanceKey, useConsoleDirection, type ConsoleDirection } from '@/design/console/appearance'

const MaterialConsoleLayout = defineAsyncComponent(() => import('./MaterialConsoleLayout.vue'))
const props = withDefaults(defineProps<{ wide?: boolean; showPageTitle?: boolean; appearance?: ConsoleDirection }>(), { showPageTitle: true })
const route = useRoute()
const { locale } = useI18n()
const mainRef = ref<HTMLElement | null>(null)
const appStore = useAppStore()

const consoleNav = provideConsoleNav()
const preferred = useConsoleDirection(route)
const appearance = computed(() => props.appearance ?? (consoleNav.workspace.value === 'personal' && preferred.value === 'prism' ? 'prism' : undefined))
provide(consoleAppearanceKey, appearance)
const hasTabs = computed(() => (consoleNav.activeLocation.value?.section.tabs.length ?? 0) > 1)

const skipLabel = computed(() => consoleShellCopy(locale.value).skip)

function focusMain() { (mainRef.value ?? document.getElementById('console-main'))?.focus({ preventScroll: true }) }
watch(() => route.path, async () => { await nextTick(); focusMain() })

</script>

<style scoped>
@media (max-width: 767px) { .ritel-main { padding-bottom: calc(112px + env(safe-area-inset-bottom)) !important; } }
.wide-layout { --console-content-width: 100%; }
</style>
