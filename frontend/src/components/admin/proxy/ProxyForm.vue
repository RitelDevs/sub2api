<template>
  <BaseDialog :show="true" :title="title" :show-close-button="!saving" :close-on-escape="!saving" @close="close">
    <div v-if="!proxy" class="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <SegmentedControl v-model="mode" :label="title" :disabled="saving" class="proxy-modes min-w-0"
        :options="[{ value: 'standard', label: t('admin.proxies.standardAdd') }, { value: 'batch', label: t('admin.proxies.batchAdd') }] as const" />
      <ProxyAdBanner class="min-h-11" />
    </div>
    <form :id="formId" :aria-busy="saving" @submit.prevent="submit">
      <fieldset :disabled="saving" class="min-w-0 space-y-4">
        <ProxyBatchInput v-if="batch" v-model="batchInput" :result="batchResult" />
        <template v-else>
          <div class="grid min-w-0 gap-4 sm:grid-cols-2">
            <label class="min-w-0">
              <span class="input-label">{{ t('admin.proxies.name') }}</span>
              <input :id="`${id}-name`" v-model="form.name" type="text" class="input" required autocomplete="off"
                :aria-invalid="invalid === 'name'" :placeholder="t('admin.proxies.enterProxyName')" />
            </label>
            <div v-if="native" data-testid="ipv6-locked" class="min-w-0">
              <code class="break-all text-sm">{{ native }}</code>
              <p class="input-hint">{{ t('admin.proxies.nativeIpv6.locked') }}</p>
            </div>
            <template v-else>
              <label class="min-w-0">
                <span class="input-label">{{ t('admin.proxies.protocol') }}</span>
                <select v-model="form.protocol" class="input" :disabled="managed">
                  <option v-for="protocol in protocols" :key="protocol" :value="protocol">{{ t(`admin.proxies.protocols.${protocol}`) }}</option>
                </select>
              </label>
              <label class="min-w-0">
                <span class="input-label">{{ t('admin.proxies.host') }}</span>
                <input :id="`${id}-host`" v-model="form.host" type="text" class="input" required :disabled="managed"
                  :aria-invalid="invalid === 'host'" :placeholder="t('admin.proxies.form.hostPlaceholder')" autocomplete="off" />
              </label>
              <label class="min-w-0">
                <span class="input-label">{{ t('admin.proxies.port') }}</span>
                <input :id="`${id}-port`" v-model.number="form.port" type="number" class="input" required min="1" max="65535"
                  :aria-invalid="invalid === 'port'" :disabled="managed" inputmode="numeric" :placeholder="t('admin.proxies.form.portPlaceholder')" />
              </label>
              <label class="min-w-0">
                <span class="input-label">{{ t('admin.proxies.username') }}</span>
                <input v-model="form.username" type="text" class="input" autocomplete="off" :disabled="managed" />
              </label>
              <div class="min-w-0">
                <label class="input-label" :for="`${id}-password`">{{ t('admin.proxies.password') }}</label>
                <div class="relative">
                  <input :id="`${id}-password`" v-model="form.password" :type="passwordVisible ? 'text' : 'password'"
                    class="input pr-12" :disabled="managed" autocomplete="new-password" @input="form.passwordDirty = true"
                    :placeholder="proxy && !form.passwordDirty ? t('admin.proxies.leaveEmptyToKeep') : undefined" />
                  <button type="button" class="password-toggle" :disabled="managed" @click="passwordVisible = !passwordVisible"
                    :aria-label="t(passwordVisible ? 'consoleFields.hidePassword' : 'consoleFields.showPassword')">
                    <Icon :name="passwordVisible ? 'eyeOff' : 'eye'" size="md" />
                  </button>
                </div>
              </div>
            </template>
          </div>
          <label v-if="proxy" class="block">
            <span class="input-label">{{ t('admin.proxies.status') }}</span>
            <select v-model="form.status" class="input">
              <option v-for="status in editableStatuses" :key="status" :value="status">{{ t(`admin.accounts.status.${status}`) }}</option>
            </select>
          </label>
          <template v-if="!native">
            <fieldset class="min-w-0 space-y-2">
              <legend class="input-label">{{ t('admin.proxies.expiresAt') }}</legend>
              <div class="flex flex-wrap gap-2">
                <button v-for="days in expiryPresets" :key="days" type="button" class="chip" :aria-pressed="expiresDays === days" @click="expiresDays = days">
                  {{ t('admin.proxies.nDays', { days }) }}
                </button>
              </div>
              <div class="grid min-w-0 gap-2 sm:grid-cols-2">
                <label class="min-w-0">
                  <span class="sr-only">{{ t('admin.proxies.expiryDaysPlaceholder') }}</span>
                  <input v-model.number="expiresDays" type="number" min="0" :max="maxDays" class="input" inputmode="numeric"
                    :placeholder="t('admin.proxies.neverExpires')" />
                </label>
                <label class="min-w-0">
                  <span class="sr-only">{{ t('admin.proxies.expiresAt') }}</span>
                  <input v-model="form.expires_at" type="date" max="9999-12-31" class="input min-w-0" />
                </label>
              </div>
              <p class="input-hint">{{ t('admin.proxies.expiryDaysPlaceholder') }}</p>
            </fieldset>
            <label class="block">
              <span class="input-label">{{ t('admin.proxies.fallbackMode') }}</span>
              <select v-model="form.fallback_mode" class="input" :aria-describedby="`${id}-hint`">
                <option value="none">{{ t('admin.proxies.fallbackNone') }}</option>
                <option value="proxy">{{ t('admin.proxies.fallbackProxy') }}</option>
                <option value="direct">{{ t('admin.proxies.fallbackDirect') }}</option>
              </select>
            </label>
            <ProxyBackupSelect v-if="form.fallback_mode === 'proxy'" :id="`${id}-backup`" v-model="form.backup_proxy_id"
              :exclude="proxy?.id" :disabled="saving" :invalid="invalid === 'backup'" />
            <p :id="`${id}-hint`" class="input-hint">{{ t('admin.proxies.fallbackModeHint') }}</p>
          </template>
        </template>
      </fieldset>
    </form>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">{{ t('common.cancel') }}</button>
        <button type="submit" :form="formId" class="btn btn-primary" :disabled="saving || (batch && !batchResult.valid)">
          <LoadingSpinner v-if="saving" size="sm" color="white" />{{ submitLabel }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ProxyAdBanner from '@/components/common/ProxyAdBanner.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import type { Proxy } from '@/types'
import { formatProxyUrl } from '@/utils/proxyUrl'
import { formatLocalDate } from '@/utils/dateRange'
import ProxyBackupSelect from './ProxyBackupSelect.vue'
import ProxyBatchInput from './ProxyBatchInput.vue'
import { parseProxyBatchInput, protocols } from './proxyUrl'
import {
  addDaysToBase, createProxyDraft, daysFromBase, editableStatuses, expiryPresets,
  proxySubmission, validateProxyDraft, type ProxySubmission,
} from './proxyForm'

const props = defineProps<{ proxy?: Proxy; saving: boolean }>()
const emit = defineEmits<{ close: []; submit: [value: ProxySubmission] }>()
const { t } = useI18n()
const app = useAppStore()
const id = useId()
const formId = props.proxy ? 'edit-proxy-form' : 'create-proxy-form'
const title = computed(() => t(props.proxy ? 'admin.proxies.editProxy' : 'admin.proxies.createProxy'))
const native = props.proxy?.protocol === 'ipv6' ? formatProxyUrl(props.proxy) : ''
const managed = !!props.proxy?.mihomo_node_id
const form = reactive(createProxyDraft(props.proxy))
const passwordVisible = ref(false)
const mode = ref<'standard' | 'batch'>('standard')
const batch = computed(() => mode.value === 'batch')
const batchInput = ref('')
const batchResult = computed(() => parseProxyBatchInput(batchInput.value))
const base = formatLocalDate(props.proxy?.created_at ? new Date(props.proxy.created_at) : new Date())
const maxDays = daysFromBase(base, '9999-12-31') ?? undefined
const expiresDays = computed<number | null>({
  get: () => daysFromBase(base, form.expires_at),
  set: days => { form.expires_at = addDaysToBase(base, days) },
})
const submitLabel = computed(() => {
  if (batch.value) return props.saving ? t('admin.proxies.importing') : t('admin.proxies.importProxies', { count: batchResult.value.valid })
  if (props.proxy) return t(props.saving ? 'admin.proxies.updating' : 'common.update')
  return t(props.saving ? 'admin.proxies.creating' : 'common.create')
})
const attempted = ref(false)
const validation = computed(() => validateProxyDraft(form, props.proxy))
const invalid = computed(() => attempted.value ? validation.value?.field : undefined)

function close() {
  if (!props.saving) emit('close')
}
function submit() {
  if (props.saving) return
  if (batch.value) {
    if (batchResult.value.valid) emit('submit', { kind: 'batch', data: batchResult.value.proxies })
    return
  }
  attempted.value = true
  const error = validation.value
  if (error) {
    app.showError(t(error.message))
    document.getElementById(`${id}-${error.field}`)?.focus()
    return
  }
  emit('submit', proxySubmission(form, props.proxy))
}
</script>

<style scoped>
@media (max-width: 389px) {
  .proxy-modes :deep(button) { padding-inline: 12px; }
}
</style>
