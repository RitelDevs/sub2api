<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { appRequest, embeddedRequest, type AppLaunch } from '@/utils/embedded-url'
import AppHeading from '@/components/common/AppHeading.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import AppIcon from './AppIcon.vue'

interface Preview {
  name: string
  icon?: string
  description: string
  scope: string
  quota: number
  default_model: string
  group_id: number
  request_id: string
  billing_mode: string
  needs_confirmation: boolean
}
const props = defineProps<{ client?: string }>()
const auth = useAuthStore()
const locationOrigin = window.location.origin
const user = auth.user?.id
const route = useRoute()
const { t } = useI18n()
const app = ref<AppLaunch>()
const frame = ref<HTMLIFrameElement>()
const preview = ref<Preview>()
const scopes = computed(() => preview.value?.scope.trim().split(/\s+/).filter(Boolean) ?? [])
const busy = ref(false)
const failed = ref(false)
const ready = ref(false)
const errorKey = ref('apps.error')
function fail(error: unknown) {
  const reason = (error as { reason?: string })?.reason
  if (reason && ['group_unavailable', 'model_unavailable', 'app_disabled', 'invalid_scope'].includes(reason)) {
    errorKey.value = `apps.${reason}`
  }
  failed.value = true
}
let closed = false
let callback = ''
let state = ''
let pendingNavigation = ''

function loaded() {
  if (current() && pendingNavigation && frame.value?.src === pendingNavigation) {
    ready.value = true
    pendingNavigation = ''
  }
}

function current() {
  return !closed && !!user && auth.user?.id === user
}
async function decide(approved: boolean) {
  if (!current() || !preview.value || busy.value) return
  busy.value = true
  try {
    const { data } = await apiClient.post<{callback_url: string}>('/app-oauth/decision', {
      request_id: preview.value.request_id, approved
    })
    if (!current()) return
    const target = new URL(data.callback_url)
    if (target.searchParams.get('state') !== state || data.callback_url.split('?')[0] !== callback) throw Error()
    preview.value = undefined
    if (!props.client) window.location.replace(target.href)
    else if (frame.value && app.value?.redirect_uris.includes(callback)) {
      pendingNavigation = target.href
      frame.value.src = target.href
    }
    else throw Error()
  } catch (error) { fail(error) }
  finally { busy.value = false }
}
async function start(req: ReturnType<typeof appRequest>) {
  if (!req || !current()) { failed.value = true; return }
  if (busy.value || preview.value || failed.value) return
  ready.value = false
  pendingNavigation = ''
  busy.value = true
  callback = req.redirect_uri
  state = req.state
  try {
    const { data } = await apiClient.post<Preview>('/app-oauth/preview', req)
    if (!current()) return
    preview.value = data
    if (!data.needs_confirmation) {
      busy.value = false
      await decide(true)
    }
  } catch (error) { fail(error) }
  finally { busy.value = false }
}
function receive(event: MessageEvent) {
  if (!app.value || !frame.value) return
  const request = embeddedRequest(event, frame.value.contentWindow, app.value)
  if (request) void start(request)
}
function close() {
  closed = true
  if (app.value && frame.value) {
    frame.value.contentWindow?.postMessage({ type: 'app.oauth.logout', client_id: app.value.client_id }, new URL(app.value.launch_url).origin)
    frame.value.src = 'about:blank'
  }
  app.value = undefined
  preview.value = undefined
}
function storage(e: StorageEvent) {
  if (!e.key || e.key === 'auth_token' && !e.newValue) return close()
  if (e.key !== 'auth_user') return
  try {
    if (!e.newValue || JSON.parse(e.newValue).id !== user) close()
  } catch { close() }
}
onMounted(async () => {
  window.addEventListener('storage', storage)
  if (window.top !== window.self) { failed.value = true; return }
  if (!props.client) return start(appRequest(route.query))
  window.addEventListener('message', receive)
  try {
    const { data } = await apiClient.get<AppLaunch>(`/app-oauth/apps/${encodeURIComponent(props.client)}`)
    if (!current()) return
    if (data.client_id !== props.client) { failed.value = true; return }
    app.value = data
  } catch (error) { fail(error) }
})
onBeforeUnmount(() => {
  window.removeEventListener('message', receive)
  window.removeEventListener('storage', storage)
  close()
})
</script>

<template>
  <component :is="client ? 'div' : AuthLayout" :class="{ 'embedded-app': client }">
    <a v-if="app" class="btn btn-secondary mb-4 self-end" :href="app.launch_url" target="_blank" rel="noopener noreferrer"><AppIcon :value="app.icon" size="sm" />{{ t('apps.open') }} {{ app.name }}</a>
    <section v-if="failed" class="consent">
      <AppHeading :as="client ? 'h2' : 'h1'" variant="auth">{{ t('mcp.consentFailedTitle') }}</AppHeading>
      <p role="alert" class="input-error-text">{{ t(errorKey) }}</p>
      <a v-if="!client" class="btn btn-secondary" href="/settings/app-grants">{{ t('apps.grants') }}</a>
    </section>
    <section v-else-if="preview?.needs_confirmation" class="consent" :aria-busy="busy">
      <div class="flex items-center gap-3">
        <AppIcon :value="preview.icon" />
        <AppHeading :as="client ? 'h2' : 'h1'" variant="auth">{{ preview.name }} {{ t('mcp.consentTitle') }}</AppHeading>
      </div>
      <p v-if="preview.description">{{ preview.description }}</p>
      <div class="return-address">
        <p class="text-sm text-ink-muted">{{ t('mcp.returnAddress') }}</p>
        <strong>{{ callback }}</strong>
      </div>
      <ul class="segmented" :aria-label="t('apps.permission')">
        <li v-for="scope in scopes" :key="scope" class="flex items-center gap-3 px-5 py-3"><Icon name="check" size="sm" class="shrink-0" aria-hidden="true" />{{ t(`apps.scopes.${scope}`) }}</li>
      </ul>
      <div v-if="scopes.includes('inference:invoke')" class="card-tone-orange billing">
        <p>{{ t('apps.cost') }}</p>
        <strong>{{ t(`apps.${preview.billing_mode}`) }} · {{ t('apps.group_id') }} #{{ preview.group_id }} · {{ preview.default_model }}</strong>
        <p>{{ t('apps.quota') }} {{ preview.quota || t('apps.unlimited') }}</p>
      </div>
      <p v-if="auth.user?.email" class="text-center text-ink-muted">{{ t('mcp.signedInAs', { email: auth.user.email }) }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn btn-secondary flex-1" :disabled="busy" @click="decide(false)">{{ t('mcp.deny') }}</button>
        <button type="button" class="btn btn-primary flex-1" :disabled="busy" @click="decide(true)">{{ t('apps.authorize') }}</button>
      </div>
    </section>
    <div v-else-if="!ready && (!app || app.display_mode === 'iframe' && app.allowed_parent_origins.includes(locationOrigin))" class="skeleton h-36" role="status" :aria-label="t('mcp.consentLoading')" />
    <iframe v-if="app?.display_mode === 'iframe' && app.allowed_parent_origins.includes(locationOrigin)"
      v-show="ready && !preview && !failed" ref="frame" class="min-h-0 w-full flex-1 border-0" :title="app.name" @load="loaded"
      referrerpolicy="no-referrer" :src="app.launch_url" sandbox="allow-forms allow-scripts allow-same-origin allow-downloads allow-popups" />
  </component>
</template>

<style scoped>
.embedded-app { display: flex; flex-direction: column; min-height: 65dvh; height: 100%; }
.consent { display: grid; gap: 18px; overflow-wrap: anywhere; }
.embedded-app .consent { width: min(100%, 520px); margin: auto; }
.billing { display: grid; gap: 6px; padding: 18px 20px; border-radius: 26px; }
.return-address strong { font-family: var(--ritel-mono); font-size: .9375rem; }
</style>
