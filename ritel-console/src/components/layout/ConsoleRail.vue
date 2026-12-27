<template>
  <aside class="rail">
    <router-link :to="homePath" class="rail-logo" @click="handleNavigate(homePath)"><BrandLogo mark="api" :height="42" /></router-link>
    <SegmentedControl v-if="workspaceOptions.length > 1" class="rail-workspace" :model-value="workspace" :options="workspaceOptions" :label="navText.workspace" @update:model-value="switchWorkspace" />
    <div class="rail-scroll"><ConsoleNavLinks /></div>
    <ConsoleAccount />
  </aside>
</template>

<script setup lang="ts">
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ConsoleAccount from './ConsoleAccount.vue'
import ConsoleNavLinks from './ConsoleNavLinks.vue'

const { homePath, workspace, workspaceOptions, navText, switchWorkspace, handleNavigate } = useConsoleNav()
</script>

<style scoped>
.rail { display: flex; min-height: 0; flex-direction: column; gap: 14px; padding: 24px 14px 14px; border-radius: 36px; background: var(--ritel-surface-1); }
.rail-logo { display: block; width: 184px; padding: 0 0 4px 12px; box-sizing: content-box; }
.rail-workspace { width: 100%; flex: none; }
.rail-workspace :deep(button[role='radio']) { flex: 1 1 auto; padding-inline: 8px; font-size: .9375rem; }
.rail-scroll { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; border-radius: 26px; scrollbar-width: none; }
.rail-scroll::-webkit-scrollbar { display: none; }
</style>
