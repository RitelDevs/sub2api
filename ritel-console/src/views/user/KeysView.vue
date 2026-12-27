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
      @consume="clearEntry" @show-directory="table = false" @usage="viewUsage" @setup="goToSetup" />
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
import { readCreationHints, setupQuery, type KeyCreationHints } from '@/features/user-keys/setupNavigation'
import KeyDirectoryPanel, { type KeyEntry } from '@/features/user-keys/KeyDirectoryPanel.vue'
import { useAuthStore } from '@/stores/auth'
import type { DateRange } from '@/utils/dateRange'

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
const entryFields = ['create', 'connect', 'key_id', 'key', 'returnTo', 'client', 'edit', 'group_id', 'model', 'tool', 'pick']
watch(entryFields.map(name => () => route.query[name]), () => {
  const query = route.query
  const { create, connect, edit } = query
  const rawId = query.key_id ?? query.key
  if (create === '1') {
    entry.value = { kind: 'create', hints: readCreationHints(query) }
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
    delete query.pick
  }
  delete query.create
  delete query.edit
  delete query.connect
  delete query.key
  delete query.key_id
  void router.replace({ path: route.path, query, hash: route.hash })
}
function viewUsage(id: number, view: 'analysis' | 'records', dates?: DateRange) {
  const period = dates && { start_date: dates.start, end_date: dates.end }
  void router.push({ path: '/usage', query: { view, api_key_id: String(id), ...period } })
}
function goToSetup(id: number | undefined, hints?: KeyCreationHints) {
  const target = { path: '/connect', query: setupQuery(hints, id) }
  if (hints?.returnToConnect) void router.replace(target)
  else void router.push(target)
}
</script>
