<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Toggle from '@/components/common/Toggle.vue'
import { formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import AppEditor from './AppEditor.vue'
import AppIcon from './AppIcon.vue'
import { blank, type OAuthApp as App } from './appForm'

const props = defineProps<{ admin?: boolean }>()
const { t } = useI18n()
const base = '/admin/oauth-apps'
const lists = ['redirect_uris', 'allowed_parent_origins', 'allowed_models'] as const
interface Row { app: App; grants: number; requests: number; app_actual_cost: string }
interface Grant {
  icon?: string
  id: number; user_id: number; client_id: string; name: string; scope: string
  key_name: string | null; key_last4: string | null; last_used_at: string | null; app_actual_cost: string
}
const rows = ref<Row[]>([])
const grants = ref<Grant[]>([])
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
const selectedName = computed(() => rows.value.find(row => row.app.client_id === selected.value)?.app.name ?? selected.value)
function spend(value: string) {
  return value && Number.isFinite(Number(value)) ? formatAdaptiveMoney(Number(value)) : '—'
}
const grantPath = () => props.admin ? `${base}/${selected.value}/grants` : '/user/app-grants'

async function perform(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() }
  catch (e) { error.value = (e as {message?: string})?.message || t('apps.error') }
  finally { busy.value = false }
}
async function load() {
  if (props.admin) rows.value = (await apiClient.get<Row[]>(base)).data
  if (!props.admin || selected.value) grants.value = (await apiClient.get<Grant[]>(grantPath())).data
}
onMounted(() => perform(load))
function edit(app?: App) {
  error.value = ''
  creating.value = !app
  form.value = app ? JSON.parse(JSON.stringify(app)) : blank()
  for (const key of [...lists, 'allowed_scopes', 'required_scopes'] as const) form.value[key] ??= []
  initialForm.value = JSON.parse(JSON.stringify(form.value))
  editing.value = true
}
function save() {
  void perform(async () => {
    if (sameSettings.value) {
      const { client_id, icon } = form.value
      if (icon !== initialForm.value.icon) {
        await apiClient.put(`${base}/${client_id}/icon`, { icon })
      }
    } else {
      const data = { ...form.value }
      data.required_scopes = data.required_scopes.filter(s => data.allowed_scopes.includes(s))
      for (const key of lists) data[key] = data[key].map(v => v.trim()).filter(Boolean)
      if (creating.value) secret.value = (await apiClient.post(base, data)).data.client_secret
      else await apiClient.put(`${base}/${data.client_id}`, data)
    }
    editing.value = false
    selected.value = ''
    await load()
  })
}
function action(app: App, op: 'rotate' | 'delete' | 'toggle') {
  if (!window.confirm(`${app.name}: ${t('apps.confirm')} ${op === 'toggle' ? t('apps.change') : ''}`)) return
  void perform(async () => {
    const path = `${base}/${app.client_id}`
    if (op === 'rotate') secret.value = (await apiClient.post(`${path}/rotate`)).data.client_secret
    else if (op === 'delete') await apiClient.delete(path)
    else await apiClient.put(path, { ...app, status: app.status === 'active' ? 'disabled' : 'active' })
    selected.value = ''
    await load()
  })
}
function showGrants(client: string) {
  if (busy.value) return
  grants.value = []
  if (selected.value === client) { selected.value = ''; error.value = ''; return }
  selected.value = client
  void perform(load)
}
function closeRevoke() {
  if (busy.value) return
  revokeTarget.value = null
  error.value = ''
}
function revoke() {
  const grant = revokeTarget.value
  if (!grant) return
  void perform(async () => {
    await apiClient.delete(`${grantPath()}/${grant.id}`)
    grants.value = grants.value.filter(item => item.id !== grant.id)
    revokeTarget.value = null
    await load()
  })
}
</script>

<template>
  <AppLayout :title="t(admin ? 'apps.title' : 'apps.grants')">
    <template #actions>
      <button v-if="admin" class="btn btn-primary" type="button" :disabled="busy" @click="edit()"><Icon name="plus" size="sm" />{{ t('apps.create') }}</button>
      <RefreshButton :spinning="busy" v-else :disabled="busy" @click="perform(load)" />
    </template>
    <section class="app-list" :aria-busy="busy">
      <div v-if="error && !editing && !revokeTarget" role="alert" class="flex flex-wrap items-center gap-3">
        <p class="input-error-text">{{ error }}</p>
        <button type="button" class="btn btn-secondary" @click="perform(load)">{{ t('common.retry') }}</button>
      </div>
      <ul v-if="admin && rows.length" class="segmented">
        <li v-for="{ app, grants: count, requests, app_actual_cost } in rows" :key="app.client_id" class="app-row" :data-selected="selected === app.client_id">
          <div class="identity">
            <AppIcon :value="app.icon" />
            <div class="min-w-0"><strong>{{ app.name }}</strong><code>{{ app.client_id }}</code></div>
          </div>
          <dl class="metrics">
            <div><dt>{{ t('apps.calls') }}</dt><dd>{{ requests }}</dd></div>
            <div><dt>{{ t('apps.spend') }}</dt><dd>{{ spend(app_actual_cost) }}</dd></div>
          </dl>
          <button type="button" class="btn btn-secondary grant-count" :disabled="busy" :aria-expanded="selected === app.client_id" :aria-label="`${app.name} · ${t('apps.grantCount')} ${count}`" :title="t('apps.grantCount')" @click="showGrants(app.client_id)"><Icon name="users" size="sm" />{{ count }}</button>
          <div class="operations">
            <Toggle :model-value="app.status === 'active'" :aria-label="`${t('apps.active')} ${app.name}`" :disabled="busy" @update:model-value="action(app, 'toggle')" />
            <button v-for="op in (['edit', 'rotate', 'delete'] as const)" :key="op" type="button" class="btn btn-ghost btn-icon" :disabled="busy"
              :title="t(op === 'rotate' ? 'apps.rotate' : `common.${op}`)" :aria-label="`${t(op === 'rotate' ? 'apps.rotate' : `common.${op}`)} ${app.name}`"
              @click="op === 'edit' ? edit(app) : action(app, op)"><Icon :name="op === 'edit' ? 'edit' : op === 'rotate' ? 'key' : 'trash'" size="sm" /></button>
          </div>
        </li>
      </ul>
      <AppHeading v-if="selected" as="h2" variant="section">{{ selectedName }} · {{ t('apps.grantCount') }}</AppHeading>
      <div v-if="(admin && !selected ? !rows.length : !grants.length) && !error">
        <div v-if="busy" role="status" class="skeleton h-28" :aria-label="t('common.loading')" />
        <EmptyState v-else icon="grid" shape="cookie9" tone="violet" :title="t(admin && !selected ? 'apps.empty' : 'apps.emptyGrants')" />
      </div>
      <div v-if="(!admin || selected) && grants.length" class="segmented">
        <article v-for="g in grants" :key="g.id" class="grant-row">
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
    </section>
    <BaseDialog :show="!!revokeTarget" :title="t('mcp.revokeTitle')" width="narrow" :close-on-escape="!busy" :show-close-button="!busy" @close="closeRevoke">
      <p class="break-words">{{ t('mcp.revokeConfirm', { name: revokeTarget?.name ?? '' }) }}</p>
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
