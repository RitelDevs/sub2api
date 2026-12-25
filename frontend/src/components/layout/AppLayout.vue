<template>
  <div class="console-shell">
    <a href="#console-main" class="console-skip" @click.prevent="focusMain">{{ copy.skip }}</a>
    <ConsoleRail class="console-rail" />
    <main id="console-main" ref="mainRef" class="ritel-main" tabindex="-1">
      <ConsoleHeader :title="title ?? pageTitle" :show-title="showPageTitle"><template v-if="$slots.actions" #actions><slot name="actions" /></template></ConsoleHeader>
      <ConsoleSectionTabs />
      <slot />
    </main>
    <ConsoleMobileNav class="console-mobile-nav" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { provideConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import ConsoleRail from './ConsoleRail.vue'
import ConsoleHeader from './ConsoleHeader.vue'
import ConsoleSectionTabs from './ConsoleSectionTabs.vue'
import ConsoleMobileNav from './ConsoleMobileNav.vue'

/** `actions` 里放本页的主要操作，它们和标题在同一行。 */
withDefaults(defineProps<{ title?: string; showPageTitle?: boolean }>(), { showPageTitle: true })
const { pageTitle } = provideConsoleNav()
const route = useRoute()
const { locale } = useI18n()
const copy = computed(() => consoleShellCopy(locale.value))
const mainRef = ref<HTMLElement | null>(null)

function focusMain() { mainRef.value?.focus({ preventScroll: true }) }
watch(() => route.path, async () => { await nextTick(); focusMain() })
</script>

<style scoped>
.console-shell { display: grid; min-height: 100dvh; max-width: 1560px; grid-template-columns: 236px minmax(0, 1fr); gap: 22px; margin: 0 auto; padding: 18px 22px 28px 18px; }
.console-rail { position: sticky; z-index: 40; top: 18px; align-self: start; max-height: calc(100dvh - 36px); }
.console-mobile-nav { display: none; }
.console-skip { position: fixed; z-index: 1000; top: -100px; left: 16px; padding: 12px 24px; border-radius: 24px; background: var(--ritel-primary); color: var(--ritel-on-primary); font-weight: 600; }
.console-skip:focus { top: 16px; }
@media (max-width: 960px) {
  .console-shell { grid-template-columns: minmax(0, 1fr); padding: 14px 14px calc(104px + env(safe-area-inset-bottom)); }
  .console-rail { display: none; }
  .console-mobile-nav { display: block; }
}
</style>
