<template>
  <nav v-if="!secondaryOnly" class="nav-list" :aria-label="navText.navigation">
    <router-link v-for="section in primary" :key="section.key" :to="section.path" class="nav-item" v-bind="current(section)" @click="handleNavigate(section.path)">
      <Icon :name="consoleSectionIcon(section.key)" :stroke-width="2" aria-hidden="true" class="nav-icon" />
      <span class="nav-label">{{ section.label }}</span>
      <span v-if="sectionBadge(section)" class="nav-badge" :aria-label="copy.unread(sectionBadge(section))">{{ formatNavBadge(sectionBadge(section)) }}</span>
    </router-link>
  </nav>
  <hr v-if="!secondaryOnly && secondary.length" class="nav-rule" />
  <nav v-if="secondary.length || extras.length" class="nav-list is-secondary" :aria-label="navText.sections.more">
    <router-link v-for="section in secondary" :key="section.key" :to="section.path" class="nav-item" v-bind="current(section)" @click="handleNavigate(section.path)">
      <Icon :name="consoleSectionIcon(section.key)" :stroke-width="2" aria-hidden="true" class="nav-icon" />
      <span class="nav-label">{{ section.label }}</span>
      <span v-if="sectionBadge(section)" class="nav-badge" :aria-label="copy.unread(sectionBadge(section))">{{ formatNavBadge(sectionBadge(section)) }}</span>
    </router-link>
    <a v-for="link in extras" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer" class="nav-item">
      <Icon :name="link.icon" :stroke-width="2" aria-hidden="true" class="nav-icon" />
      <span class="nav-label">{{ link.label }}</span>
    </a>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { primarySections, sectionBadge, visoraHref, type ConsoleSection } from '@/navigation/consoleNavigation'
import { consoleSectionIcon, type ConsoleIcon } from '@/navigation/consoleSectionIcon'
import { consoleShellCopy, formatNavBadge } from '@/utils/consoleShellUi'
import { sanitizeUrl } from '@/utils/url'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ secondaryOnly?: boolean }>()
const { locale } = useI18n()
const app = useAppStore()
const { sections, activeLocation, workspace, navText, handleNavigate } = useConsoleNav()
const copy = computed(() => consoleShellCopy(locale.value))
const visible = computed(() => sections.value.filter(section => !section.hidden))
const isPrimary = (section: ConsoleSection) => (primarySections[workspace.value] as readonly string[]).includes(section.key)
const primary = computed(() => visible.value.filter(isPrimary))
const secondary = computed(() => visible.value.filter(section => !isPrimary(section)))
const extras = computed(() => {
  if (workspace.value !== 'personal') return []
  const guide = sanitizeUrl(app.docUrl || '')
  const links: { href: string; label: string; icon: ConsoleIcon }[] = [{ href: visoraHref, label: 'Visora', icon: 'image' }]
  if (guide) links.push({ href: guide, label: copy.value.guide, icon: 'book' })
  return links
})
function current(section: ConsoleSection) {
  const active = activeLocation.value?.section.key === section.key
  return { 'data-on': active, 'aria-current': active ? 'page' as const : undefined }
}
</script>

<style scoped>
.nav-list { display: flex; flex-direction: column; gap: 4px; }
.nav-list.is-secondary { gap: 2px; }
.nav-rule { height: 1px; margin: 14px 12px; border: 0; background: var(--ritel-line); }
.nav-item { position: relative; display: flex; min-height: 52px; align-items: center; gap: 14px; padding: 0 20px; border-radius: 26px; font-weight: 500; white-space: nowrap; transition: background-color var(--ritel-duration-fx), padding var(--ritel-move-def); }
.is-secondary .nav-item { min-height: 46px; border-radius: 23px; }
.nav-icon { width: 22px; height: 22px; flex: none; }
.nav-label { overflow: hidden; flex: 1; text-overflow: ellipsis; }
.nav-item::after { content: ''; width: 12px; height: 12px; flex: none; background: var(--ritel-dot); clip-path: var(--ritel-shape-circle); transform: scale(0); transition: transform var(--ritel-move-fast), clip-path .5s; }
.nav-item[data-on='true'] { padding-left: 24px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); font-weight: 650; }
.nav-item[data-on='true']::after { clip-path: var(--ritel-shape-clover); transform: scale(1) rotate(45deg); }
/* 有角标时不再放圆点，名称才放得下。 */
.nav-item:has(.nav-badge)::after { display: none; }
.nav-badge { min-width: 24px; padding: 1px 7px; border-radius: 12px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-size: .8125rem; font-weight: 700; text-align: center; }
@media (hover: hover) { .nav-item:not([data-on='true']):hover { background: var(--ritel-surface-3); } }
</style>
