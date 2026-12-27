<template>
  <nav ref="list" class="nav-list" :class="{ 'is-personal': personal }" :aria-label="secondaryOnly ? navText.sections.more : navText.navigation">
    <component :is="group.collapsible ? 'details' : 'div'" v-for="group in groups" :key="group.key" :open="group.open" class="nav-group">
      <summary v-if="group.collapsible" class="nav-more"><Icon name="grid" class="nav-icon" aria-hidden="true" />{{ navText.sections.more }}</summary>
      <div v-for="entry in group.items" :key="entry.path" class="nav-row" :class="{ 'is-secondary': !entry.primary }">
        <router-link :to="entry.path" class="nav-item" :data-on="entry.active" :aria-current="entry.active ? 'page' : undefined" @click="handleNavigate(entry.path)">
          <Icon :name="entry.icon" :stroke-width="2" aria-hidden="true" class="nav-icon" />
          <span class="nav-label">{{ entry.label }}</span>
          <span v-if="entry.count" class="nav-badge" :aria-label="copy.unread(entry.count)">{{ formatNavBadge(entry.count) }}</span>
        </router-link>
        <NewFeatureBadge v-if="entry.noticeId" :notice-id="entry.noticeId" :user-id="auth.user?.id" />
        <router-link v-if="entry.shortcut" :to="entry.shortcut.to" class="btn btn-icon btn-ghost nav-shortcut" :class="{ 'rail-create': entry.path === '/keys' }"
          :title="entry.shortcut.label" :aria-label="entry.shortcut.label" @click="handleNavigate(entry.path)">
          <Icon name="plus" aria-hidden="true" />
        </router-link>
      </div>
      <a v-for="link in group.extras" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer" class="nav-item is-external">
        <Icon :name="link.icon" :stroke-width="2" aria-hidden="true" class="nav-icon" />
        <span class="nav-label">{{ link.label }}</span>
        <Icon name="externalLink" size="sm" aria-hidden="true" />
      </a>
    </component>
  </nav>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore } from '@/stores'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { primarySections, sectionBadge, visoraHref, type ConsoleSection } from '@/navigation/consoleNavigation'
import { consoleSectionIcon, type ConsoleIcon } from '@/navigation/consoleSectionIcon'
import { consoleShellCopy, formatNavBadge } from '@/utils/consoleShellUi'
import { sanitizeUrl } from '@/utils/url'
import Icon from '@/components/icons/Icon.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'

const props = defineProps<{ secondaryOnly?: boolean }>()
const { locale } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const { sections, activeLocation, workspace, navText, handleNavigate } = useConsoleNav()
const copy = computed(() => consoleShellCopy(locale.value))
const visible = computed(() => sections.value.filter(section => !section.hidden))
const isPrimary = (section: ConsoleSection) => (primarySections[workspace.value] as readonly string[]).includes(section.key)
const personal = computed(() => workspace.value === 'personal')
// The rail can expose individual tasks that share one mobile destination.
const links = computed(() => visible.value.flatMap(section => {
  const primary = isPrimary(section)
  if (props.secondaryOnly && primary) return []
  const split = personal.value && (section.key === 'keys' || section.key === 'usage')
  return (split ? section.tabs : [section]).map(link => {
    const active = split ? activeLocation.value?.tab.path === link.path : activeLocation.value?.section.key === section.key
    const purchase = personal.value && section.key === 'billing' && section.tabs.find(tab => tab.path === '/purchase')
    const shortcut = split && link.path === '/keys' ? { to: { path: '/keys', query: { create: '1' } }, label: copy.value.newKey }
      : purchase && link.path !== purchase.path ? { to: purchase.path, label: purchase.label } : undefined
    const icon: ConsoleIcon = split && link.path === '/keys' ? 'key'
      : split && link.path === '/usage?view=records' ? 'document' : consoleSectionIcon(section.key)
    const tucked = personal.value && !props.secondaryOnly && ['rewards', 'integrations', 'extensions'].includes(section.key)
    // Single destinations and split desktop links have no visible section tabs.
    const noticeId = 'item' in link ? link.item.noticeId : section.tabs.length === 1 ? section.tabs[0]?.item.noticeId : undefined
    return { path: link.path, label: link.label, primary, active, icon, shortcut, tucked, noticeId, count: sectionBadge(section) }
  })
}))
const extras = computed(() => {
  if (workspace.value !== 'personal' || !visible.value.length) return []
  const guide = sanitizeUrl(app.docUrl || '')
  const links: { href: string; label: string; icon: ConsoleIcon }[] = [{ href: visoraHref, label: 'Visora', icon: 'image' }]
  if (guide) links.push({ href: guide, label: copy.value.guide, icon: 'book' })
  return links
})
const groups = computed(() => {
  const tucked = links.value.filter(link => link.tucked)
  const direct = { key: 'direct', collapsible: false, open: undefined, items: links.value.filter(link => !link.tucked), extras: tucked.length ? [] : extras.value }
  if (!tucked.length) return [direct]
  return [direct, { key: 'tools', collapsible: true, open: tucked.some(link => link.active), items: tucked, extras: extras.value }]
})

// Selecting the current result in search does not change the route or re-render <details>.
const list = ref<HTMLElement>()
const stop = useRouter().afterEach?.((to, from) => {
  if (to.fullPath !== from.fullPath) return
  const group = list.value?.querySelector<HTMLDetailsElement>('details:has([aria-current="page"])')
  if (group) group.open = true
})
if (stop) onScopeDispose(stop)
</script>

<style scoped>
.nav-list { display: flex; flex-direction: column; gap: 4px; }
.nav-group:not(details) { display: grid; gap: inherit; }
.nav-more { min-height: 46px; padding-inline: 16px; gap: 12px; border-radius: var(--ritel-radius-pill); font-weight: 500; }
.nav-more:hover { background: var(--ritel-surface-3); }
.nav-row { display: flex; align-items: center; }
.nav-row > .nav-item { flex: 1; min-width: 0; }
.nav-row:not(.is-secondary) + .is-secondary { margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--ritel-line); }
.nav-shortcut { flex: none; width: 44px; height: 44px; }
.is-personal { gap: 2px; }
.is-personal .nav-item { padding-inline: 16px; min-height: 46px; gap: 12px; }
.nav-row:has(.nav-shortcut) .nav-item::after, .is-personal .is-external::after { display: none; }
.is-personal .nav-row:has(.nav-shortcut) .nav-item { padding-right: 4px; }
.is-personal .is-external > svg:last-child { color: var(--ritel-text-muted); }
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
