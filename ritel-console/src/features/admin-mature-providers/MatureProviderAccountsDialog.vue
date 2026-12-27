<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAll as getGroups } from '@/api/admin/groups'
import {
  addProviderAccounts, providerAccountPlatforms, type AddProviderAccountResult,
  type AddProviderAccountsInput, type MatureProvider,
} from '@/api/admin/matureProviders'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useAuthStore } from '@/stores/auth'
import type { AdminGroup } from '@/types'
import { platformLabel } from '@/utils/platformColors'
import { maxConcurrency, validConcurrency } from './providerConcurrency'
import type { UsageIssue } from './useProviderUsage'

const props = defineProps<{ provider: MatureProvider; available: boolean; issue?: UsageIssue; reading: boolean }>()
const emit = defineEmits<{ close: []; submitted: [changed: boolean]; retry: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const formId = useId()
const platform = ref<AddProviderAccountsInput['platform']>('openai')
const groups = shallowRef<AdminGroup[]>([])
const groupIds = ref<number[]>([])
const groupsFailed = ref(false)
const loadingGroups = ref(false)
const lifetime = new AbortController()
watch(platform, () => { groupIds.value = [] })
async function loadGroups() {
  if (loadingGroups.value || auth.isSimpleMode) return
  loadingGroups.value = true
  groupsFailed.value = false
  try {
    const list = await getGroups(undefined, lifetime.signal)
    if (!lifetime.signal.aborted) groups.value = list.filter(group => !group.require_oauth_only)
  } catch {
    groupsFailed.value = true
  } finally { loadingGroups.value = false }
}
onMounted(loadGroups)

interface DraftRow {
  id: number
  name: string
  secret: string
  concurrency: number | ''
  failure?: 'keyElsewhere' | 'mixedChannel' | 'accountFailed'
}
interface Receipt {
  name: string
  status: Exclude<AddProviderAccountResult['status'], 'failed'> | 'unconfirmed'
  accountId?: number
}
const maxRows = 100
let sequence = 0
function newRow(): DraftRow {
  return { id: ++sequence, name: '', secret: '', concurrency: '' }
}
const rows = ref([newRow()])
const receipts = ref<Receipt[]>([])
const feedback = ref<HTMLElement>()
const saving = ref(false)
const rejected = ref(false)
const retrying = computed(() => rows.value.some(row => row.failure))
const confirmed = computed(() => receipts.value.filter(row => row.status !== 'unconfirmed').length)
const uncertain = computed(() => receipts.value.length > confirmed.value)
const canSubmit = computed(() => props.available && !saving.value && rows.value.length > 0 && groupIds.value.length <= 200 &&
  rows.value.every(row => {
    const key = row.secret.trim()
    return row.name.trim() && key && !/[\r\n\0]/.test(key) && new TextEncoder().encode(key).length <= 4096 && validConcurrency(row.concurrency)
  }))

// Indices refer to this submission only. Never retry a successful or ambiguous row.
function applyResults(results: AddProviderAccountResult[]) {
  const failed: DraftRow[] = []
  let changed = false
  rows.value.forEach((row, index) => {
    const matches = results.filter(result => result?.index === index)
    const result = matches.length === 1 ? matches[0] : undefined
    if (result?.status === 'failed') {
      row.failure = result.reason === 'PROVIDER_ACCOUNT_ELSEWHERE' ? 'keyElsewhere'
        : result.reason === 'MIXED_CHANNEL' ? 'mixedChannel' : 'accountFailed'
      failed.push(row)
      return
    }
    row.secret = ''
    const name = row.name.trim()
    if (result && ['created', 'linked', 'member'].includes(result.status) && result.account_id && Number.isSafeInteger(result.account_id) && result.account_id > 0) {
      if (result.status !== 'member') changed = true
      receipts.value.push({ name, status: result.status, accountId: result.account_id })
    } else {
      receipts.value.push({ name, status: 'unconfirmed' })
    }
  })
  rows.value = failed
  emit('submitted', changed)
  void nextTick(() => feedback.value?.focus())
}
async function submit() {
  if (!canSubmit.value) return
  saving.value = true
  rejected.value = false
  const input: AddProviderAccountsInput = {
    platform: platform.value,
    group_ids: [...groupIds.value],
    items: rows.value.map(row => ({ name: row.name.trim(), api_key: row.secret.trim(), concurrency: Number(row.concurrency) })),
  }
  try {
    const results = await addProviderAccounts(props.provider.id, input)
    if (lifetime.signal.aborted) return
    applyResults(Array.isArray(results) ? results : [])
  } catch (cause) {
    if (lifetime.signal.aborted) return
    const status = (cause as { status?: number })?.status
    if (status && [400, 403, 404, 405, 413, 422].includes(status)) {
      rejected.value = true
      return
    }
    applyResults([])
  } finally { saving.value = false }
}
onScopeDispose(() => {
  lifetime.abort()
  for (const row of rows.value) row.secret = ''
})
</script>

<template>
  <BaseDialog show width="wide" :title="`${t('matureProviders.addAccounts')} · ${provider.name}`"
    :close-on-escape="!saving" :show-close-button="!saving" @close="emit('close')">
    <div v-if="receipts.length || retrying" ref="feedback" tabindex="-1" class="space-y-2" role="status">
      <p v-if="retrying" class="font-medium">{{ t(confirmed ? 'matureProviders.partial' : 'matureProviders.failedRows', { done: confirmed, failed: rows.length }) }}</p>
      <p v-if="uncertain" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('matureProviders.uncertainNote') }}</p>
      <ul v-if="receipts.length" class="space-y-1">
        <li v-for="(receipt, index) in receipts" :key="index" class="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge :status="receipt.status" :tone="receipt.status === 'unconfirmed' ? 'warning' : 'success'" :label="t(`matureProviders.${receipt.status}`)" />
          <span class="min-w-0 break-all">{{ receipt.name }}</span><span v-if="receipt.accountId" class="text-ink-muted">#{{ receipt.accountId }}</span>
        </li>
      </ul>
    </div>
    <form v-if="rows.length" :id="formId" autocomplete="off" data-testid="provider-accounts-form" @submit.prevent="submit">
      <fieldset class="min-w-0 space-y-4" :class="{ 'mt-4': retrying }" :disabled="saving">
        <label class="block">{{ t('matureProviders.platform') }}
          <select v-model="platform" class="input mt-1 w-full">
            <option v-for="value in providerAccountPlatforms" :key="value" :value="value">{{ platformLabel(value) }}</option>
          </select>
        </label>
        <template v-if="!auth.isSimpleMode">
          <div v-if="groupsFailed" class="flex flex-wrap items-center gap-2 text-sm" role="alert">
            {{ t('matureProviders.groupsFailed') }}
            <button type="button" class="btn btn-secondary" @click="loadGroups">{{ t('common.retry') }}</button>
          </div>
          <div v-else-if="loadingGroups" role="status" class="skeleton h-12" :aria-label="t('common.loading')" />
          <GroupSelector v-else v-model="groupIds" :groups="groups" :platform="platform" :label="t('matureProviders.localGroups')" />
          <p v-if="groupIds.length > 200" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ t('matureProviders.tooManyGroups') }}</p>
        </template>
        <p class="text-sm text-ink-muted">{{ t('matureProviders.memberNote') }}</p>
        <div v-for="(row, index) in rows" :key="row.id" class="space-y-2">
          <div class="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,0.8fr)_auto]">
            <label class="min-w-0">{{ t('matureProviders.memberName') }}
              <input v-model="row.name" class="input mt-1 w-full" required maxlength="100" data-testid="member-name" />
            </label>
            <label class="min-w-0">API Key
              <input v-model="row.secret" class="input mt-1 w-full" required type="password" autocomplete="new-password" spellcheck="false" maxlength="4096" />
            </label>
            <label class="min-w-0">{{ t('matureProviders.accountLimit') }}
              <input v-model.number="row.concurrency" class="input mt-1 w-full" type="number" inputmode="numeric" step="1" min="0" :max="maxConcurrency"
                :placeholder="String(provider.max_concurrency ?? t('matureProviders.unlimited'))" />
            </label>
            <button v-if="rows.length > 1" type="button" class="btn btn-danger btn-sm" @click="rows.splice(index, 1)">{{ t('matureProviders.removeRow') }}</button>
          </div>
          <p v-if="row.failure" class="text-sm text-[var(--ritel-danger)]" role="alert">{{ t(`matureProviders.${row.failure}`) }}</p>
        </div>
        <button v-if="!retrying && rows.length < maxRows" type="button" class="btn btn-secondary btn-sm" data-testid="member-add-row" @click="rows.push(newRow())">{{ t('matureProviders.addRow') }}</button>
      </fieldset>
      <p v-if="rejected" role="alert" class="mt-2 text-sm text-[var(--ritel-danger)]">{{ t('matureProviders.addRejected') }}</p>
    </form>
    <div v-if="issue && !available" role="alert" class="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--ritel-danger)]">
      {{ t(`matureProviders.${issue}`) }}
      <button v-if="issue === 'usageFailed'" type="button" class="btn btn-secondary" :disabled="reading" @click="emit('retry')">{{ t('common.retry') }}</button>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="saving" @click="emit('close')">{{ t(rows.length ? 'matureProviders.cancel' : 'matureProviders.close') }}</button>
      <button v-if="rows.length" type="submit" :form="formId" class="btn btn-primary" :disabled="!canSubmit" :aria-busy="saving" data-testid="provider-accounts-submit">
        {{ t(retrying ? 'matureProviders.retryFailed' : 'matureProviders.addAccounts') }}
      </button>
    </template>
  </BaseDialog>
</template>
