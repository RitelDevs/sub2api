<template>
  <span v-if="hasConnect && !canStart" class="inline-flex items-center gap-1 text-sm text-ink-muted" data-setup-unavailable :title="statusLabel">
    <Icon :name="checking ? 'clock' : 'lock'" size="sm" aria-hidden="true" />
    <span :class="{ 'sr-only': compactStatus && !eligible.length }">{{ statusLabel }}</span>
  </span>
  <button v-else-if="canStart" type="button" class="btn btn-sm btn-icon model-setup" :class="tonal ? 'btn-tonal' : 'btn-ghost'"
    :aria-label="label" :title="label" aria-haspopup="dialog" @click.stop="start"
  ><Icon name="link" size="md" aria-hidden="true" /></button>
  <BaseDialog v-if="open && canStart" show :title="text('setup')" close-on-click-outside @close="open = false">
    <div class="grid min-w-0 grid-cols-1 gap-4 [overflow-wrap:anywhere]">
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-surface-2 px-4 py-3">
        <code class="min-w-0 font-semibold">{{ name }}</code>
        <ModelCopyButton :name="name" />
      </div>
      <fieldset class="min-w-0">
        <legend class="mb-2 font-semibold">{{ t('modelPlaza.filters.groupLabel') }}</legend>
        <ul class="segmented">
          <li v-for="{ group, allowed } in choices" :key="group.id" :data-selected="selected?.id === group.id">
            <label class="flex min-h-12 flex-wrap items-center gap-2 px-4 py-3" :class="allowed ? 'cursor-pointer' : 'text-ink-muted'">
              <input v-if="choices.length > 1 || !selected" v-model="chosen" type="radio" :name="field" :value="group.id" :disabled="!allowed" />
              <span class="min-w-0 flex-auto font-semibold">{{ group.name }}</span>
              <StatusBadge v-if="allowed && group.is_exclusive" status="exclusive" tone="violet" :label="t('modelPlaza.badges.exclusive')" />
              <StatusBadge v-if="allowed && group.subscription_type === 'subscription'" status="subscription" tone="info" :label="t('modelPlaza.badges.subscription')" />
              <span v-if="!allowed" class="text-sm">{{ text('noAccess') }}</span>
            </label>
          </li>
        </ul>
      </fieldset>
      <p v-if="!auth.isAuthenticated" class="text-sm text-ink-muted">{{ text('signIn') }}</p>
    </div>
    <template #footer>
      <RouterLink v-if="hints && auth.isAuthenticated && hasKeys" data-setup-create class="btn btn-secondary"
        :to="createKeyLocation(hints)"
      >{{ text('createKey') }}</RouterLink>
      <RouterLink v-if="hints" data-setup-connect class="btn btn-primary" :to="destination">
        {{ auth.isAuthenticated ? text('useKey', { client: clientName(hints.client) }) : text('login') }}
      </RouterLink>
      <span v-else role="status" class="text-sm text-ink-muted">{{ text('chooseGroup') }}</span>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserAvailableGroup } from '@/api/channels'
import BaseDialog from '@/components/common/BaseDialog.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { CONNECT_CLIENTS, clientName, quickClient, readSetupId, readModelHint, type ConnectClient } from '@/data/connectHub'
import { createKeyLocation, setupQuery } from '@/features/user-keys/setupNavigation'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { useAuthStore } from '@/stores/auth'
import ModelCopyButton from './ModelCopyButton.vue'
import { usePlazaGroupAccess } from './plazaAccess'
import { useModelText } from './useModelText'

type SetupGroup = Pick<UserAvailableGroup, 'id' | 'name' | 'is_exclusive' | 'subscription_type' | 'platform'>
const props = defineProps<{
  name: string
  platform: string
  groups: SetupGroup[]
  preferredId?: number
  tonal?: boolean
  compactStatus?: boolean
}>()
const auth = useAuthStore()
// Both actions end at /connect. Only the standalone plaza lacks a console provider.
const hasConnect = useConsoleDestination('/connect', true)
const hasKeys = useConsoleDestination('/keys', true)
const { t } = useI18n()
const text = useModelText()
const label = computed(() => props.groups.length === 1
  ? text('connectGroup', { model: props.name, group: props.groups[0].name })
  : text('connectModel', { model: props.name }))
const available = usePlazaGroupAccess()
const field = useId()
const open = ref(false)
const chosen = ref<number>()
const model = computed(() => readModelHint(props.name))
// Channel rows already come from /channels/available. The plaza separately
// confirms bindable groups. Never treat a pending/failed lookup as permission.
const checking = computed(() => auth.isAuthenticated && available !== null && available.value === null)
const statusLabel = computed(() => text(checking.value ? 'checking' : 'noAccess'))
const choices = computed(() => props.groups.map(group => ({
  group,
  allowed: readSetupId(String(group.id)) === group.id && !checking.value &&
    (available?.value?.has(group.id) ?? (auth.isAuthenticated || !group.is_exclusive))
})))
const eligible = computed(() => choices.value.filter(item => item.allowed).map(item => item.group))
const canStart = computed(() => hasConnect.value && !!model.value && eligible.value.length > 0)
const selected = computed(() => eligible.value.find(group => group.id === chosen.value))
function start() {
  // Never substitute another quote for a displayed or explicitly chosen group.
  const preferred = props.preferredId ?? eligible.value[0]?.id
  chosen.value = eligible.value.find(group => group.id === preferred)?.id
  open.value = canStart.value
}
watch(canStart, allowed => {
  if (!allowed) open.value = false
})
watch(selected, group => {
  if (!group) chosen.value = undefined
})

function preferredClient(platform: string, group: SetupGroup): ConnectClient {
  const direct = quickClient(platform)
  const brand = platform === 'deepseek' ? 'dsh' : platform === 'minimax' ? 'mcode' : platform === 'antigravity' ? 'agy' : platform
  const fallback = quickClient(group.platform)
  return CONNECT_CLIENTS.find(id => id === (direct ?? brand)) ?? CONNECT_CLIENTS.find(id => id === fallback) ?? 'codex'
}
const hints = computed(() => {
  const group = selected.value
  if (!group || !model.value) return undefined
  return { client: preferredClient(props.platform, group), groupId: group.id, model: model.value }
})
const destination = computed(() => {
  if (!hints.value) return '/model-plaza'
  const query = setupQuery(hints.value)
  if (auth.isAuthenticated) return { path: '/connect', query }
  // Encode the inner query separately so '+' and '/' survive the login redirect.
  return { path: '/login', query: { redirect: `/connect?${new URLSearchParams(query)}` } }
})
</script>

<style scoped>
.model-setup { position: relative; flex: none; padding: 0; }
[data-setup-connect] { max-width: 100%; white-space: normal; text-align: center; }
</style>
