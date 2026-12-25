<template>
  <AppLayout>
    <template #actions>
      <template v-if="authorized">
        <button type="button" class="btn btn-secondary kw-mode" @click="table = !table">
          <Icon :name="table ? 'key' : 'grid'" size="sm" class="md:hidden" />
          <span class="max-md:sr-only">{{ table ? copy.back : copy.advanced }}</span>
        </button>
        <button type="button" class="btn btn-accent" data-testid="keys-create-btn" @click="panel?.create()">
          <Icon name="plus" size="sm" aria-hidden="true" />{{ copy.create }}
        </button>
      </template>
    </template>
    <KeyDirectoryPanel v-if="authorized" ref="panel" :key="`${auth.user?.id}:${auth.sessionIdentity}`" :table="table" :entry="entry"
      @consume="clearEntry" @usage="viewRequests" @return-to-connect="returnToConnect" />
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
import { CONNECT_CLIENTS, type ConnectClient } from '@/data/connectHub'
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
  () => route.query.returnTo, () => route.query.client,
], ([create, connect, rawId, returnTo, requested]) => {
  if (create === '1') {
    const client = returnTo === 'connect' ? CONNECT_CLIENTS.find(item => item === requested) ?? 'claude' : undefined
    entry.value = { kind: 'create', client }
    return
  }
  const id = typeof rawId === 'string' && /^\d+$/.test(rawId) ? Number(rawId) : 0
  const valid = Number.isSafeInteger(id) && id > 0
  if (connect === '1') entry.value = { kind: 'connect', id: valid ? id : null }
  else if (valid) {
    table.value = false
    entry.value = { kind: 'inspect', id }
  } else entry.value = undefined
}, { immediate: true })

function clearEntry() {
  const query = { ...route.query }
  if (!['create', 'connect', 'key', 'key_id'].some(name => name in query)) return
  if (query.create === '1' && query.returnTo === 'connect') {
    delete query.returnTo
    delete query.client
  }
  delete query.create
  delete query.connect
  delete query.key
  delete query.key_id
  void router.replace({ path: route.path, query, hash: route.hash })
}
function viewRequests(id: number) {
  void router.push({ path: '/usage', query: { view: 'records', api_key_id: String(id) } })
}
function returnToConnect(id: number, client: ConnectClient) {
  const query = { key: String(id), ...(client === 'claude' ? {} : { client }) }
  void router.replace({ path: '/connect', query })
}
</script>
