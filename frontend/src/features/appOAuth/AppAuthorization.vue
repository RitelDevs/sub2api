<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { allowsParent, appRequest, embeddedRequest, fromEmbeddedApp, type AppLaunch } from '@/utils/embedded-url'
import AppHeading from '@/components/common/AppHeading.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import { appAccess } from './appForm'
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
const embedded = computed(() => props.client !== undefined)
const auth = useAuthStore()
const user = auth.user?.id
const route = useRoute()
const { t } = useI18n()
const app = ref<AppLaunch>()
const frame = ref<HTMLIFrameElement>()
const preview = ref<Preview>()
const scopes = computed(() => preview.value?.scope.trim().split(/\s+/).filter(Boolean) ?? [])
const billable = computed(() => appAccess(scopes.value).invoke)
const busy = ref(false)
const phase = ref<'loading' | 'window' | 'connecting' | 'authorizing' | 'confirm' | 'entering' | 'running' | 'failed'>('loading')
const errorKey = ref('apps.requestError')
let timer: number | undefined
let closed = false
let callback = ''
let state = ''
let waitForReady = false
let pendingNavigation = ''

function waitForFrame(step: 'connecting' | 'entering') {
  window.clearTimeout(timer)
  phase.value = step
  timer = window.setTimeout(() => fail({ reason: 'launchTimeout' }), 15000)
}
function reload() {
  window.location.reload()
}
function fail(error: unknown = { reason: 'error' }) {
  if (closed) return
  window.clearTimeout(timer)
  const reason = (error as { reason?: string })?.reason
  if (reason && ['group_unavailable', 'model_unavailable', 'app_disabled', 'invalid_scope',
    'error', 'app_not_found', 'embedError', 'accountChanged', 'launchTimeout', 'startupFailed'].includes(reason)) {
    errorKey.value = `apps.${reason}`
  }
  phase.value = 'failed'
}

function finishLaunch() {
  if (current() && phase.value === 'entering' && pendingNavigation && frame.value?.src === pendingNavigation) {
    window.clearTimeout(timer)
    phase.value = 'running'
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
    if (!embedded.value) window.location.replace(target.href)
    else if (frame.value && app.value?.redirect_uris.includes(callback)) {
      waitForReady = waitForReady && approved
      waitForFrame('entering')
      pendingNavigation = target.href
      frame.value.src = target.href
    }
    else throw Error()
  } catch (error) { fail(error) }
  finally { busy.value = false }
}
async function start(req: ReturnType<typeof appRequest>) {
  if (!req || !current()) return fail()
  if (busy.value || preview.value) return
  window.clearTimeout(timer)
  phase.value = 'authorizing'
  pendingNavigation = ''
  busy.value = true
  callback = req.redirect_uri
  state = req.state
  try {
    const { data } = await apiClient.post<Preview>('/app-oauth/preview', req)
    if (!current()) return
    preview.value = data
    if (data.needs_confirmation) phase.value = 'confirm'
    else {
      busy.value = false
      await decide(true)
    }
  } catch (error) { fail(error) }
  finally { busy.value = false }
}
function receive(event: MessageEvent) {
  if (!app.value || !frame.value || !current()) return
  if (phase.value === 'entering' && waitForReady) {
    if (!fromEmbeddedApp(event, frame.value.contentWindow, app.value) ||
        event.data?.client_id !== app.value.client_id || event.data.state !== state) return
    if (event.data.type === 'app.oauth.ready') finishLaunch()
    if (event.data.type === 'app.oauth.failed') fail({ reason: 'startupFailed' })
    return
  }
  if (phase.value !== 'connecting' && phase.value !== 'running') return
  const request = embeddedRequest(event, frame.value.contentWindow, app.value)
  if (request) {
    waitForReady = event.data.wait_for_ready === true
    void start(request)
  }
}
function close() {
  window.clearTimeout(timer)
  closed = true
  if (app.value && frame.value) {
    frame.value.contentWindow?.postMessage({ type: 'app.oauth.logout', client_id: app.value.client_id }, new URL(app.value.launch_url).origin)
    frame.value.src = 'about:blank'
  }
  app.value = undefined
  preview.value = undefined
}
function accountChanged() {
  fail({ reason: 'accountChanged' })
  close()
}
watch(() => auth.user?.id, accountChanged)
function storage(e: StorageEvent) {
  if (!e.key || e.key === 'auth_token' && !e.newValue) return accountChanged()
  if (e.key !== 'auth_user') return
  try {
    if (!e.newValue || JSON.parse(e.newValue).id !== user) accountChanged()
  } catch { accountChanged() }
}
onMounted(async () => {
  window.addEventListener('storage', storage)
  if (window.top !== window.self || !current()) return fail()
  if (props.client === undefined) return start(appRequest(route.query))
  if (!props.client) return fail({ reason: 'app_not_found' })
  try {
    const { data } = await apiClient.get<AppLaunch>(`/app-oauth/apps/${encodeURIComponent(props.client)}`)
    if (!current()) return
    if (data.client_id !== props.client) return fail({ reason: 'app_not_found' })
    if (new URL(data.launch_url).protocol !== 'https:') return fail()
    app.value = data
    if (data.display_mode === 'window') {
      phase.value = 'window'
      return
    }
    if (data.display_mode !== 'iframe' || !allowsParent(data) || !data.redirect_uris?.length) {
      return fail({ reason: 'embedError' })
    }
    window.addEventListener('message', receive)
    waitForFrame('connecting')
  } catch (error) { fail(error) }
})
onBeforeUnmount(() => {
  window.removeEventListener('message', receive)
  window.removeEventListener('storage', storage)
  close()
})
</script>

<template>
  <component :is="embedded ? 'div' : AuthLayout" :class="{ 'embedded-app': embedded }">
    <div v-if="app && phase !== 'window' && phase !== 'failed'" class="mb-4 flex flex-wrap justify-end gap-2">
      <button v-if="phase === 'running'" type="button" class="btn btn-secondary" @click="reload">{{ t('apps.reloadPage') }}</button>
      <a class="btn btn-secondary min-w-0" :href="app.launch_url" target="_blank" rel="noopener noreferrer">
        <AppIcon :value="app.icon" size="sm" /><span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{{ t('apps.open') }} {{ app.name }}</span>
      </a>
    </div>
    <section v-if="phase === 'window' || phase === 'failed'" class="consent justify-items-center text-center" :class="{ 'card card-body': embedded }">
      <AppIcon v-if="app" :value="app.icon" size="lg" />
      <AppHeading :as="embedded ? 'h2' : 'h1'" variant="auth" class="min-w-0">{{ app?.name || t('mcp.consentFailedTitle') }}</AppHeading>
      <p v-if="phase === 'failed'" role="alert" class="input-error-text">{{ t(errorKey) }}</p>
      <p v-else class="text-ink-muted">{{ t('apps.windowHint') }}</p>
      <div class="flex flex-wrap justify-center gap-2">
        <button v-if="phase === 'failed' && client" type="button" class="btn btn-secondary" @click="reload">{{ t('apps.reloadPage') }}</button>
        <a v-if="app" class="btn btn-primary" :href="app.launch_url" target="_blank" rel="noopener noreferrer">
          <Icon name="externalLink" size="sm" aria-hidden="true" />{{ t('apps.open') }}
        </a>
        <a v-if="!embedded" class="btn btn-secondary" href="/settings/app-grants">{{ t('apps.grants') }}</a>
      </div>
    </section>
    <section v-else-if="phase === 'confirm' && preview" class="consent" :aria-busy="busy">
      <div class="flex items-center gap-3">
        <AppIcon :value="preview.icon" />
        <AppHeading :as="embedded ? 'h2' : 'h1'" variant="auth">{{ preview.name }} {{ t('mcp.consentTitle') }}</AppHeading>
      </div>
      <p v-if="preview.description">{{ preview.description }}</p>
      <div class="return-address">
        <p class="text-sm text-ink-muted">{{ t('mcp.returnAddress') }}</p>
        <strong>{{ callback }}</strong>
      </div>
      <ul class="segmented" :aria-label="t('apps.permission')">
        <li v-for="scope in scopes" :key="scope" class="flex items-center gap-3 px-5 py-3"><Icon name="check" size="sm" class="shrink-0" aria-hidden="true" />{{ t(`apps.scopes.${scope}`) }}</li>
      </ul>
      <div v-if="billable" class="card-tone-orange billing">
        <p>{{ t('apps.cost') }}</p>
        <strong>{{ t(`apps.${preview.billing_mode}`) }} · {{ t('apps.group_id') }} #{{ preview.group_id }}<template v-if="preview.default_model"> · {{ preview.default_model }}</template></strong>
        <p>{{ t('apps.quota') }} {{ preview.quota || t('apps.unlimited') }}</p>
      </div>
      <p v-if="auth.user?.email" class="text-center text-ink-muted">{{ t('mcp.signedInAs', { email: auth.user.email }) }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn btn-secondary flex-1" :disabled="busy" @click="decide(false)">{{ t('mcp.deny') }}</button>
        <button type="button" class="btn btn-primary flex-1" :disabled="busy" @click="decide(true)">{{ t('apps.authorize') }}</button>
      </div>
    </section>
    <p v-else-if="phase !== 'running'" role="status" class="m-auto flex items-center justify-center gap-3 text-ink-muted [overflow-wrap:anywhere]">
      <span class="spinner shrink-0" aria-hidden="true" />{{ t(`apps.${phase}`, { name: app?.name }) }}
    </p>
    <iframe v-if="app?.display_mode === 'iframe' && phase !== 'failed'"
      v-show="phase === 'running'" ref="frame" class="min-h-0 w-full flex-1 border-0" :title="app.name" @load="!waitForReady && finishLaunch()"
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
