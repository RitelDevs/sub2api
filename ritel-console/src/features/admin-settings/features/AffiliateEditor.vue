<script setup lang="ts">
import { computed, onScopeDispose, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { affiliatesAPI, type SimpleUser } from '@/api/admin/affiliates'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AffiliateEditorTarget } from './useAffiliateUsers'

const props = defineProps<{ target: AffiliateEditorTarget; busy: boolean }>()
const emit = defineEmits<{
  close: []
  save: [userId: number | undefined, code: string, rate: number | string]
}>()
const { t } = useI18n()
const app = useAppStore()
const fieldLabelScope = useId()
const modal = 'admin.settings.features.affiliate.modal'
const batch = 'admin.settings.features.affiliate.batchModal'
// Each editor is mounted for exactly one target. Never bind drafts to a table row.
const entry = props.target.mode === 'edit' ? props.target.entry : undefined
const code = ref(entry?.aff_code_custom ? entry.aff_code : '')
const rate = ref<number | string>(entry?.aff_rebate_rate_percent ?? '')
const title = computed(() => props.target.mode === 'batch'
  ? t(`${batch}.title`, { count: props.target.ids.length })
  : t(`${modal}.${entry ? 'editTitle' : 'addTitle'}`))
const rateLabelId = `field-${fieldLabelScope}-${props.target.mode === 'batch' ? 140 : 139}`

const selectedUser = ref<SimpleUser>()
const results = ref<SimpleUser[]>([])
const loading = ref(false)
const options = computed(() => (selectedUser.value ? [selectedUser.value] : results.value).map(user => ({
  value: user.id, label: user.username ? `${user.email} (${user.username})` : user.email,
})))
let revision = 0
function clearResults() {
  revision++
  results.value = []
  loading.value = false
}
onScopeDispose(clearResults)

// Select debounces remote searches. The lookup API does not take an AbortSignal.
async function lookup(query: string) {
  clearResults()
  if (!query) return
  const current = revision
  loading.value = true
  try {
    const users = await affiliatesAPI.lookupUsers(query)
    if (revision === current) results.value = users
  } catch (error) {
    if (revision === current) app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (revision === current) loading.value = false
  }
}
function selectUser(id: number | null) {
  selectedUser.value = results.value.find(user => user.id === id)
  clearResults()
}

const canSave = computed(() => {
  if (props.target.mode === 'batch') return props.target.ids.length > 0
  if (!entry && !selectedUser.value) return false
  return Boolean(code.value.trim() || String(rate.value).trim() || entry?.aff_rebate_rate_percent != null)
})
</script>

<template>
  <BaseDialog
    show :title="title" width="narrow" :close-on-escape="!busy" :close-on-click-outside="!busy"
    :show-close-button="!busy" @close="!busy && emit('close')"
  >
    <fieldset class="min-w-0 space-y-4" :disabled="busy">
      <template v-if="target.mode !== 'batch'">
        <div v-if="entry">
          <label :id="`field-${fieldLabelScope}-137`" class="input-label" for="affiliate-edit-user">{{ t(`${modal}.userLabel`) }}</label>
          <input id="affiliate-edit-user" :aria-labelledby="`field-${fieldLabelScope}-137`" class="input" :value="entry.email" disabled />
        </div>
        <div v-else>
          <label :id="`field-${fieldLabelScope}-136`" class="input-label" for="affiliate-add-user">{{ t(`${modal}.userLabel`) }}</label>
          <Select
            v-if="!selectedUser" id="affiliate-add-user" :aria-labelledby="`field-${fieldLabelScope}-136`"
            :model-value="null" remote :options="options" :loading="loading" :disabled="busy"
            :placeholder="t(`${modal}.userPlaceholder`)" :search-placeholder="t(`${modal}.userPlaceholder`)"
            @search="lookup" @close="clearResults" @update:model-value="selectUser"
          />
          <div v-else class="flex items-center gap-2 rounded-3xl bg-surface-2 p-3">
            <span class="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{{ options[0].label }}</span>
            <button id="affiliate-add-user" type="button" class="btn btn-ghost btn-sm" @click="selectUser(null)">
              {{ t(`${modal}.changeUser`) }}
            </button>
          </div>
        </div>
        <div>
          <label :id="`field-${fieldLabelScope}-138`" for="affiliate-code" class="input-label">{{ t(`${modal}.codeLabel`) }}</label>
          <input
            id="affiliate-code" v-model="code" :aria-labelledby="`field-${fieldLabelScope}-138`" type="text"
            class="input font-mono" :placeholder="t(`${modal}.codePlaceholder`)" maxlength="32" autocomplete="off"
          />
          <p class="input-hint">{{ t(`${modal}.codeHint`) }}</p>
        </div>
      </template>
      <div>
        <label :id="rateLabelId" for="affiliate-override-rate" class="input-label">
          {{ target.mode === 'batch' ? t(`${batch}.hint`) : t(`${modal}.rateLabel`) }}
        </label>
        <div class="relative">
          <input
            id="affiliate-override-rate" v-model="rate" :aria-labelledby="rateLabelId" aria-describedby="affiliate-rate-hint"
            type="number" step="0.01" min="0" max="100" class="input pr-10"
            :placeholder="target.mode === 'batch' ? t(`${batch}.placeholder`) : t(`${modal}.ratePlaceholder`)"
          />
          <span class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted">%</span>
        </div>
        <p id="affiliate-rate-hint" class="input-hint">
          {{ target.mode === 'batch' ? t(`${batch}.clearHint`) : t(`${modal}.rateHint`) }}
        </p>
        <p v-if="!canSave" class="input-hint">{{ t(`${modal}.errorEmpty`) }}</p>
      </div>
    </fieldset>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy || !canSave" @click="emit('save', selectedUser?.id, code, rate)">
        {{ busy ? t('common.saving') : t('common.save') }}
      </button>
    </template>
  </BaseDialog>
</template>
