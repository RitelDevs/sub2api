<script setup lang="ts">
import { computed, nextTick, useId, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AccountTableActions from '@/components/admin/account/AccountTableActions.vue'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import { intervals, syncTypes, type RefreshDisplay } from './useAccountRefresh'

export type AccountTool = 'sync' | 'import' | 'export' | 'rules' | 'tls' | 'pools'
defineProps<{ loading: boolean; selectedCount: number; refresh: RefreshDisplay }>()
const emit = defineEmits<{
  reload: []
  create: []
  tool: [tool: AccountTool]
  enabled: [value: boolean]
  interval: [seconds: RefreshDisplay['seconds']]
  sync: [type: typeof syncTypes[number], enabled: boolean]
  'menu-state': [open: boolean]
}>()
const { t } = useI18n()
const auth = useAuthStore()
const id = useId()
const notice = NEW_FEATURE_NOTICES.accountAutoRefreshUpstreamModels
const intervalOptions = computed(() => intervals.map(value => ({ value, label: t(`admin.accounts.refreshInterval${value}s`) })))
const { trigger, panel, open, position, toggle, onKeydown, close } = useFloatingMenu({ width: 340, height: 340 })
const tools = useFloatingMenu({ width: 300, height: 420, teleported: true })
const { trigger: toolsButton, panel: toolsPanel, open: toolsOpen, position: toolsPosition } = tools
watch(() => open.value || toolsOpen.value, value => emit('menu-state', value))
// The panel also contains a router link. Include it in the arrow-key order.
async function navigateTools(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return
  const arrows = ['ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!arrows.includes(event.key)) return tools.onKeydown(event)
  event.preventDefault()
  event.stopPropagation()
  if (!toolsOpen.value) {
    toolsOpen.value = true
    await nextTick()
  }
  const items = Array.from(toolsPanel.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? [])
  const index = items.indexOf(event.target as HTMLElement)
  const reverse = event.key === 'ArrowUp' || event.key === 'End'
  const next = index < 0 || event.key === 'Home' || event.key === 'End'
    ? reverse ? items.length - 1 : 0
    : (index + (reverse ? -1 : 1) + items.length) % items.length
  items[next]?.focus()
}
function choose(tool: AccountTool) {
  tools.closeAndFocus()
  emit('tool', tool)
}
function leaveSettings(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !(event.currentTarget as HTMLElement).contains(event.relatedTarget)) close()
}
</script>

<template>
  <AccountTableActions :loading="loading" @refresh="emit('reload')" @create="emit('create')">
    <template #after>
      <div class="relative" data-testid="account-auto-refresh" @focusout="leaveSettings">
        <button ref="trigger" type="button" class="btn" :class="refresh.enabled ? 'btn-tonal' : 'btn-secondary btn-icon'"
          :title="t('admin.accounts.autoRefresh')" :aria-controls="open ? id : undefined" :aria-expanded="open"
          :aria-label="refresh.enabled ? t('admin.accounts.autoRefreshCountdown', { seconds: refresh.countdown }) : t('admin.accounts.autoRefresh')"
          @click="toggle" @keydown="onKeydown">
          <Icon name="clock" size="md" />
          <span v-if="refresh.enabled" class="tabular-nums" aria-hidden="true">{{ refresh.countdown }}s</span>
        </button>
        <div v-if="open" :id="id" ref="panel" data-testid="auto-refresh-menu" :style="position" class="toolbar-menu"
          role="group" :aria-label="t('admin.accounts.autoRefresh')" @keydown.esc="onKeydown">
          <label class="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3">
            <span>{{ t('admin.accounts.enableAutoRefresh') }}</span>
            <Toggle :model-value="refresh.enabled" :aria-label="t('admin.accounts.enableAutoRefresh')" @update:model-value="emit('enabled', $event)" />
          </label>
          <SegmentedControl class="intervals" :label="t('admin.accounts.autoRefresh')" :model-value="refresh.seconds"
            :options="intervalOptions" @update:model-value="emit('interval', $event)" />
          <fieldset v-if="auth.isAdmin" class="mt-3 min-w-0 px-3">
            <legend class="flex items-center gap-2 text-sm font-semibold">
              {{ t('admin.accounts.autoRefreshUpstreamModels') }}
              <NewFeatureBadge :notice-id="notice" :user-id="auth.user?.id" />
            </legend>
            <div class="choice-list">
              <label v-for="type in syncTypes" :key="type" class="flex min-h-11 items-center gap-2">
                <input type="checkbox" :data-testid="`auto-refresh-upstream-models-${type}`" :checked="refresh.sync[type]"
                  @change="emit('sync', type, ($event.target as HTMLInputElement).checked)" />
                {{ t(`admin.accounts.autoRefreshUpstreamModelsAccountTypes.${type}`) }}
              </label>
            </div>
            <p class="mb-2 text-xs text-ink-muted">{{ t('admin.accounts.autoRefreshUpstreamModelsHint') }}</p>
            <p v-if="refresh.summary" class="pb-2 text-sm" role="status">
              {{ t('admin.accounts.autoRefreshUpstreamModelsResult', { ...refresh.summary }) }}
            </p>
          </fieldset>
        </div>
        <NewFeatureBadge v-if="auth.isAdmin" class="!absolute -right-2 -top-2" :notice-id="notice" :user-id="auth.user?.id" />
      </div>
      <button ref="toolsButton" type="button" class="btn btn-secondary btn-icon" data-testid="account-tools"
        :title="t('admin.accounts.moreActions')" :aria-label="t('admin.accounts.moreActions')" :aria-expanded="toolsOpen"
        :aria-controls="toolsOpen ? `${id}-tools` : undefined" @click="tools.toggle" @keydown="navigateTools">
        <Icon name="more" size="md" />
      </button>
      <Teleport to="body">
        <div v-if="toolsOpen" :id="`${id}-tools`" ref="toolsPanel" class="toolbar-menu" :style="toolsPosition"
          role="group" :aria-label="t('admin.accounts.moreActions')" @keydown="navigateTools">
          <p class="toolbar-menu-label">{{ t('admin.accounts.dataActions') }}</p>
          <button type="button" class="dropdown-item" @click="choose('import')"><Icon name="upload" size="sm" />{{ t('admin.accounts.dataImport') }}</button>
          <button type="button" class="dropdown-item" @click="choose('export')">
            <Icon name="download" size="sm" />{{ t(selectedCount ? 'admin.accounts.dataExportSelected' : 'admin.accounts.dataExport') }}
            <span v-if="selectedCount" class="badge badge-primary ml-auto">{{ selectedCount }}</span>
          </button>
          <button v-if="auth.isAdmin" type="button" class="dropdown-item" @click="choose('sync')"><Icon name="sync" size="sm" />{{ t('admin.accounts.syncFromCrs') }}</button>
          <p class="toolbar-menu-label">{{ t('admin.accounts.toolActions') }}</p>
          <template v-if="auth.isAdmin">
            <button type="button" class="dropdown-item" @click="choose('rules')"><Icon name="shield" size="sm" />{{ t('admin.errorPassthrough.title') }}</button>
            <button type="button" class="dropdown-item" @click="choose('tls')"><Icon name="lock" size="sm" />{{ t('admin.tlsFingerprintProfiles.title') }}</button>
            <button type="button" class="dropdown-item" data-testid="open-upstream-pools" @click="choose('pools')">
              <Icon name="database" size="sm" />{{ t('upstreamPools.upstreamAccountsAndSharedConcurrency') }}
            </button>
          </template>
          <RouterLink to="/admin/upstream-channels" class="dropdown-item" data-testid="manage-upstream-channels" @click="tools.close">
            <Icon name="server" size="sm" />{{ t('upstreamEntities.manage') }}
          </RouterLink>
        </div>
      </Teleport>
    </template>
  </AccountTableActions>
</template>

<style scoped>
.toolbar-menu { @apply fixed z-50 overflow-y-auto overscroll-contain rounded-[26px] bg-surface-2 p-2; box-shadow: var(--ritel-lift); }
.toolbar-menu-label { @apply px-4 pb-1 pt-3 text-xs font-semibold text-ink-muted; }
.dropdown-item { min-height: 44px; white-space: normal; overflow-wrap: anywhere; }
.intervals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); width: 100%; }
.intervals :deep(button) { min-height: 44px; padding-inline: 2px; white-space: normal; }
@media (max-width: 370px) {
  .intervals { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
