<template>
  <BaseDialog show :title="t(provider ? 'matureProviders.edit' : 'matureProviders.add')" width="wide"
    :show-close-button="!saving" :close-on-escape="!saving" @close="close">
    <form :id="formId" data-testid="provider-save" @submit.prevent="save">
      <fieldset class="min-w-0 space-y-4" :disabled="saving">
        <div class="grid gap-3 sm:grid-cols-2">
          <label>{{ t('matureProviders.name') }}
            <input v-model="draft.name" data-testid="provider-name" required maxlength="120" class="input mt-1 w-full" />
          </label>
          <label>{{ t('matureProviders.siteType') }}
            <select v-model="draft.site_type" class="input mt-1 w-full" data-testid="provider-site" @change="changeAuthentication">
              <option value="sub2api">Sub2API</option>
              <option value="newapi">New API</option>
            </select>
          </label>
        </div>
        <label class="block">{{ t('matureProviders.url') }}
          <input v-model="draft.base_url" data-testid="provider-url" type="url" required placeholder="https://provider.example.com" class="input mt-1 w-full" />
        </label>
        <div class="grid gap-3 sm:grid-cols-2">
          <label>{{ t('matureProviders.authMode') }}
            <select v-model="draft.auth_mode" class="input mt-1 w-full" data-testid="provider-auth" @change="changeAuthentication">
              <option value="token">{{ t('matureProviders.token') }}</option>
              <option value="password">{{ t('matureProviders.passwordMode') }}</option>
              <option v-if="draft.site_type === 'sub2api'" value="key_probe">{{ t('matureProviders.keyProbe') }}</option>
            </select>
          </label>
          <label v-if="draft.auth_mode === 'password'">{{ t('matureProviders.account') }}
            <input v-model="draft.account" autocomplete="off" required maxlength="320" class="input mt-1 w-full" />
          </label>
          <label v-if="draft.site_type === 'newapi' && draft.auth_mode === 'token'">{{ t('matureProviders.userID') }}
            <input v-model="draft.user_id" maxlength="128" class="input mt-1 w-full" />
          </label>
        </div>
        <p v-if="draft.auth_mode === 'key_probe'" class="text-sm text-ink-muted">{{ t('matureProviders.keyProbeNote') }}</p>
        <template v-else>
          <label class="block">{{ t(draft.auth_mode === 'password' ? 'matureProviders.password' : 'matureProviders.token') }}
            <input v-model="credential" type="password" autocomplete="new-password" class="input mt-1 w-full"
              :placeholder="t(provider ? 'matureProviders.keepCredential' : 'matureProviders.optionalCredential')" />
          </label>
          <label v-if="draft.auth_mode === 'token' && draft.site_type === 'sub2api'" class="block">{{ t('matureProviders.refreshToken') }}
            <input v-model="refreshToken" type="password" autocomplete="new-password" class="input mt-1 w-full" />
          </label>
          <p class="text-sm text-ink-muted">{{ t('matureProviders.credentialNote') }}</p>
        </template>
        <div class="grid gap-3 sm:grid-cols-2">
          <label>{{ t('matureProviders.cost') }}
            <input v-model="cost" type="number" min="0" max="1000000000" step="any" class="input mt-1 w-full" />
          </label>
          <label>{{ t('matureProviders.threshold') }}
            <input v-model="threshold" type="number" min="0" max="1000000000" step="any" class="input mt-1 w-full" />
          </label>
        </div>
        <p class="text-sm text-ink-muted">{{ t('matureProviders.costNote') }}</p>
        <div v-if="shared || limitChanged" class="space-y-1">
          <div class="flex flex-wrap items-center gap-1">
            <label :for="`${formId}-limit`">{{ t('matureProviders.maxConcurrency') }}</label>
            <NewFeatureBadge v-if="shared" :notice-id="NEW_FEATURE_NOTICES.providerSharing" :user-id="auth.user?.id" />
          </div>
          <input :id="`${formId}-limit`" v-model.number="limit" type="number" inputmode="numeric" min="0" :max="maxConcurrency" step="1"
            :placeholder="t('matureProviders.unlimited')" class="input w-full" data-testid="provider-limit" />
          <p class="text-sm text-ink-muted">{{ t('matureProviders.limitNote') }}</p>
          <p v-if="!shared" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ t('matureProviders.usageFailed') }}</p>
        </div>
        <label class="block">{{ t('matureProviders.refreshInterval') }}
          <input v-model.number="draft.refresh_interval_seconds" type="number" min="0" max="86400" step="1" class="input mt-1 w-full" />
        </label>
        <p class="text-sm text-ink-muted">{{ t('matureProviders.refreshIntervalNote') }}</p>
        <SwitchField v-model="draft.suppress_low_balance_alert" :label="t('matureProviders.suppress')" />
        <label class="block">{{ t('matureProviders.notes') }}
          <textarea v-model="draft.notes" maxlength="1000" rows="2" class="input mt-1 w-full" />
        </label>
      </fieldset>
      <p v-if="error" role="alert" class="mt-3 text-sm text-[var(--ritel-danger)]">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">{{ t('matureProviders.cancel') }}</button>
      <button type="submit" :form="formId" class="btn btn-primary" :disabled="saving || (limitChanged && !shared)">{{ t('matureProviders.save') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveProvider, type MatureProvider, type ProviderInput } from '@/api/admin/matureProviders'
import BaseDialog from '@/components/common/BaseDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { hasConcurrencyField, maxConcurrency, validConcurrency } from '@/features/admin-mature-providers/providerConcurrency'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ provider: MatureProvider | null; shared?: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const formId = useId()
const saving = ref(false)
const error = ref('')
// The host mounts one editor per task. Keep its identity and revision together.
const initial = props.provider
const limit = ref<number | ''>(initial?.max_concurrency ?? '')
const limitChanged = computed(() => Number(limit.value) !== (initial?.max_concurrency ?? 0))
const draft = reactive({
  name: initial?.name ?? '',
  site_type: initial?.site_type ?? 'sub2api',
  base_url: initial?.base_url ?? '',
  notes: initial?.notes ?? '',
  refresh_interval_seconds: initial?.refresh_interval_seconds ?? 0,
  suppress_low_balance_alert: initial?.suppress_low_balance_alert ?? false,
  auth_mode: initial?.auth_mode || 'token',
  account: initial?.account ?? '',
  user_id: initial?.user_id ?? '',
})
const cost = ref<number | ''>(initial?.cost_multiplier ?? '')
const threshold = ref<number | ''>(initial?.low_balance_threshold ?? '')
const credential = ref('')
const refreshToken = ref('')

function changeAuthentication() {
  credential.value = ''
  refreshToken.value = ''
  if (draft.site_type === 'newapi' && draft.auth_mode === 'key_probe') draft.auth_mode = 'token'
}
function close() { if (!saving.value) emit('close') }
async function save() {
  if (saving.value || (limitChanged.value && !props.shared)) return
  if (props.shared && !validConcurrency(limit.value)) {
    error.value = t('matureProviders.invalidLimit')
    return
  }
  // Changing an existing identity field clears the stored credential server-side.
  // Keep hidden fields intact for unrelated edits to a legacy token/password site.
  const sameMode = initial?.site_type === draft.site_type && initial?.auth_mode === draft.auth_mode
  const keepIdentity = sameMode && draft.auth_mode !== 'key_probe'
  const input: ProviderInput = {
    ...draft,
    ...(initial && { revision: initial.revision }),
    account: keepIdentity || draft.auth_mode === 'password' ? draft.account : '',
    user_id: keepIdentity || (draft.site_type === 'newapi' && draft.auth_mode === 'token') ? draft.user_id : '',
    refresh_interval_seconds: Number(draft.refresh_interval_seconds),
    cost_multiplier: cost.value === '' ? null : Number(cost.value),
    low_balance_threshold: threshold.value === '' ? null : Number(threshold.value),
  }
  if (limitChanged.value && (!initial || hasConcurrencyField(initial))) {
    input.max_concurrency = Number(limit.value)
  }
  if (input.auth_mode === 'password' && credential.value) input.password = credential.value
  if (input.auth_mode === 'token') {
    if (credential.value) input.access_token = credential.value
    if (refreshToken.value && input.site_type === 'sub2api') input.refresh_token = refreshToken.value
  }
  saving.value = true
  error.value = ''
  try {
    await saveProvider(initial?.id ?? null, input)
    emit('saved')
  } catch (cause) {
    error.value = t((cause as { status?: number })?.status === 409 ? 'matureProviders.conflict' : 'matureProviders.failed')
  } finally {
    saving.value = false
  }
}
</script>
