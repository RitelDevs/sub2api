<template>
  <div>
    <nav class="dock" :aria-label="navText.navigation">
      <router-link v-for="section in docked" :key="section.key" :to="section.path" class="dock-item" :aria-label="section.label" :data-on="!open && activeLocation?.section.key === section.key" :aria-current="activeLocation?.section.key === section.key ? 'page' : undefined" @click="handleNavigate(section.path)">
        <Icon :name="consoleSectionIcon(section.key)" size="lg" :stroke-width="2" aria-hidden="true" /><span>{{ section.label }}</span>
        <i v-if="sectionBadge(section)" class="dock-dot" :aria-label="copy.unread(sectionBadge(section))" />
      </router-link>
      <button type="button" class="dock-item" :data-on="open || activeIsHidden" :aria-expanded="open" aria-haspopup="dialog" @click="open = true">
        <Icon name="menu" size="lg" :stroke-width="2" aria-hidden="true" /><span>{{ navText.sections.more }}</span>
      </button>
    </nav>
    <BaseDialog :show="open" :title="navText.sections.more" placement="right" close-on-click-outside @close="open = false">
      <div class="sheet">
        <SegmentedControl v-if="workspaceOptions.length > 1" :model-value="workspace" :options="workspaceOptions" :label="navText.workspace" @update:model-value="switchWorkspace" />
        <ConsoleAccount />
        <CustomerSidebarSummary
          v-if="open && customerSummaryUserId != null"
          :key="customerSummaryUserId"
          :show-purchase="canPurchase && app.cachedPublicSettings?.payment_balance_disabled !== true"
          @navigate="handleNavigate"
        />
        <ConsoleNavLinks secondary-only />
      </div>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { primarySections, sectionBadge } from '@/navigation/consoleNavigation'
import { consoleSectionIcon } from '@/navigation/consoleSectionIcon'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import ConsoleAccount from './ConsoleAccount.vue'
import ConsoleNavLinks from './ConsoleNavLinks.vue'
import CustomerSidebarSummary from './customer/CustomerSidebarSummary.vue'

const app = useAppStore()
const route = useRoute()
const { locale } = useI18n()
const {
  sections, activeLocation, workspace, workspaceOptions, navText, switchWorkspace, handleNavigate,
  customerSummaryUserId, canPurchase,
} = useConsoleNav()
const copy = computed(() => consoleShellCopy(locale.value))
const open = computed({ get: () => app.mobileOpen, set: value => app.setMobileOpen(value) })
const docked = computed(() => sections.value.filter(section => (primarySections[workspace.value] as readonly string[]).includes(section.key)).slice(0, 4))
const activeIsHidden = computed(() => Boolean(activeLocation.value) && !docked.value.some(section => section.key === activeLocation.value?.section.key))
watch(() => route.fullPath, () => { open.value = false })
</script>

<style scoped>
.dock { position: fixed; z-index: 45; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); left: 12px; display: flex; max-width: 520px; justify-content: space-around; gap: 2px; margin: 0 auto; padding: 8px; border-radius: 36px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); }
.dock-item { position: relative; display: flex; min-width: 0; min-height: 56px; flex: 1 1 0; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px 2px; border-radius: 28px; font-size: .8125rem; font-weight: 500; transition: background-color var(--ritel-duration-fx), flex-grow var(--ritel-move-def); }
.dock-item > span { overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
.dock-item[data-on='true'] { flex-grow: 1.3; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); font-weight: 650; }
.dock-dot { position: absolute; top: 6px; right: calc(50% - 20px); width: 10px; height: 10px; background: var(--ritel-dot); clip-path: var(--ritel-shape-clover); }
.sheet { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 14px; }
@media (max-width: 379px) {
  .dock { right: 8px; left: 8px; padding-inline: 5px; }
  .dock-item { min-width: 44px; flex-basis: auto; font-size: .75rem; }
  .dock-item[data-on='true'] { flex-grow: 1; }
}
</style>
