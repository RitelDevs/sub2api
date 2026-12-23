<template>
  <header class="console-header">
    <HeaderNotice v-if="authStore.user" @open="bell?.openDetail($event)" />
    <AppHeading v-if="showTitle" variant="page" as="h1" class="console-title">{{ title }}</AppHeading>
    <div v-if="$slots.actions" class="console-actions"><slot name="actions" /></div>
    <div class="console-tools">
      <FeatureSearch :items="searchItems" @navigate="handleNavigate" />
      <AnnouncementBell v-if="authStore.user" ref="bell" />
      <router-link v-if="showConnect" to="/connect" class="btn btn-primary console-connect">{{ copy.connect }}</router-link>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
import { consoleShellCopy } from '@/utils/consoleShellUi'
import AppHeading from '@/components/common/AppHeading.vue'
import AnnouncementBell from '@/components/common/AnnouncementBell.vue'
import FeatureSearch from './FeatureSearch.vue'
import HeaderNotice from './HeaderNotice.vue'

defineProps<{ title: string; showTitle: boolean }>()
const slots = defineSlots<{ actions?: () => unknown }>()
const route = useRoute()
const bell = ref<InstanceType<typeof AnnouncementBell> | null>(null)
const { locale } = useI18n()
const authStore = useAuthStore()
const { searchItems, workspace, sections, handleNavigate } = useConsoleNav()
const copy = computed(() => consoleShellCopy(locale.value))
// 一页只留一个主按钮：页面有自己的操作时不再放“接入应用”。
const showConnect = computed(() => !slots.actions && workspace.value === 'personal' && !['/keys', '/connect', '/settings/mcp', '/settings/app-grants'].includes(route.path) && sections.value.some(section => section.key === 'keys'))
</script>

<style scoped>
.console-header { display: flex; min-height: 64px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; margin-bottom: 14px; }
.console-title { min-width: 0; flex: 1 1 auto; }
.console-actions, .console-tools { display: flex; min-width: 0; max-width: 100%; align-items: center; gap: 10px; }
.console-actions { flex-wrap: wrap; margin-left: auto; }
.console-actions:not(:has(> *)) { display: none; }
.console-tools { flex: none; margin-left: auto; }
.console-actions:has(> *) + .console-tools { margin-left: 0; }
/* 页面操作达到四个时，搜索收成图标，标题、操作和工具仍在一行。 */
.console-header:has(.console-actions > :nth-child(4)) :deep(.search-trigger) { min-width: 48px; width: 48px; justify-content: center; padding: 0; }
.console-header:has(.console-actions > :nth-child(4)) :deep(.search-trigger :is(span, kbd)) { display: none; }
/* 英文标题和按钮更长，有页面操作时搜索一律收成图标。 */
@media (max-width: 1600px) {
  .console-header:lang(en):has(.console-actions > *) :deep(.search-trigger) { min-width: 48px; width: 48px; justify-content: center; padding: 0; }
  .console-header:lang(en):has(.console-actions > *) :deep(.search-trigger :is(span, kbd)) { display: none; }
}
@media (max-width: 1240px) {
  .console-header { gap: 10px 14px; }
  .console-title { flex-basis: 0; }
  .console-actions { order: 1; flex-basis: 100%; gap: 8px; }
  .console-actions:has(> *) + .console-tools { margin-left: auto; }
  .console-actions > :deep(*) { max-width: 100%; }
}
@media (max-width: 480px) {
  .console-header { column-gap: 8px; }
  .console-tools { gap: 6px; }
  .console-actions :deep(.btn:not(.btn-icon)) { padding-inline: 14px; }
}
@media (max-width: 960px) {
  .console-header { min-height: 56px; padding-inline: 6px; }
  .console-connect { display: none; }
}
</style>
