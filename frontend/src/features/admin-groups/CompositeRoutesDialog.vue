<template>
  <BaseDialog :show="true" :title="label('titleWithGroup', { name: group.name })" width="wide" @close="emit('close')">
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.compositeAccountPool" :user-id="auth.user?.id" />
    <div class="grid min-w-0 gap-5 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
      <section class="min-w-0">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <AppHeading variant="subsection" as="h3">{{ label('routes') }}</AppHeading>
          <div ref="toolbar" class="flex flex-wrap items-center gap-2">
            <RefreshButton :spinning="loading" :disabled="loading" @click="emit('refresh')" />
            <button type="button" class="btn btn-tonal lg:hidden" :disabled="saving" @click="select()">{{ label('addRoute') }}</button>
          </div>
        </div>
        <DataTable :data="routes" :columns="columns" :loading="loading" row-key="id" :actions-count="2"
          :toolbar-target="toolbar" column-order-key="admin-group-composite-routes" :row-attrs="row => ({ class: !row.enabled ? 'opacity-60' : undefined })">
          <template #cell-public_model="{ row }">
            <div class="break-all font-medium">{{ row.public_model }}</div>
            <StatusBadge :status="row.match_type" :label="label(`match.${row.match_type}`)" />
            <StatusBadge v-if="!row.enabled" status="inactive" tone="danger" :label="t('admin.accounts.status.inactive')" />
          </template>
          <template #cell-target="{ row }">
            <PlatformIcon :platform="row.target_platform" size="xs" /> {{ platformName(row.target_platform) }}
            <div class="break-all text-xs text-ink-muted">{{ row.upstream_model || row.public_model }}</div>
          </template>
          <template #cell-scope="{ row }">
            {{ endpointName(row.endpoint) }}
            <div class="text-xs text-ink-muted">{{ label('priority') }} {{ row.priority }}</div>
          </template>
          <template #cell-actions="{ row }">
            <div class="flex justify-end gap-1">
              <button type="button" class="btn btn-ghost btn-icon" :disabled="saving" :title="t('common.edit')" :aria-label="t('common.edit')" @click.stop="select(row)">
                <Icon name="edit" size="sm" />
              </button>
              <button type="button" class="btn btn-ghost btn-icon" :disabled="saving" :title="t('common.delete')" :aria-label="t('common.delete')" @click.stop="emit('remove', row)">
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </template>
          <template #empty><p class="text-sm text-ink-muted">{{ label('empty') }}</p></template>
        </DataTable>
      </section>
      <section class="min-w-0 space-y-4">
        <form @submit.prevent="emit('save')">
          <fieldset class="min-w-0 space-y-3" :disabled="saving">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <AppHeading variant="subsection" as="h3">{{ label(editingId ? 'editRoute' : 'addRoute') }}</AppHeading>
              <button v-if="editingId" type="button" class="btn btn-ghost" @click="emit('edit')">{{ t('common.cancel') }}</button>
            </div>
            <label class="block"><span class="input-label">{{ label('publicModel') }}</span>
              <input ref="modelInput" v-model.trim="form.public_model" class="input" type="text" required placeholder="openrouter/gpt-5" />
            </label>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="min-w-0"><span class="input-label">{{ label('matchType') }}</span>
                <select v-model="form.match_type" class="input">
                  <option value="exact">{{ label('match.exact') }}</option><option value="prefix">{{ label('match.prefix') }}</option>
                </select>
              </label>
              <label class="min-w-0"><span class="input-label">{{ label('endpoint') }}</span>
                <select v-model="form.endpoint" class="input">
                  <option v-for="item in endpoints" :key="item" :value="item">{{ endpointName(item) }}</option>
                </select>
              </label>
              <div class="min-w-0">
                <label :for="platformId" class="input-label">{{ label('targetPlatform') }}</label>
                <Select :id="platformId" v-model="form.target_platform" searchable :options="CONCRETE_PLATFORM_OPTIONS" :aria-label="label('targetPlatform')" />
              </div>
              <label class="min-w-0"><span class="input-label">{{ label('priority') }}</span>
                <input v-model.number="form.priority" type="number" min="1" step="1" class="input" />
              </label>
            </div>
            <label class="block"><span class="input-label">{{ label('upstreamModel') }}</span>
              <input v-model.trim="form.upstream_model" class="input" placeholder="gpt-5" />
              <span class="input-hint">{{ label('upstreamModelHint') }}</span>
            </label>
            <label class="block"><span class="input-label">{{ label('notes') }}</span>
              <textarea v-model.trim="form.notes" class="input" rows="2" />
            </label>
            <SwitchField v-model="form.enabled" :label="label('enabled')" />
            <button type="submit" class="btn btn-primary" :disabled="saving">{{ t(editingId ? 'common.update' : 'common.create') }}</button>
          </fieldset>
        </form>
        <details>
          <summary class="rounded-2xl bg-surface-2 pl-4 font-medium">{{ label('preview') }}</summary>
          <form class="mt-3 space-y-3" @submit.prevent="preview">
            <label class="block"><span class="input-label">{{ t('consoleFields.model') }}</span>
              <input v-model.trim="model" class="input" placeholder="openrouter/gpt-5" required />
            </label>
            <div class="flex items-end gap-2">
              <label class="min-w-0 flex-1"><span class="input-label">{{ label('endpoint') }}</span>
                <select v-model="endpoint" class="input">
                  <option v-for="item in endpoints" :key="item" :value="item">{{ endpointName(item) }}</option>
                </select>
              </label>
              <button type="submit" class="btn btn-tonal" :disabled="previewing || !model">{{ label('preview') }}</button>
            </div>
            <div v-if="decision" role="status" class="space-y-2 rounded-2xl bg-surface-2 p-3 text-sm">
              <StatusBadge :status="decision.matched ? 'success' : 'danger'" :label="label(decision.matched ? 'matched' : 'notMatched')" />
              {{ sourceName(decision.source) }}
              <template v-if="decision.matched">
                <p v-if="decision.candidate_platforms?.length">{{ label('candidatePlatforms') }} {{ decision.candidate_platforms.map(platformName).join(', ') }}</p>
                <p v-else>{{ label('targetPlatform') }} {{ platformName(decision.target_platform) }}</p>
                <p>{{ label('upstreamModel') }} {{ decision.upstream_model || decision.public_model }}</p>
              </template>
              <p v-else>{{ decision.reason }}</p>
            </div>
          </form>
        </details>
      </section>
    </div>
    <template #footer><button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button></template>
  </BaseDialog>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, nextTick, onScopeDispose, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import type { AdminGroup, CompositeModelRoute, CompositeRouteDecision, CompositeRouteEndpoint } from '@/types'
import { platformLabel } from '@/utils/platformColors'
import { extractApiErrorMessage } from '@/utils/apiError'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import type { RouteDraft } from './useCompositeRoutes'

const props = defineProps<{ group: AdminGroup, routes: CompositeModelRoute[], loading: boolean, saving: boolean, editingId?: number }>()
const form = defineModel<RouteDraft>({ required: true })
const emit = defineEmits<{ close: [], refresh: [], save: [], edit: [route?: CompositeModelRoute], remove: [route: CompositeModelRoute] }>()
const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const toolbar = ref<HTMLElement>()
const modelInput = ref<HTMLInputElement>()
const platformId = useId()
const label = (key: string, params = {}) => t(`admin.groups.compositeRoutes.${key}`, params)
const columns = computed(() => [
  { key: 'public_model', label: label('publicModel'), primary: true },
  { key: 'target', label: label('target'), primary: true },
  { key: 'scope', label: label('scope'), primary: true },
  { key: 'actions', label: t('admin.groups.columns.actions'), primary: true },
])
const endpointKeys: Record<CompositeRouteEndpoint, string> = {
  any: 'any', messages: 'messages', count_tokens: 'countTokens', responses: 'responses',
  chat_completions: 'chatCompletions', embeddings: 'embeddings', images: 'images', gemini: 'gemini',
}
const endpoints = Object.keys(endpointKeys) as CompositeRouteEndpoint[]
const endpointName = (key: CompositeRouteEndpoint) => label(`endpoints.${endpointKeys[key]}`)
const platformName = (platform: string) => platform ? t(`admin.groups.platforms.${platform}`, platformLabel(platform)) : '—'
function sourceName(source: string) {
  const keys: Record<string, string> = { route: 'route', account_model: 'accountModel', account_pool: 'accountPool', detector: 'detector' }
  return keys[source] ? label(`sources.${keys[source]}`) : source || '—'
}
async function select(route?: CompositeModelRoute) {
  emit('edit', route)
  await nextTick()
  modelInput.value?.focus()
}

const model = ref('')
const endpoint = ref<CompositeRouteEndpoint>('any')
const decision = ref<CompositeRouteDecision>()
const previewing = ref(false)
let revision = 0
watch([model, endpoint, () => props.routes], () => {
  revision++
  decision.value = undefined
  previewing.value = false
}, { flush: 'sync' })
onScopeDispose(() => { revision++ })
async function preview() {
  if (!model.value || previewing.value) return
  const token = ++revision
  previewing.value = true
  try {
    const result = await adminAPI.groups.previewCompositeRoute(props.group.id, { model: model.value, endpoint: endpoint.value })
    if (token === revision) decision.value = result
  } catch (error) {
    if (token === revision) app.showError(extractApiErrorMessage(error, label('failedToPreview')))
  } finally {
    if (token === revision) previewing.value = false
  }
}
</script>
