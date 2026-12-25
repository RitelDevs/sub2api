<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-3">
      <div>
        <label :id="`${id}-label`" :for="`${id}-enabled`" class="input-label mb-0">{{ t('admin.accounts.customErrorCodes') }}</label>
        <p class="input-hint">{{ t('admin.accounts.customErrorCodesHint') }}</p>
      </div>
      <input v-if="bulk" :id="`${id}-enabled`" v-model="enabled" type="checkbox" :aria-controls="`${id}-body`" />
      <Toggle v-else :id="`${id}-enabled`" v-model="enabled" :aria-label="t('admin.accounts.customErrorCodes')" />
    </div>
    <div v-if="enabled" :id="`${id}-body`" class="space-y-3">
      <p class="text-sm text-[var(--ritel-gold-deep)]">{{ t('admin.accounts.customErrorCodesWarning') }}</p>
      <div class="flex flex-wrap gap-2">
        <button v-for="{ value, label } in commonErrorCodes" :key="value" type="button" class="chip min-h-11"
          :aria-pressed="selected.includes(value)" :data-on="selected.includes(value)"
          @click="selected.includes(value) ? remove(value) : add(value)">{{ value }} {{ label }}</button>
      </div>
      <div class="flex items-end gap-2">
        <label class="min-w-0 flex-1">
          <span class="input-label">{{ t('admin.accounts.tempUnschedulable.errorCode') }}</span>
          <input v-model.number="input" :id="bulk ? 'bulk-edit-custom-error-code-input' : undefined"
            type="number" min="100" max="599" inputmode="numeric" class="input" :placeholder="t('admin.accounts.enterErrorCode')"
            @keydown.enter.prevent="add(input, true)" />
        </label>
        <button :aria-label="t('consoleFields.add')" type="button" class="btn btn-secondary" @click="add(input, true)">
          <Icon name="plus" size="sm" aria-hidden="true" />
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button v-for="code in selected" :key="code" type="button" class="chip min-h-11"
          :aria-label="`${t('consoleFields.remove')} ${code}`" @click="remove(code)">
          {{ code }} <Icon name="x" size="xs" aria-hidden="true" />
        </button>
        <span v-if="!selected.length" class="input-hint">{{ t('admin.accounts.noneSelectedUsesDefault') }}</span>
      </div>
    </div>
    <ConfirmationPrompt :confirmation="confirmation" />
  </div>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { commonErrorCodes } from '@/composables/useModelWhitelist'
import { useAppStore } from '@/stores/app'
import { isHttpStatus, statusCodes } from './accountRetry'

const props = defineProps<{ active: boolean; identity: unknown; bulk?: boolean }>()
const selected = defineModel<number[]>({ required: true })
const enabled = defineModel<boolean>('enabled', { required: true })
const { t } = useI18n()
const app = useAppStore()
const uid = useId()
const id = props.bulk ? 'bulk-edit-custom-error-codes' : uid
const input = ref<number | ''>('')
const confirmation = useConfirmation(() => ({
  active: props.active && enabled.value,
  identity: [props.identity, selected.value, input.value]
}))
watch(() => [props.active, props.identity], () => { input.value = '' }, { deep: true })

function remove(code: number) {
  selected.value = selected.value.filter(item => item !== code)
}

async function add(code: unknown, manual = false) {
  if (!isHttpStatus(code)) return app.showError(t('admin.accounts.invalidErrorCode'))
  if (selected.value.includes(code)) return app.showInfo(t('admin.accounts.errorCodeExists'))
  if (code === 429 || code === 529) {
    const message = t(code === 429 ? 'admin.accounts.customErrorCodes429Warning' : 'admin.accounts.customErrorCodes529Warning')
    if (!await confirmation.request({ message, confirmText: t('common.confirm') })) return
  }
  selected.value = statusCodes([...selected.value, code])
  if (manual) input.value = ''
}
</script>
