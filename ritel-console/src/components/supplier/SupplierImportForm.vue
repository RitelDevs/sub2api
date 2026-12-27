<template>
  <form autocomplete="off" @submit.prevent="previewOrSubmit">
    <fieldset class="card card-body grid min-w-0 gap-4 sm:grid-cols-2" :disabled="disabled || saving">
      <label><span class="input-label">{{ t('supplierPortal.name') }}</span>
        <input v-model.trim="form.name" class="input" required maxlength="100" />
      </label>
      <label><span class="input-label">{{ t('supplierPortal.platform') }}</span>
        <select v-model="form.platform" class="input">
          <option v-for="(label, platform) in platforms" :key="platform" :value="platform">{{ label }}</option>
        </select>
      </label>
      <label><span class="input-label">{{ t('supplierPortal.base') }}</span><input v-model.trim="form.base" type="url" class="input" /></label>
      <label><span class="input-label">{{ t('supplierPortal.declaredRate') }}</span><input v-model.number="form.rate" type="number" min="0" step="any" required class="input" /></label>
      <div class="min-w-0 space-y-2 sm:col-span-2">
        <span class="input-label">{{ t('supplierPortal.key') }}</span>
        <p v-if="batchSupported" class="input-hint">{{ copy('hint', { limit }) }}</p>
        <div v-for="(_, index) in form.keys" :key="index" class="flex items-center gap-2">
          <span v-if="multiple" class="text-sm tabular-nums text-ink-muted">{{ index + 1 }}</span>
          <input v-model.trim="form.keys[index]" type="password" class="input min-w-0" autocomplete="off" required
            :aria-label="`${t('supplierPortal.key')} ${index + 1}`" @paste="pasteKeys($event, index)" @input="pasteError = null" />
          <button v-if="multiple" type="button" class="btn btn-secondary btn-icon shrink-0" :aria-label="copy('remove', { index: index + 1 })"
            @click="form.keys.splice(index, 1)"><Icon name="x" size="sm" /></button>
        </div>
        <p v-if="multiple && !batchSupported" role="alert" class="text-error">{{ copy('lostSupport') }}</p>
        <p v-else-if="pasteError" role="alert" class="text-error">{{ copy(pasteError, { limit }) }}</p>
        <p v-else-if="duplicate" role="alert" class="text-error">{{ copy('duplicate', duplicate) }}</p>
        <button v-if="batchSupported" type="button" class="btn btn-secondary" :disabled="form.keys.length >= limit" @click="form.keys.push('')">
          <Icon name="plus" size="sm" />{{ copy('add') }}
        </button>
      </div>
      <div class="choice-list sm:col-span-2">
        <label v-for="policy in policies" :key="policy.key">
          <input type="checkbox" v-model="form[policy.key]" />
          <span>{{ t(policy.label) }}<span class="block text-sm text-ink-muted">{{ t(policy.hint) }}</span></span>
        </label>
      </div>
      <div v-if="failure" role="alert" class="space-y-2 sm:col-span-2">
        <p class="text-error">{{ copy(failure) }}</p>
        <button v-if="failure === 'unknown'" type="button" class="btn btn-secondary" :disabled="listError" @click="failure = null">{{ copy('checked') }}</button>
      </div>
      <button class="btn btn-primary justify-self-start sm:col-span-2" :disabled="!valid">
        {{ multiple && batchSupported ? copy('preview', { count: form.keys.length }) : t('supplierPortal.import') }}
      </button>
    </fieldset>
    <ConfirmDialog :show="reviewing" :busy="saving" :title="copy('preview', { count: items.length })" :message="copy('warning')"
      :confirm-text="copy('confirm', { count: items.length })" @cancel="reviewing = false" @confirm="submit">
      <p class="font-semibold">{{ platforms[form.platform] }} · {{ t('supplierPortal.declaredRate') }} × {{ form.rate }}</p>
      <p v-for="policy in policies.filter(policy => form[policy.key])" :key="policy.key">{{ t(policy.label) }}</p>
      <ol class="space-y-1">
        <li v-for="item in items" :key="item.name" class="break-all">{{ item.name }}</li>
      </ol>
    </ConfirmDialog>
  </form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { importSupplierAccounts, supplierImportLimit as limit, type SupplierGuard, type SupplierImportResult, type SupplierReceipt } from '@/api/supplier'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { importItems, newImport, platforms, policies } from '@/features/supplier/accountImport'
import { useSupplierImportCopy } from '@/features/supplier/importCopy'

const props = defineProps<{ disabled: boolean; listError: boolean; batchSupported: boolean; guard: SupplierGuard }>()
const emit = defineEmits<{ saving: [value: boolean]; imported: [rows: SupplierReceipt[]]; unconfirmed: []; denied: [] }>()
const { t } = useI18n()
const copy = useSupplierImportCopy()
const form = reactive(newImport())
onBeforeUnmount(() => {
  form.keys.length = 0
  form.base = ''
})
const multiple = computed(() => form.keys.length > 1)
const items = computed(() => importItems(form))
const pasteError = ref<'singleOnly' | 'limit' | null>(null)
const reviewing = ref(false)
const failure = ref<'rejected' | 'unknown' | null>(null)
const { busy: saving, run } = useConfirmedAction()
watch(saving, value => emit('saving', value), { flush: 'sync' })
watch([form, () => props.batchSupported], () => {
  reviewing.value = false
  if (failure.value === 'rejected') failure.value = null
}, { flush: 'sync' })
watch(form.keys, () => { pasteError.value = null })
const duplicate = computed(() => {
  const seen = new Map<string, number>()
  for (const [index, key] of form.keys.entries()) {
    const first = seen.get(key)
    if (key && first) return { first, second: index + 1 }
    seen.set(key, index + 1)
  }
  return null
})
const valid = computed(() => failure.value !== 'unknown' && !pasteError.value && !duplicate.value && form.name && form.keys.every(Boolean) &&
  Number.isFinite(form.rate) && form.rate >= 0 && (!multiple.value || props.batchSupported))

function pasteKeys(event: ClipboardEvent, index: number) {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text)) return
  event.preventDefault()
  const keys = text.split(/[\r\n]+/).map(key => key.trim()).filter(Boolean)
  if (!keys.length) return
  const total = form.keys.length - 1 + keys.length
  if (total > 1 && !props.batchSupported) pasteError.value = 'singleOnly'
  else if (total > limit) pasteError.value = 'limit'
  else {
    pasteError.value = null
    form.keys.splice(index, 1, ...keys)
  }
}

function previewOrSubmit() {
  if (!props.guard.current() || props.disabled || saving.value || reviewing.value || !valid.value) return
  if (multiple.value) reviewing.value = true
  else void submit()
}

async function submit() {
  if (!props.guard.current() || props.disabled || !valid.value || (multiple.value && !reviewing.value)) return
  failure.value = null
  let result!: SupplierImportResult
  const current = await run(async () => { result = await importSupplierAccounts(items.value, props.guard.canSend) })
  reviewing.value = false
  if (!current || !props.guard.current()) return
  if (result.kind === 'created') emit('imported', result.rows)
  else if (result.kind === 'denied') emit('denied')
  else {
    failure.value = result.kind
    if (result.kind === 'unknown') emit('unconfirmed')
  }
}
</script>
