<template>
  <section v-if="eligible" class="space-y-4" data-testid="auth-connections">
    <div class="flex flex-wrap items-center gap-2">
      <AppHeading as="h4" variant="minor" class="mr-auto">{{ t('openaiAuth.title') }}</AppHeading>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" data-testid="use-legacy" @click="legacy">{{ t('openaiAuth.useLegacy') }}</button>
      <button type="button" class="workspace-icon-action" :disabled="busy" :aria-label="t('openaiAuth.refresh')" :title="t('openaiAuth.refresh')" @click="refresh"><Icon name="refresh" size="sm" :class="busy && 'animate-spin'" /></button>
    </div>
    <p class="input-hint">{{ t('openaiAuth.hint') }}</p>
    <ul v-if="connections.length" class="connection-list">
      <li v-for="connection in connections" :key="connection.id" :data-connection-id="connection.id">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong>{{ connection.legacy ? t('openaiAuth.legacy') : connection.label }}</strong>
          <span class="text-sm text-ink-muted">{{ connection.kind === 'bps' ? 'BPS' : connection.kind === 'siwc' ? 'SIWC' : connection.kind === 'codex' ? 'Codex' : t('openaiAuth.apiKey') }}</span>
          <span class="badge" :class="connection.status === 'active' ? 'badge-success' : 'badge-gray'">{{ t(`openaiAuth.status.${connection.status}`) }}</span>
          <span v-if="connection.preferred" class="badge badge-primary">{{ t('openaiAuth.selected') }}</span>
        </div>
        <p class="mt-1 text-sm text-ink-muted">{{ connection.capabilities.join(' · ') || t('openaiAuth.identityOnly') }}</p>
        <p v-if="connection.refresh_state && connection.refresh_state !== 'idle'" role="status" class="mt-2 text-sm text-[var(--ritel-danger)]">{{ t('openaiAuth.refreshUncertain') }}</p>
        <p v-if="connection.cooldown_until" class="mt-1 text-sm">{{ t('openaiAuth.cooldown') }} {{ formatTimestamp(connection.cooldown_until) }}</p>
        <p v-if="connection.legacy" class="input-hint">{{ t('openaiAuth.legacyHint') }}</p>
        <div v-else class="mt-3 flex flex-wrap gap-1">
          <button v-if="!connection.preferred" type="button" class="btn btn-tonal btn-sm" :disabled="busy || connection.status !== 'active' || !connection.capabilities.length || (!!connection.refresh_state && connection.refresh_state !== 'idle')" data-testid="select-connection" @click="mutate(connection, 'select')">{{ t('openaiAuth.select') }}</button>
          <button v-if="connection.status === 'active' && connection.refresh_state && connection.refresh_state !== 'idle'" type="button" class="btn btn-tonal btn-sm" :disabled="busy" @click="mutate(connection, 'recover')">{{ t('openaiAuth.recoverRefresh') }}</button>
          <button v-if="connection.kind !== 'api_key'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="authorize(connection)">{{ t('openaiAuth.authorize') }}</button>
          <button v-else type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="rotation = connection">{{ t('openaiAuth.rotate') }}</button>
          <button v-if="connection.status === 'active'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="mutate(connection, 'disable')">{{ t('openaiAuth.disable') }}</button>
          <button v-if="connection.status === 'disabled'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="mutate(connection, 'enable')">{{ t('openaiAuth.enable') }}</button>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="busy || connection.status === 'unlinked'" @click="revocation = connection">{{ t('openaiAuth.unlink') }}</button>
        </div>
        <details class="mt-2 text-sm">
          <summary class="py-1 text-ink-muted">{{ t('openaiAuth.registration') }}</summary>
          <p v-if="connection.kind === 'bps'" class="mt-1">{{ t('openaiAuth.bpsResponsesOnly') }}</p>
          <p v-if="connection.kind === 'codex' && !connection.legacy" class="mt-1">{{ t('openaiAuth.codexTicketBoundary') }}</p>
          <dl class="connection-facts">
            <dt>{{ t('openaiAuth.client') }}</dt><dd>{{ connection.client_id || '—' }}</dd>
            <dt>{{ t('openaiAuth.identity') }}</dt><dd>{{ connection.identity_verified ? t('openaiAuth.verified') : t('openaiAuth.unverified') }}</dd>
            <dt>{{ t('openaiAuth.workspace') }}</dt><dd>{{ connection.workspace || t('openaiAuth.unknown') }}</dd>
            <dt>{{ t('openaiAuth.scopes') }}</dt><dd>{{ connection.scopes.join(' ') || '—' }}</dd>
            <dt>{{ t('openaiAuth.resource') }}</dt><dd>{{ connection.resource || '—' }}</dd>
          </dl>
        </details>
      </li>
    </ul>
    <div data-testid="add-connection-fields">
      <div class="flex flex-wrap items-end gap-2">
        <div class="min-w-32"><label :for="`connection-kind-${accountId}`" class="input-label">{{ t('openaiAuth.kind') }}</label>
          <select :id="`connection-kind-${accountId}`" v-model="kind" class="input" :disabled="busy">
            <option value="codex">Codex</option><option value="bps">BPS</option><option value="siwc">SIWC</option>
          </select></div>
        <div class="min-w-40 flex-1"><label :for="`connection-label-${accountId}`" class="input-label">{{ t('openaiAuth.label') }}</label>
          <input :id="`connection-label-${accountId}`" v-model="label" class="input" maxlength="120" autocomplete="off" :disabled="busy" data-testid="connection-label" /></div>
        <button type="button" class="btn btn-tonal" @click="add" :disabled="busy || !label.trim()" data-testid="add-connection">{{ t('openaiAuth.add') }}</button>
      </div>
      <p v-if="kind === 'siwc'" class="input-hint">{{ t('openaiAuth.siwcApproval') }}</p>
    </div>
    <div v-if="authorization" class="connection-step" data-testid="connection-authorization">
      <p class="font-semibold">{{ t('openaiAuth.authorizing', { label: authorization.label }) }}</p>
      <template v-if="!authorization.submitted">
        <a :href="authorization.auth_url" target="_blank" rel="noopener noreferrer" class="btn btn-tonal btn-sm">{{ t('openaiAuth.open') }}</a>
        <div><label :for="`connection-callback-${accountId}`" class="input-label">{{ t('openaiAuth.callback') }}</label>
          <input :id="`connection-callback-${accountId}`" v-model="callback" class="input" autocomplete="off" spellcheck="false" :disabled="busy" /></div>
      </template>
      <p v-else role="status" class="text-sm" data-testid="authorization-result">{{ t(busy ? 'openaiAuth.authorizationChecking' : 'openaiAuth.authorizationUnconfirmed') }}</p>
      <div class="flex flex-wrap gap-1">
        <button v-if="!authorization.submitted" type="button" class="btn btn-tonal btn-sm" @click="complete" :disabled="busy || !callback.trim()">{{ t('openaiAuth.complete') }}</button>
        <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="checkAuthorization" data-testid="check-authorization">{{ t('openaiAuth.checkAuthorization') }}</button>
        <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="clearSecrets">{{ t('openaiAuth.cancel') }}</button>
      </div>
    </div>
    <div v-if="rotation" class="connection-step">
      <div><label :for="`connection-rotate-${accountId}`" class="input-label">{{ t('openaiAuth.rotateLabel', { label: rotation.label }) }}</label>
        <input :id="`connection-rotate-${accountId}`" v-model="rotationKey" type="password" class="input" autocomplete="new-password" /></div>
      <button type="button" class="btn btn-tonal btn-sm" @click="rotate" :disabled="busy || !rotationKey.trim()">{{ t('openaiAuth.rotate') }}</button>
    </div>
    <div v-if="revocation" class="connection-step" role="alert">
      <p>{{ t('openaiAuth.unlinkConfirm', { label: revocation.label }) }}</p>
      <div class="flex flex-wrap gap-1"><button type="button" class="btn btn-danger btn-sm" :disabled="busy" @click="unlink">{{ t('openaiAuth.confirm') }}</button>
        <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="revocation = null">{{ t('openaiAuth.cancel') }}</button></div>
    </div>
    <p v-if="notice" role="status" class="text-sm">{{ notice }}</p>
    <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { authorizeConnection, completeConnection, connectionAuthorizationStatus, createAuthConnection, listAuthConnections, revokeConnection, rotateConnectionAPIKey, updateAuthConnection, useLegacyConnections, type OAuthConnectionKind, type OpenAIAuthConnection } from '@/api/admin/openaiAuthConnections'

const props = defineProps<{ accountId: number; accountType: string; active: boolean }>()
const { t } = useI18n()
const eligible = computed(() => props.active && props.accountType === 'oauth')
const connections = ref<OpenAIAuthConnection[]>([])
const kind = ref<OAuthConnectionKind>('codex')
const label = ref('')
const callback = ref('')
const rotationKey = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')
const authorization = ref<{ id: string; label: string; auth_url: string; session_id: string; submitted: boolean } | null>(null)
const rotation = ref<OpenAIAuthConnection | null>(null)
const revocation = ref<OpenAIAuthConnection | null>(null)
let generation = 0
function clearSecrets() { rotationKey.value = ''; callback.value = ''; authorization.value = null; rotation.value = null; revocation.value = null }
async function reload() {
  if (!eligible.value) return
  const current = generation
  const next = await listAuthConnections(props.accountId)
  if (current === generation && eligible.value) connections.value = next
}
async function run(action: (id: number, current: number) => Promise<void>) {
  if (!eligible.value || busy.value) return
  const current = generation
  const id = props.accountId
  busy.value = true; error.value = ''; notice.value = ''
  try { await action(id, current) } catch (cause) {
    if (current === generation) error.value = (cause as { message?: string })?.message || t('openaiAuth.failed')
  } finally { if (current === generation) busy.value = false }
}
async function refresh() { await run(async () => { await reload() }) }
async function add() {
  if (!['codex', 'bps', 'siwc'].includes(kind.value)) return
  const input = { kind: kind.value, label: label.value.trim() }
  await run(async (id, current) => { await createAuthConnection(id, input); if (current === generation) { label.value = ''; await reload() } })
}
async function mutate(c: OpenAIAuthConnection, action: 'select' | 'disable' | 'enable' | 'recover') {
  await run(async (id, current) => { await updateAuthConnection(id, c, action); if (current === generation) await reload() })
}
async function legacy() { await run(async (id, current) => { await useLegacyConnections(id); if (current === generation) await reload() }) }
async function authorize(c: OpenAIAuthConnection) {
  if (busy.value) return
  clearSecrets()
  await run(async (id, current) => { const next = await authorizeConnection(id, c.id); if (current === generation) authorization.value = { ...next, id: c.id, label: c.label, submitted: false } })
}
async function confirmAuthorization(id: number, current: number, selected: NonNullable<typeof authorization.value>) {
  const result = await connectionAuthorizationStatus(id, selected.id, selected.session_id)
  if (current !== generation || authorization.value !== selected) return
  if (result.status === 'saved') {
    clearSecrets()
    notice.value = t('openaiAuth.authorizationSaved')
    await reload()
  } else {
    notice.value = t(result.status === 'waiting' && !selected.submitted ? 'openaiAuth.authorizationWaiting' : 'openaiAuth.authorizationUnconfirmed')
  }
}
async function checkAuthorization() {
  const selected = authorization.value
  if (!selected || busy.value) return
  await run(async (id, current) => { await confirmAuthorization(id, current, selected) })
}
async function complete() {
  const selected = authorization.value; if (!selected || selected.submitted || busy.value || !callback.value.trim()) return
  const url = callback.value.trim(); callback.value = ''
  selected.submitted = true
  selected.auth_url = ''
  await run(async (id, current) => {
    try {
      await completeConnection(id, selected.id, selected.session_id, url)
    } catch {
      // A lost response can follow a committed credential write. Query the
      // receipt once; never resend the callback or infer success from active.
      if (current !== generation || authorization.value !== selected) return
      try { await confirmAuthorization(id, current, selected) } catch {
        if (current === generation) error.value = t('openaiAuth.authorizationUnconfirmed')
      }
      return
    }
    if (current === generation && authorization.value === selected) {
      clearSecrets(); notice.value = t('openaiAuth.authorizationSaved'); await reload()
    }
  })
}
async function rotate() {
  const selected = rotation.value; if (!selected) return
  const key = rotationKey.value.trim(); rotationKey.value = ''
  await run(async (id, current) => { await rotateConnectionAPIKey(id, selected, key); if (current === generation) { clearSecrets(); await reload() } })
}
async function unlink() {
  const selected = revocation.value; if (!selected) return
  await run(async (id, current) => {
    const result = await revokeConnection(id, selected)
    if (current === generation) { clearSecrets(); notice.value = t(result.remote_revocation_confirmed ? 'openaiAuth.revoked' : 'openaiAuth.revocationUnconfirmed'); await reload() }
  })
}
watch(() => [props.accountId, props.active, props.accountType] as const, () => {
  generation++; clearSecrets(); connections.value = []; busy.value = false; error.value = ''; notice.value = ''
  if (eligible.value) void run(async () => { await reload() })
}, { immediate: true })
onBeforeUnmount(() => { generation++; clearSecrets() })
</script>

<style scoped>
.connection-list { display: grid; gap: 4px; overflow: clip; border-radius: 18px; }
.connection-list > li { padding: 14px 16px; border-radius: 8px; background: var(--ritel-surface-3); }
.connection-facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 16px; margin-top: 8px; overflow-wrap: anywhere; }
.connection-facts dt { color: var(--ritel-muted); }
.connection-step { display: grid; justify-items: start; gap: 12px; padding: 16px; border-radius: 18px; background: var(--ritel-surface-3); }
.connection-step > div { width: 100%; }
</style>
