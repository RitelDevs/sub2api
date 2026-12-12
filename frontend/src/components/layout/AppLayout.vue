<template>
  <MaterialConsoleLayout v-if="appearance" :direction="appearance" :show-page-title="showPageTitle" :skip-label="skipLabel">
    <template v-if="$slots.activity" #activity><slot name="activity" /></template>
    <slot />
  </MaterialConsoleLayout>
  <div v-else class="ritel-app" :class="{ 'wide-layout': wide }">
    <a href="#console-main" class="console-skip" @click.prevent="focusMain">{{ skipLabel }}</a>
    <ConsoleTopBar />
    <main id="console-main" ref="mainRef" class="ritel-main" tabindex="-1">
      <ConsolePageTitle v-if="showPageTitle" />
      <slot />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { provideConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import ConsoleTopBar from './ConsoleTopBar.vue'
import ConsolePageTitle from './ConsolePageTitle.vue'
import MaterialConsoleLayout from './MaterialConsoleLayout.vue'
import { consoleAppearanceKey, useConsoleDirection, type ConsoleDirection } from '@/design/console/appearance'

const props = withDefaults(defineProps<{ wide?: boolean; showPageTitle?: boolean; appearance?: ConsoleDirection }>(), { showPageTitle: true })
const route = useRoute()
const { locale } = useI18n()
const mainRef = ref<HTMLElement | null>(null)

const consoleNav = provideConsoleNav({ deferMenu: true })
const preferred = useConsoleDirection(route)
const appearance = computed(() => props.appearance ?? (consoleNav.workspace.value === 'personal' && preferred.value === 'prism' ? 'prism' : undefined))
provide(consoleAppearanceKey, appearance)

const skipLabel = computed(() => consoleShellCopy(locale.value).skip)

function focusMain() { (mainRef.value ?? document.getElementById('console-main'))?.focus({ preventScroll: true }) }
watch(() => route.path, async () => { await nextTick(); focusMain() })

</script>

<style scoped>
@media (max-width: 900px) {
  .ritel-app { --console-header-height: 104px; --console-bottom-nav-height: 0px; }
  .ritel-main { padding-bottom: max(28px, env(safe-area-inset-bottom)); }
}
.wide-layout { --console-content-width: 100%; }
</style>
