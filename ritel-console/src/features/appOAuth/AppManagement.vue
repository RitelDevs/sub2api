<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Toggle from '@/components/common/Toggle.vue'
import { formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import Pagination from '@/components/common/Pagination.vue'
import type { PaginatedResponse } from '@/types'
import AppEditor from './AppEditor.vue'
import AppIcon from './AppIcon.vue'
import PersonalGrant from './PersonalGrant.vue'
import { profileCopy } from '@/i18n/profileTasks'
import { appLists, appPayload, blank, type OAuthApp as App } from './appForm'

const props = defineProps<{ admin?: boolean }>()
const { t, locale } = useI18n()
const stepUp = useStepUp()
onBeforeUnmount(stepUp.onCancel)
const base = '/admin/oauth-apps'
interface Row { app: App; grants: number; requests: number; app_actual_cost: string }
interface Grant {
  icon?: string
  id: number; user_id: number; client_id: string; name: string; scope: string
  key_name: string | null; key_last4: string | null; last_used_at: string | null; app_actual_cost: string
}
const pageSize = 20
const apps = ref({ items: [] as Row[], page: 1, total: 0 })
const grants = ref({ items: [] as Grant[], page: 1, total: 0 })
const selected = ref('')
const form = ref(blank())
const initialForm = ref(blank())
const editing = ref(false)
const creating = ref(false)
const sameSettings = computed(() => !creating.value &&
  JSON.stringify({ ...initialForm.value, icon: '' }) === JSON.stringify({ ...form.value, icon: '' }))
const busy = ref(false)
const error = ref('')
const secret = ref('')
const revokeTarget = ref<Grant | null>(null)
const selectedName = computed(() => apps.value.items.find(row => row.app.client_id === selected.value)?.app.name ?? selected.value)
function spend(value: string) {
  return value && Number.isFinite(Number(value)) ? formatAdaptiveMoney(Number(value)) : '—'
}
const confirmation = useConfirmation(() => ({ active: !!props.admin, identity: apps.value.page }))
const grantPath = (client = selected.value) => props.admin ? `${base}/${client}/grants` : '/user/app-grants'

// Only retry reads here. An already applied write may have been followed by a failed reload.
const reload = () => { void perform(load) }
let retryRead = reload
async function perform(fn: () => Promise<void>, onRetry?: () => void) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() }
  catch (e) {
    retryRead = onRetry ?? reload
    if (isStepUpCancelled(e)) return
    if (isStepUpBlocked(e)) {
      error.value = t(stepUpBlockReason(e) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN'
        ? 'stepUp.adminApiKeyForbidden' : 'stepUp.notEnabled')
      return
    }
    error.value = (e as {message?: string})?.message || t('apps.error')
  }
  finally { busy.value = false }
}
async function fetchPage<T>(path: string, page: number): Promise<PaginatedResponse<T>> {
  const { data } = await apiClient.get<PaginatedResponse<T> | T[]>(path, { params: { page, page_size: pageSize } })
  if (Array.isArray(data)) {
    const pages = Math.ceil(data.length / pageSize)
    page = Math.min(page, Math.max(1, pages))
    return { items: data.slice((page - 1) * pageSize, page * pageSize), total: data.length, page, page_size: pageSize, pages }
  }
  if (page > 1 && page > data.pages) return fetchPage<T>(path, Math.max(1, data.pages))
  return data
}
async function load() {
  if (props.admin) apps.value = await fetchPage<Row>(base, apps.value.page)
  if (!props.admin || selected.value) grants.value = await fetchPage<Grant>(grantPath(), grants.value.page)
}
function showApps(page: number) {
  void perform(async () => {
    apps.value = await fetchPage<Row>(base, page)
    selected.value = ''
  }, () => showApps(page))
}
onMounted(reload)
function edit(app?: App) {
  error.value = ''
  creating.value = !app
  form.value = app ? JSON.parse(JSON.stringify(app)) : blank()
  for (const key of [...appLists, 'allowed_scopes', 'required_scopes'] as const) form.value[key] ??= []
  initialForm.value = JSON.parse(JSON.stringify(form.value))
  editing.value = true
}
function save() {
  void perform(async () => {
    if (sameSettings.value) {
      const { client_id, icon } = form.value
      if (icon !== initialForm.value.icon) {
        await stepUp.run(() => apiClient.put(`${base}/${client_id}/icon`, { icon }))
      }
    } else {
      const data = appPayload(form.value, initialForm.value.quota)
      if (creating.value) secret.value = (await stepUp.run(() => apiClient.post(base, data))).data.client_secret
      else await stepUp.run(() => apiClient.put(`${base}/${data.client_id}`, data))
    }
    editing.value = false
    selected.value = ''
    await load()
  })
}
async function action(app: App, op: 'rotate' | 'delete' | 'toggle') {
  const status = app.status === 'active' ? 'disabled' : 'active'
  const label = t(op === 'delete' ? 'common.delete' : op === 'rotate' ? 'apps.rotate' : status === 'active' ? 'common.active' : 'common.inactive')
  if (!await confirmation.request({
    title: `${label} · ${app.name}`,
    message: t(op === 'toggle' ? 'apps.change' : 'apps.confirm'),
    confirmText: label,
    danger: op !== 'toggle' || status === 'disabled'
  })) return
  void perform(async () => {
    const path = `${base}/${app.client_id}`
    if (op === 'rotate') secret.value = (await stepUp.run(() => apiClient.post(`${path}/rotate`))).data.client_secret
    else if (op === 'delete') await stepUp.run(() => apiClient.delete(path))
    else await stepUp.run(() => apiClient.put(path, { ...app, status }))
    selected.value = ''
    await load()
  })
}
function showGrants(client: string, page: number) {
  void perform(async () => {
    grants.value = await fetchPage<Grant>(grantPath(client), page)
    selected.value = client
  }, () => showGrants(client, page))
}
function toggleGrants(client: string) {
  if (busy.value) return
  if (client !== selected.value) return showGrants(client, 1)
  selected.value = ''
  error.value = ''
}
function closeRevoke() {
  if (busy.value) return
  revokeTarget.value = null
  error.value = ''
}
function revoke() {
  const grant = revokeTarget.value
  if (!grant) return
  const path = `${grantPath()}/${grant.id}`
  void perform(async () => {
    if (props.admin) await stepUp.run(() => apiClient.delete(path))
    else await apiClient.delete(path)
    grants.value.items = grants.value.items.filter(item => item.id !== grant.id)
    revokeTarget.value = null
    await load()
  })
}
</script>

<template>
  <AppLayout :title="t(admin ? 'apps.title' : 'apps.grants')">
    <template #actions>
      <button v-if="admin" class="btn btn-primary" type="button" :disabled="busy" @click="edit()"><Icon name="plus" size="sm" />{{ t('apps.create') }}</button>
      <RefreshButton :spinning="busy" v-else :disabled="busy" @click="reload" />
    </template>
    <section class="app-list" :aria-busy="busy">
      <div v-if="error && !editing && !revokeTarget" role="alert" class="flex flex-wrap items-center gap-3">
        <p class="input-error-text">{{ error }}</p>
        <button type="button" class="btn btn-secondary" @click="retryRead()">{{ t('common.retry') }}</button>
      </div>
      <ul v-if="admin && apps.items.length" class="segmented">
        <li v-for="{ app, grants: count, requests, app_actual_cost } in apps.items" :key="app.client_id" class="app-row" :data-selected="selected === app.client_id">
          <div class="identity">
            <AppIcon :value="app.icon" />
            <div class="min-w-0"><strong>{{ app.name }}</strong><code>{{ app.client_id }}</code></div>
          </div>
          <dl class="metrics">
            <div><dt>{{ t('apps.calls') }}</dt><dd>{{ requests }}</dd></div>
            <div><dt>{{ t('apps.spend') }}</dt><dd>{{ spend(app_actual_cost) }}</dd></div>
          </dl>
          <button type="button" class="btn btn-secondary grant-count" :disabled="busy" :aria-expanded="selected === app.client_id" :aria-label="`${app.name} · ${t('apps.grantCount')} ${count}`" :title="t('apps.grantCount')" @click="toggleGrants(app.client_id)"><Icon name="users" size="sm" />{{ count }}</button>
          <div class="operations">
            <Toggle :model-value="app.status === 'active'" :aria-label="`${t('apps.active')} ${app.name}`" :disabled="busy" @update:model-value="action(app, 'toggle')" />
            <button v-for="op in (['edit', 'rotate', 'delete'] as const)" :key="op" type="button" class="btn btn-ghost btn-icon" :class="{ 'btn-danger': op === 'delete' }" :disabled="busy"
              :title="t(op === 'rotate' ? 'apps.rotate' : `common.${op}`)" :aria-label="`${t(op === 'rotate' ? 'apps.rotate' : `common.${op}`)} ${app.name}`"
              @click="op === 'edit' ? edit(app) : action(app, op)"><Icon :name="op === 'edit' ? 'edit' : op === 'rotate' ? 'key' : 'trash'" size="sm" /></button>
          </div>
        </li>
      </ul>
      <Pagination v-if="admin && apps.total > pageSize" :page="apps.page" :total="apps.total" :page-size="pageSize"
        :show-page-size-selector="false" @update:page="showApps" />
      <AppHeading v-if="selected" as="h2" variant="section">{{ selectedName }} · {{ t('apps.grantCount') }}</AppHeading>
      <div v-if="(admin && !selected ? !apps.items.length : !grants.items.length) && !error">
        <div v-if="busy" role="status" class="skeleton h-28" :aria-label="t('common.loading')" />
        <EmptyState v-else icon="grid" shape="cookie9" tone="violet" :title="t(admin && !selected ? 'apps.empty' : 'apps.emptyGrants')" />
      </div>
      <div v-if="!admin && grants.items.length" class="segmented">
        <PersonalGrant v-for="grant in grants.items" :key="grant.id" :grant="grant" :busy="busy" :cost="spend(grant.app_actual_cost)"
          @revoke="error = ''; revokeTarget = grant" />
      </div>
      <div v-else-if="admin && selected && grants.items.length" class="segmented">
        <article v-for="g in grants.items" :key="g.id" class="grant-row">
          <div class="identity">
            <AppIcon :value="g.icon" />
            <div class="min-w-0"><strong>{{ g.name }}</strong><code>{{ g.client_id }}</code></div>
          </div>
          <div class="access">
            <p v-if="admin" class="font-semibold">{{ t('apps.user') }} #{{ g.user_id }}</p>
            <p>{{ g.scope.trim().split(/\s+/).map(s => t(`apps.scopes.${s}`)).join(' · ') }}</p>
            <code v-if="g.key_name">{{ g.key_name }}<template v-if="g.key_last4"> · ****{{ g.key_last4 }}</template></code>
          </div>
          <dl class="metrics">
            <div><dt>{{ t('apps.last') }}</dt><dd>{{ formatTimestamp(g.last_used_at) || t('mcp.neverUsed') }}</dd></div>
            <div><dt>{{ t('apps.spend') }}</dt><dd>{{ spend(g.app_actual_cost) }}</dd></div>
          </dl>
          <button type="button" class="btn btn-secondary revoke" :disabled="busy" :aria-label="`${t('apps.revoke')} ${g.name}`" @click="error = ''; revokeTarget = g">{{ t('apps.revoke') }}</button>
        </article>
      </div>
      <Pagination v-if="(!admin || selected) && grants.total > pageSize" :page="grants.page" :total="grants.total" :page-size="pageSize"
        :show-page-size-selector="false" @update:page="showGrants(selected, $event)" />
      <p v-if="admin" class="text-sm text-ink-muted">{{ t('apps.retention') }}</p>
      <details v-else-if="grants.items.length" class="text-sm text-ink-muted">
        <summary class="w-fit font-semibold">{{ profileCopy(locale).retention }}</summary>
        <p>{{ t('apps.retention') }}</p>
      </details>
    </section>
    <ConfirmationPrompt v-if="admin" :confirmation="confirmation" />
    <BaseDialog :show="!!revokeTarget" :title="t('mcp.revokeTitle')" width="narrow" :close-on-escape="!busy" :show-close-button="!busy" @close="closeRevoke">
      <p class="break-words">{{ t('mcp.revokeConfirm', { name: revokeTarget?.name ?? '' }) }}</p>
      <p v-if="!admin && revokeTarget" class="mt-3 text-sm text-ink-muted [overflow-wrap:anywhere]">
        <code>{{ revokeTarget.client_id }}<template v-if="revokeTarget.key_last4"> · ****{{ revokeTarget.key_last4 }}</template></code>
      </p>
      <p v-if="admin && revokeTarget">{{ t('apps.user') }} #{{ revokeTarget.user_id }}</p>
      <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="closeRevoke">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-danger" data-testid="revoke-grant" :disabled="busy" @click="revoke">{{ t(busy ? 'common.processing' : 'apps.revoke') }}</button>
      </template>
    </BaseDialog>
    <AppEditor v-if="editing" v-model="form" :creating="creating" :busy="busy" :error="error" :same-settings="sameSettings"
      @save="save" @clear="error = ''" @close="editing = false" />
    <BaseDialog :show="!!secret" title="Client secret" @close="secret = ''">
      <p>{{ t('apps.once') }}</p><code class="my-4 block select-all break-all">{{ secret }}</code>
      <button class="btn btn-primary" @click="secret = ''">{{ t('common.close') }}</button>
    </BaseDialog>
  </AppLayout>
  <TotpStepUpDialog v-if="admin" :controller="stepUp" />
</template>

<style scoped>
.app-list { display: grid; gap: 24px; overflow-wrap: anywhere; }
.app-row, .grant-row { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(180px, 1.25fr) auto auto; align-items: center; gap: 18px; padding: 20px 24px; }
.grant-row { grid-template-columns: minmax(140px, .8fr) minmax(180px, 1.4fr) minmax(150px, .8fr) auto; }
.identity, .operations { display: flex; align-items: center; gap: 14px; }
.operations { gap: 2px; }
.operations :deep(.switch) { margin-right: 10px; }
.identity strong { font-size: 1.125rem; }
code, dt { display: block; color: var(--ritel-muted); font-size: .875rem; }
.access code { margin-top: 6px; }
.metrics { display: grid; gap: 8px 20px; font-variant-numeric: tabular-nums; }
.app-row .metrics { grid-template-columns: 1fr 1.35fr; }
.metrics dd { font-weight: 600; }
@media (max-width: 1100px) {
  .app-row, .grant-row { grid-template-columns: minmax(0, 1fr) auto; gap: 16px 8px; padding: 20px; }
  .revoke, .grant-count { grid-area: 1 / 2; justify-self: end; }
  .access, .metrics, .operations { grid-column: 1 / -1; }
  .metrics, .app-row .metrics { grid-template-columns: 1.35fr 1fr; }
  .metrics > :last-child { text-align: right; }
  .operations :deep(.switch) { margin-right: auto; }
  .identity { gap: 10px; }
  .revoke { max-width: 140px; white-space: normal; padding-inline: 16px; }
}
</style>
