<template>
  <AppLayout>
    <template #actions>
      <template v-if="authorized">
        <button type="button" class="btn btn-secondary kw-mode" @click="table = !table">
          <Icon :name="table ? 'menu' : 'grid'" size="sm" aria-hidden="true" />
          <span>{{ table ? copy.back : copy.advanced }}</span>
        </button>
        <button type="button" class="btn btn-primary" aria-haspopup="dialog" data-testid="keys-create-btn" @click="panel?.create()">
          <Icon name="plus" size="sm" aria-hidden="true" />{{ copy.create }}
        </button>
      </template>
    </template>
    <KeyDirectoryPanel v-if="authorized" ref="panel" :key="`${auth.user?.id}:${auth.sessionIdentity}`" :table="table" :entry="entry"
      @consume="clearEntry" @show-directory="table = false" @usage="viewRequests" @setup="goToSetup" />
    <div v-else-if="auth.isSessionPending" role="status" class="skeleton h-20">{{ t('common.loading') }}</div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import { CONNECT_CLIENTS, linkedCcSwitch, readGroupHint, readModelHint } from '@/data/connectHub'
import type { KeyCreationHints } from '@/features/user-keys/useKeyEditor'
import KeyDirectoryPanel, { type KeyEntry } from '@/features/user-keys/KeyDirectoryPanel.vue'
import { useAuthStore } from '@/stores/auth'

const { t, locale } = useI18n()
const copy = computed(() => keyWorkbenchText(locale.value))
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
// Mount protected reads, dialogs and polling together, only for the current session.
const authorized = computed(() => !auth.isSessionPending && auth.isAuthenticated && !!auth.user?.id)
const panel = ref<InstanceType<typeof KeyDirectoryPanel>>()
const table = ref(route.query.view === 'table')
watch(() => route.query.view, view => { table.value = view === 'table' })

const entry = shallowRef<KeyEntry>()
watch([
  () => route.query.create, () => route.query.connect, () => route.query.key_id ?? route.query.key,
  () => route.query.returnTo, () => route.query.client, () => route.query.edit,
  () => readGroupHint(route.query.group_id), () => readModelHint(route.query.model), () => route.query.tool,
], ([create, connect, rawId, returnTo, requested, edit, groupId, model, tool]) => {
  if (create === '1') {
    const returnToConnect = returnTo === 'connect'
    const client = CONNECT_CLIENTS.find(item => item === requested) ?? (returnToConnect ? 'claude' : undefined)
    const preferSwitch = returnToConnect && linkedCcSwitch(client, requested, tool)
    const hints = client || groupId || model ? { client, groupId, model, returnToConnect, preferSwitch } : undefined
    entry.value = { kind: 'create', hints }
    return
  }
  const target = connect === '1' ? rawId : edit ?? rawId
  const id = typeof target === 'string' && /^\d+$/.test(target) ? Number(target) : 0
  const valid = Number.isSafeInteger(id) && id > 0
  if (connect === '1') entry.value = { kind: 'connect', id: valid ? id : null }
  else if (valid) {
    table.value = false
    entry.value = { kind: edit == null ? 'inspect' : 'edit', id }
  } else entry.value = undefined
}, { immediate: true })

function clearEntry() {
  const query = { ...route.query }
  if (!['create', 'connect', 'key', 'key_id', 'edit'].some(name => name in query)) return
  if (query.create === '1') {
    delete query.group_id
    delete query.model
    delete query.returnTo
    delete query.client
    delete query.tool
  }
  delete query.create
  delete query.edit
  delete query.connect
  delete query.key
  delete query.key_id
  void router.replace({ path: route.path, query, hash: route.hash })
}
function viewRequests(id: number) {
  void router.push({ path: '/usage', query: { view: 'records', api_key_id: String(id) } })
}
function goToSetup(id: number | undefined, hints?: KeyCreationHints) {
  const { client, model, groupId } = hints ?? {}
  const query = {
    ...(id ? { key: String(id) } : {}),
    ...(client ? { client } : {}),
    ...(hints?.preferSwitch ? { tool: 'ccswitch' } : {}),
    ...(model ? { model } : {}),
    ...(groupId ? { group_id: String(groupId) } : {}),
  }
  const target = { path: '/connect', query }
  if (hints?.returnToConnect) void router.replace(target)
  else void router.push(target)
}
</script>
