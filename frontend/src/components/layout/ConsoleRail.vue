<template>
  <aside class="rail">
    <router-link :to="homePath" class="rail-logo" @click="handleNavigate(homePath)"><BrandLogo mark="api" :height="42" /></router-link>
    <SegmentedControl v-if="workspaceOptions.length > 1" class="rail-workspace" :model-value="workspace" :options="workspaceOptions" :label="navText.workspace" @update:model-value="switchWorkspace" />
    <router-link v-if="canCreateKey" :to="{ path: '/keys', query: { create: '1' } }" class="rail-create" @click="handleNavigate('/keys')">
      <Icon name="plus" :stroke-width="2.4" aria-hidden="true" class="h-[22px] w-[22px]" />{{ copy.newKey }}
    </router-link>
    <div class="rail-scroll"><ConsoleNavLinks /></div>
    <ConsoleAccount />
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import ConsoleAccount from './ConsoleAccount.vue'
import ConsoleNavLinks from './ConsoleNavLinks.vue'

const { locale } = useI18n()
const { homePath, workspace, workspaceOptions, navText, sections, switchWorkspace, handleNavigate } = useConsoleNav()
const copy = computed(() => consoleShellCopy(locale.value))
const canCreateKey = computed(() => workspace.value === 'personal' && sections.value.some(section => section.tabs.some(tab => tab.path === '/keys')))
</script>

<style scoped>
.rail { display: flex; min-height: 0; flex-direction: column; gap: 14px; padding: 24px 14px 14px; border-radius: 36px; background: var(--ritel-surface-1); }
.rail-logo { display: block; width: 184px; padding: 0 0 4px 12px; box-sizing: content-box; }
.rail-workspace { width: 100%; flex: none; }
.rail-workspace :deep(button[role='radio']) { flex: 1 1 auto; padding-inline: 8px; font-size: .9375rem; }
.rail-create { display: flex; min-height: 60px; flex: none; align-items: center; gap: 10px; padding: 0 20px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-weight: 600; transition: border-radius var(--ritel-move-fast), filter var(--ritel-duration-fx); }
.rail-create:active { border-radius: 12px; }
.rail-scroll { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; border-radius: 26px; scrollbar-width: none; }
.rail-scroll::-webkit-scrollbar { display: none; }
@media (hover: hover) { .rail-create:hover { filter: brightness(1.03) saturate(1.1); } }
</style>
