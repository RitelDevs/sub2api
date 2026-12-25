<template>
  <AppLayout>
    <div class="mcp-page">
      <section class="card card-tone-violet mcp-connect" aria-labelledby="mcp-connection-title" :aria-busy="connectionLoading">
        <div class="min-w-0">
          <AppHeading id="mcp-connection-title" as="h2" variant="section">{{ t('mcp.connectionTitle') }}</AppHeading>
          <div class="mcp-endpoint">
            <input id="mcp-endpoint" :value="endpoint" :placeholder="connectionLoading ? t('mcp.connectionLoading') : ''" :aria-label="t('mcp.endpoint')" readonly @focus="($event.target as HTMLInputElement).select()" />
            <button data-testid="copy-endpoint" class="btn btn-primary" type="button" :disabled="!endpoint || connectionLoading" @click="copyToClipboard(endpoint)">{{ t('mcp.copyEndpoint') }}</button>
          </div>
          <div v-if="connectionError" class="mt-3 flex flex-wrap items-center gap-3">
            <p role="alert" class="input-error-text">{{ connectionError }}</p>
            <button data-testid="retry-connection" class="btn btn-secondary btn-sm" type="button" :disabled="connectionLoading" @click="loadConnection">{{ t('common.retry') }}</button>
          </div>
        </div>
        <ol class="mcp-steps">
          <li>{{ t('mcp.connectStep1') }}</li>
          <li>{{ t('mcp.connectStep2') }}</li>
          <li>{{ t('mcp.connectStep3') }}</li>
        </ol>
      </section>

      <section aria-labelledby="mcp-grants-title" :aria-busy="loading">
        <div class="mb-3 flex items-center justify-between gap-4 pl-2">
          <AppHeading id="mcp-grants-title" as="h2" variant="section">{{ t('mcp.grantsTitle') }}</AppHeading>
          <RefreshButton data-testid="refresh-grants" :disabled="loading || revoking" @click="loadGrants" />
        </div>
        <p v-if="loadError" role="alert" class="input-error-text px-2">{{ loadError }}</p>
        <div v-else-if="loading" role="status" class="skeleton h-20"><span class="sr-only">{{ t('mcp.loading') }}</span></div>
        <EmptyState v-else-if="grants.length === 0" icon="link" shape="cookie9" tone="violet" :title="t('mcp.empty')" />
        <ul v-else class="segmented">
          <li v-for="grant in grants" :key="grant.id" class="segmented-row mcp-grant" :data-grant-id="grant.id" :data-ended="!isActive(grant) || undefined">
            <BrandShape v-bind="isActive(grant) ? markFor(grant.client_name) : { shape: 'circle', tone: 'neutral' }" :size="44" class="mcp-mark" aria-hidden="true">{{ grant.client_name.trim().charAt(0).toUpperCase() }}</BrandShape>
            <div class="min-w-0 flex-1" :title="grant.client_id">
              <p class="break-words font-semibold">{{ grant.client_name }}</p>
              <p class="text-ink-muted">{{ grant.scope === 'admin' ? t('mcp.adminScope') : t('mcp.userScope') }} · {{ grant.read_only ? t('mcp.readOnly') : t('mcp.readWrite') }}</p>
            </div>
            <p class="mcp-times text-ink-muted">
              <span>{{ grant.last_used_at ? t('mcp.lastUsedAt', { date: formatDate(grant.last_used_at) }) : t('mcp.neverUsed') }}</span>
              <span :title="t('mcp.createdAt', { date: formatDate(grant.created_at) })">{{ t('mcp.expiresAt', { date: formatDate(grant.expires_at) }) }}</span>
            </p>
            <span class="badge" :class="isActive(grant) ? 'badge-success' : 'badge-gray'">{{ grantStatus(grant) }}</span>
            <button v-if="!grant.revoked_at" type="button" class="btn btn-secondary btn-sm" :aria-label="`${t('mcp.revoke')} ${grant.client_name}`" @click="revokeTarget = grant">{{ t('mcp.revoke') }}</button>
          </li>
        </ul>
      </section>
    </div>

    <BaseDialog :show="!!revokeTarget" :title="t('mcp.revokeTitle')" width="narrow" :close-on-escape="!revoking" :show-close-button="!revoking" @close="closeRevoke">
      <p>{{ t('mcp.revokeConfirm', { name: revokeTarget?.client_name || '' }) }}</p>
      <p v-if="revokeError" role="alert" class="input-error-text">{{ revokeError }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="revoking" @click="closeRevoke">{{ t('common.cancel') }}</button>
        <button data-testid="confirm-revoke" type="button" class="btn btn-danger" :disabled="revoking || loading" @click="revokeGrant">{{ revoking ? t('common.processing') : t('mcp.revoke') }}</button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { mcpAPI, type MCPGrant } from '@/api/mcp'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores/app'
import { formatDate } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const endpoint = ref('')
const connectionLoading = ref(false)
const connectionError = ref('')
const grants = ref<MCPGrant[]>([])
const loading = ref(false)
const loadError = ref('')
const revokeTarget = ref<MCPGrant | null>(null)
const revoking = ref(false)
const revokeError = ref('')
let unmounted = false

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}

async function loadConnection(): Promise<void> {
  if (connectionLoading.value) return
  connectionLoading.value = true
  connectionError.value = ''
  endpoint.value = ''
  try {
    const result = await mcpAPI.getConnectionConfig()
    if (!unmounted) endpoint.value = result.resource
  } catch (error) {
    if (!unmounted) connectionError.value = errorMessage(error, t('mcp.connectionLoadFailed'))
  } finally {
    connectionLoading.value = false
  }
}

function isActive(grant: MCPGrant): boolean {
  return !grant.revoked_at && !grant.invalidated && new Date(grant.expires_at).getTime() > Date.now()
}

function grantStatus(grant: MCPGrant): string {
  if (grant.revoked_at) return t('mcp.revoked')
  if (grant.invalidated) return t('mcp.invalidated')
  return isActive(grant) ? t('mcp.active') : t('mcp.expired')
}

async function loadGrants(): Promise<void> {
  if (loading.value || revoking.value) return
  loading.value = true
  loadError.value = ''
  try {
    const result = await mcpAPI.listGrants()
    if (!unmounted) grants.value = result
  } catch (error) {
    if (!unmounted) loadError.value = errorMessage(error, t('mcp.loadFailed'))
  } finally {
    loading.value = false
  }
}

function closeRevoke(): void {
  if (revoking.value) return
  revokeTarget.value = null
  revokeError.value = ''
}

async function revokeGrant(): Promise<void> {
  if (!revokeTarget.value || revoking.value || loading.value) return
  revoking.value = true
  revokeError.value = ''
  const id = revokeTarget.value.id
  try {
    await mcpAPI.revokeGrant(id)
    if (unmounted) return
    grants.value = grants.value.map(grant => grant.id === id ? { ...grant, revoked_at: new Date().toISOString() } : grant)
    revokeTarget.value = null
    appStore.showSuccess(t('mcp.revokeSuccess'))
  } catch (error) {
    if (!unmounted) revokeError.value = errorMessage(error, t('mcp.revokeFailed'))
  } finally {
    revoking.value = false
  }
}

onMounted(() => {
  void loadConnection()
  void loadGrants()
})
onBeforeUnmount(() => { unmounted = true })
</script>

<style scoped>
.mcp-page { display: grid; gap: 36px; }
.mcp-connect { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); align-items: center; gap: 28px 48px; padding: clamp(22px, 3vw, 40px); }
.mcp-endpoint { display: flex; gap: 8px; margin-top: 20px; padding: 6px; border-radius: 30px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.mcp-endpoint input { min-width: 0; min-height: 48px; flex: 1; padding: 0 8px 0 18px; background: none; font-family: var(--ritel-mono); font-size: .9375rem; text-overflow: ellipsis; outline: 0; }
.mcp-endpoint:has(input:focus-visible) { outline: 2px solid var(--ritel-focus); outline-offset: 2px; }
.mcp-steps { display: grid; gap: 14px; counter-reset: step; }
.mcp-steps li { display: grid; grid-template-columns: 32px 1fr; align-items: center; gap: 14px; counter-increment: step; }
.mcp-steps li::before { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; background: var(--ritel-violet-mid); color: var(--ritel-on-violet-container); content: counter(step); font-weight: 700; }
.mcp-grant { display: flex; align-items: center; gap: 16px; }
.mcp-mark { display: grid; flex: none; place-items: center; font-weight: 700; }
.mcp-times { display: grid; flex: none; font-size: .875rem; text-align: right; }
[data-ended] .font-semibold { color: var(--ritel-muted); }
@media (max-width: 767px) {
  .mcp-connect { grid-template-columns: minmax(0, 1fr); }
  .mcp-endpoint { flex-direction: column; padding: 6px 6px 6px; }
  .mcp-endpoint input { flex: none; padding: 0 14px; }
  .mcp-grant { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 8px 12px; padding: 16px; }
  .mcp-grant > .btn { grid-area: 2 / 3; min-height: 44px; }
  .mcp-grant > .badge { justify-self: end; white-space: normal; text-align: center; max-width: 110px; }
  .mcp-times { grid-area: 2 / 1 / 3 / 3; text-align: left; }
}
</style>
