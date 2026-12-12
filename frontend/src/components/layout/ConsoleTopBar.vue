<template>
  <header class="console-top-bar">
    <div class="console-top-bar-inner">
      <router-link :to="homePath" class="console-wordmark" :aria-label="siteName" @click="handleNavigate(homePath)">
        <RitelLockup :name="siteName" :logo="siteLogo" />
      </router-link>
      <ConsoleWorkspaceMenu />
      <div class="console-top-bar-right">
        <ConsoleUtilities>
          <template v-if="workspace === 'personal'" #account><ConsoleAppearanceEntry class="dropdown-item" /></template>
        </ConsoleUtilities>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '@/stores'
import RitelLockup from '@/design/console/RitelLockup.vue'
import { BRAND_LOGO, BRAND_NAME } from '@/utils/branding'
import { sanitizeUrl } from '@/utils/url'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import ConsoleUtilities from './ConsoleUtilities.vue'
import ConsoleAppearanceEntry from './ConsoleAppearanceEntry.vue'
import ConsoleWorkspaceMenu from './ConsoleWorkspaceMenu.vue'

const app = useAppStore()
const { workspace, homePath, handleNavigate } = useConsoleNav()
const siteName = computed(() => app.siteName || BRAND_NAME)
const siteLogo = computed(() => sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }) || BRAND_LOGO)
</script>

<style scoped>
.console-top-bar {
  position: sticky;
  z-index: 50;
  top: 0;
  background: var(--ritel-bg);
  border-bottom: 1px solid var(--ritel-border);
}
.console-top-bar-inner {
  position: relative;
  display: grid;
  grid-template-columns: 162px minmax(0, 1fr) auto;
  grid-template-areas: 'brand nav tools';
  align-items: center;
  gap: 12px;
  min-height: 60px;
  width: calc(100% - 48px);
  max-width: var(--console-content-width, 1296px);
  margin-inline: auto;
}
.console-wordmark { grid-area: brand; display: flex; align-items: center; min-width: 0; max-width: 162px; color: var(--ritel-fg); }
.console-top-bar-right { grid-area: tools; display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
@media (max-width: 1000px) {
  .console-top-bar-inner {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'brand tools' 'nav nav';
    gap: 2px;
    width: calc(100% - 24px);
    padding-block: max(4px, env(safe-area-inset-top)) 6px;
  }
  .console-wordmark { max-width: 124px; }
}
@media (max-width: 360px) { .console-wordmark { max-width: 110px; } }
</style>
