<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAll, getModelAllowlistCandidates } from '@/api/admin/groups'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import AppIconPicker from './AppIconPicker.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { appAccess, type OAuthApp } from './appForm'

const props = defineProps<{ creating: boolean; busy: boolean; error: string; sameSettings?: boolean }>()
const form = defineModel<OAuthApp>({ required: true })
const emit = defineEmits<{ save: []; close: []; clear: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const icons = ['link', 'shield', 'key'] as const
const scopes = ['profile', 'email', 'models:read', 'inference:invoke', 'channel:read', 'usage:read', 'balance:read', 'offline_access']
const tab = ref(0)
const panel = ref<HTMLFormElement>()
const issue = ref('')
const groups = ref<Awaited<ReturnType<typeof getAll>>>([])
const failed = ref(false)
const models = ref<string[]>([])
const active = computed(() => form.value.status === 'active')
const embedded = computed(() => form.value.display_mode === 'iframe')
const access = computed(() => appAccess(form.value.allowed_scopes))
const tabs = computed(() => {
  const items = ['section_identity', 'permission']
  if (access.value.group) items.push(access.value.models ? 'section_access' : 'group_id')
  return items.map((key, value) => ({ value, label: t(`apps.${key}`) }))
})
const displayModes = computed(() => ['window', 'iframe'].map(value => ({ value, label: t(`apps.${value}`) })))
const consentModes = computed(() => [
  { value: 'confirm', label: t('apps.manual') },
  { value: 'auto', label: t('apps.auto') }
])
const levels = computed(() => ['off', 'optional', 'required'].map(value => ({ value, label: t(`apps.${value}`) })))
const ownOrigin = window.location.origin

function generateID() {
  if (form.value.client_id) return
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  form.value.client_id = 'app_' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
  clear()
}

let loadingGroups = false
async function loadGroups() {
  if (loadingGroups) return
  loadingGroups = true
  failed.value = false
  try { groups.value = await getAll() }
  catch { failed.value = true }
  finally { loadingGroups = false }
}
watch(() => access.value.group, enabled => {
  if (enabled && !groups.value.length) void loadGroups()
}, { immediate: true })
watch(() => access.value.models ? form.value.group_id : 0, async (id, _, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  models.value = []
  if (!id) return
  const values = await getModelAllowlistCandidates(id).catch(() => [])
  if (!stale) models.value = values
}, { immediate: true })

function level(scope: string) {
  return form.value.required_scopes.includes(scope) ? 'required'
    : form.value.allowed_scopes.includes(scope) ? 'optional' : 'off'
}
function setLevel(scope: string, value: string) {
  const a = form.value
  a.allowed_scopes = a.allowed_scopes.filter(s => s !== scope)
  a.required_scopes = a.required_scopes.filter(s => s !== scope)
  if (value !== 'off') a.allowed_scopes.push(scope)
  if (value === 'required') a.required_scopes.push(scope)
  clear()
}
function clear() {
  issue.value = ''
  emit('clear')
}
function selectTab(index: number) {
  tab.value = index
  if (panel.value) panel.value.scrollTop = 0
}
async function invalid(index: number, field: string, key: string) {
  selectTab(index)
  issue.value = key
  await nextTick()
  const selector = field === 'scope' ? '[data-scope] [aria-checked="true"]' : `[name="${field}"]`
  panel.value?.querySelector<HTMLElement>(selector)?.focus()
}
function origin(value: string) {
  if (!/^https:\/\/[^/]/i.test(value) || /[*#?\\\s]/.test(value)) return ''
  try {
    const url = new URL(value)
    return url.username || url.password ? '' : value.split('/').slice(0, 3).join('/')
  } catch { return '' }
}
function submit() {
  clear()
  if (props.sameSettings) return emit('save')
  const a = form.value
  if (!a.name || [...a.name].length > 72) return invalid(0, 'name', 'invalidName')
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(a.client_id)) return invalid(0, 'client_id', 'client_id_help')
  const launch = origin(a.launch_url)
  if ((active.value || a.launch_url) && !launch) return invalid(0, 'launch_url', 'invalidLaunch')
  const redirects = a.redirect_uris.map(v => v.trim()).filter(Boolean)
  if (active.value && !redirects.length) return invalid(0, 'redirect_uris', 'redirect_uris_help')
  for (const url of redirects) {
    if (!origin(url) || (embedded.value && origin(url) !== launch)) {
      return invalid(0, 'redirect_uris', embedded.value ? 'sameOrigin' : 'redirect_uris_help')
    }
  }
  const parents = a.allowed_parent_origins.map(v => v.trim()).filter(Boolean)
  if (active.value && embedded.value && !parents.length) return invalid(0, 'allowed_parent_origins', 'parent_origin_required')
  if (parents.some(p => origin(p) !== p || (embedded.value && p === launch))) {
    return invalid(0, 'allowed_parent_origins', 'allowed_parent_origins_help')
  }
  if (active.value && !a.allowed_scopes.length) return invalid(1, 'scope', 'scope_required')
  if (active.value && access.value.channel &&
    (a.allowed_scopes.includes('inference:invoke') || a.allowed_scopes.includes('models:read') || !a.auto_create_key)) {
    return invalid(1, 'scope', 'channelRequirements')
  }
  if (active.value && access.value.models && !a.group_id) return invalid(2, 'group', 'chooseGroup')
  if (active.value && access.value.models && !access.value.channel) {
    const allowed = a.allowed_models.map(v => v.trim()).filter(Boolean)
    if (!a.default_model || (allowed.length && !allowed.includes(a.default_model)) || allowed.some(m => m.includes('*'))) {
      return invalid(2, 'model', 'invalidModel')
    }
  }
  if (access.value.invoke && (!Number.isFinite(a.quota) || a.quota < 0)) return invalid(2, 'quota', 'invalidQuota')
  emit('save')
}
</script>

<template>
  <BaseDialog show width="wide" body-class="!p-0" content-class="h-[min(51rem,90dvh)]"
    :show-close-button="!busy" :close-on-escape="!busy"
    :title="creating ? t('apps.create') : t('apps.edit')" @close="!busy && emit('close')">
    <div class="flex h-full flex-col text-sm text-ink">
      <nav class="mx-4 min-w-0 sm:mx-6">
        <SegmentedControl :model-value="tab" :options="tabs" :disabled="busy" :label="t(creating ? 'apps.create' : 'apps.edit')" @update:model-value="selectTab">
          <template #default="{ option }">
            <Icon :name="icons[option.value]" size="sm" class="hidden sm:block" />{{ option.label }}
            <span v-if="option.value === 1" class="hidden tabular-nums sm:inline">{{ form.allowed_scopes.length }}</span>
          </template>
        </SegmentedControl>
      </nav>
      <form id="oauth-editor" ref="panel" novalidate class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
        @input="clear" @submit.prevent="submit">
        <fieldset :disabled="busy" class="min-w-0">
          <section v-if="tab === 0" class="grid gap-4 sm:grid-cols-2">
            <label>{{ t('apps.name') }} *
              <input v-model.trim="form.name" name="name" class="input" required :placeholder="t('apps.name_placeholder')">
            </label>
            <div class="min-w-0">
              <label for="oauth-client-id">Client ID *</label>
              <div class="relative mt-1.5">
                <input id="oauth-client-id" v-model.trim="form.client_id" name="client_id" class="input font-mono" required :disabled="!creating" :placeholder="t('apps.client_id_placeholder')">
                <button v-if="creating && !form.client_id" type="button" class="absolute inset-y-0 right-2 flex items-center gap-1 px-1 text-xs font-medium text-[var(--ritel-primary)]"
                  @click="generateID"><Icon name="refresh" size="sm" />{{ t('apps.generate') }}</button>
              </div>
            </div>
            <label>{{ t('apps.description') }}<input v-model.trim="form.description" class="input" :placeholder="t('apps.description_placeholder')"></label>
            <AppIconPicker v-model="form.icon" @update:model-value="clear">
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthAppIcons" :user-id="auth.user?.id" />
            </AppIconPicker>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-4 sm:col-span-2">
              <h3 class="font-semibold">{{ t('apps.display_mode') }}</h3>
              <SegmentedControl v-model="form.display_mode" :options="displayModes" :label="t('apps.display_mode')"
                test-id-prefix="display-mode" @update:model-value="clear" />
            </div>
            <label class="sm:col-span-2">{{ t('apps.launch_url') }} {{ active ? '*' : '' }}
              <input v-model.trim="form.launch_url" name="launch_url" class="input" type="url" :placeholder="t('apps.launch_placeholder')">
            </label>
            <div v-for="key in (['redirect_uris','allowed_parent_origins'] as const)" v-show="key === 'redirect_uris' || embedded || form.allowed_parent_origins.some(Boolean)"
              :key="key" class="space-y-2 sm:col-span-2">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <label :for="key">{{ t(`apps.${key}`) }} {{ active && (key === 'redirect_uris' || embedded) ? '*' : '' }}</label>
                <button v-if="key === 'allowed_parent_origins' && ownOrigin.startsWith('https://') && !form[key].includes(ownOrigin)"
                  type="button" class="text-[var(--ritel-primary)]" @click="form[key].push(ownOrigin); clear()">{{ t('apps.useSite') }}</button>
              </div>
              <textarea :id="key" :name="key" class="input" rows="2" :value="form[key].join('\n')"
                :placeholder="key === 'redirect_uris' ? 'https://app.example.com/oauth/callback' : 'https://console.example.com'"
                @input="form[key] = ($event.target as HTMLTextAreaElement).value.split('\n')" />
              <small>{{ t(`apps.${key}_help`) }}</small>
            </div>
          </section>
          <section v-else-if="tab === 1">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-semibold">{{ t('apps.consent_mode') }}</h3>
              <SegmentedControl v-model="form.consent_mode" :options="consentModes" :label="t('apps.consent_mode')" @update:model-value="clear" />
            </div>
            <p class="my-3 text-xs" :class="form.consent_mode === 'auto' ? 'text-[var(--ritel-orange-deep)]' : 'text-muted'">{{ t('apps.consent_help') }}</p>
            <p class="mb-2 font-medium">{{ t('apps.scope_help') }}</p>
            <button v-if="access.models" type="button" class="mb-2 flex items-center gap-2 text-[var(--ritel-primary)]" @click="selectTab(2)">
              <Icon name="key" size="sm" />{{ t('apps.configureModels') }}
            </button>
            <p v-if="!access.group" class="mb-3 text-sm text-ink-muted">{{ t('apps.loginOnly') }}</p>
            <div v-for="s in scopes" :key="s" :data-scope="s" class="flex flex-wrap items-center justify-between gap-2 py-2">
              <div class="min-w-0 flex-auto sm:basis-60">{{ t(`apps.scopes.${s}`) }}<small>{{ s }}</small></div>
              <SegmentedControl :model-value="level(s)" :options="levels" :label="`${t(`apps.scopes.${s}`)} · ${s}`"
                :test-id-prefix="`scope-${s}`" @update:model-value="setLevel(s, $event)" />
            </div>
          </section>
          <section v-else-if="access.group" class="grid gap-4 sm:grid-cols-2">
            <div class="min-w-0">
              <label for="oauth-group">{{ t('apps.group_id') }} {{ active && access.models ? '*' : '' }}</label>
              <select id="oauth-group" v-model="form.group_id" name="group" class="input mt-1.5">
                <option :value="0">{{ t('apps.noGroup') }}</option>
                <option v-if="form.group_id && !groups.some(g => g.id === form.group_id)" :value="form.group_id">#{{ form.group_id }}</option>
                <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }} · {{ g.platform }} #{{ g.id }}</option>
              </select>
              <button v-if="failed" type="button" class="text-[var(--ritel-danger)]" @click="loadGroups">{{ t('apps.retryGroups') }}</button>
            </div>
            <label v-if="access.models">{{ t('apps.default_model') }} {{ active && !access.channel ? '*' : '' }}
              <input v-model.trim="form.default_model" name="model" list="app-models" class="input" :placeholder="t('apps.default_model_placeholder')">
              <small v-if="access.channel">{{ t('apps.modelPreference') }}</small>
              <datalist id="app-models"><option v-for="m in models" :key="m" :value="m" /></datalist>
            </label>
            <label v-if="access.models && !access.channel" class="sm:col-span-2">{{ t('apps.allowed_models') }}
              <textarea class="input" rows="3" :value="form.allowed_models.join('\n')" :placeholder="t('apps.allowed_models_help')"
                @input="form.allowed_models = ($event.target as HTMLTextAreaElement).value.split('\n')" />
            </label>
            <template v-if="access.invoke">
              <SwitchField v-model="form.auto_create_key" class="sm:col-span-2" :label="t('apps.auto_create_key')"
                :hint="t('apps.auto_create_key_help')" :warning="form.auto_create_key ? undefined : t('apps.keyWarning')" @update:model-value="clear" />
              <label>{{ t('apps.quota') }}<input v-model.number="form.quota" name="quota" class="input" type="number" min="0" step="any"><small>{{ t('apps.quota_help') }}</small></label>
            </template>
          </section>
        </fieldset>
      </form>
    </div>
    <template #footer>
      <div class="w-full space-y-2 text-sm">
        <p v-if="issue || error" role="alert" class="break-words text-[var(--ritel-danger)]">{{ issue ? t(`apps.${issue}`) : error }}</p>
        <p v-if="!creating" class="text-xs" :class="sameSettings ? 'text-[var(--ritel-teal-deep)]' : 'text-[var(--ritel-orange-deep)]'">{{ t(sameSettings ? 'apps.iconSafe' : 'apps.change') }}</p>
        <div class="flex flex-wrap items-center gap-2">
          <label class="mr-auto flex items-center gap-2">
            <input v-model="form.status" name="status" type="checkbox" role="switch" :disabled="busy"
              :aria-label="t('apps.active')"
              true-value="active" false-value="disabled" @change="clear">{{ t('apps.active') }}
          </label>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button form="oauth-editor" type="submit" class="btn btn-primary gap-2" :disabled="busy"><Icon name="check" size="sm" />{{ t(creating ? 'apps.create' : 'common.save') }}</button>
        </div>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
label { @apply min-w-0 font-medium; }
label .input { @apply mt-1.5 font-normal; }
small { @apply block text-xs font-normal leading-5 text-muted; }
</style>
