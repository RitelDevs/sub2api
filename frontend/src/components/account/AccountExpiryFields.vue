<template>
  <div class="space-y-3">
    <label class="block min-w-0">
      <span class="input-label">{{ t('admin.accounts.expiresAt') }}</span>
      <input v-model="localTime" type="datetime-local" class="input min-w-0" />
    </label>
    <div class="flex flex-wrap gap-2">
      <button v-for="months in [1, 12]" :key="months" type="button" class="btn btn-secondary"
        @click="timestamp = getAccountExpiryTimestamp(months)">
        {{ t(months === 1 ? 'payment.oneMonth' : 'payment.oneYear') }}
      </button>
    </div>
    <p class="input-hint">
      {{ t('admin.accounts.expiresAtHint') }}
      {{ t('admin.accounts.expiresAtTimezoneHint', { timezone }) }}
    </p>
    <div class="flex items-center justify-between gap-3">
      <div>
        <label class="input-label mb-0" :for="id">{{ t('admin.accounts.autoPauseOnExpired') }}</label>
        <p class="input-hint">{{ t('admin.accounts.autoPauseOnExpiredDesc') }}</p>
      </div>
      <Toggle :id="id" v-model="pause" :aria-label="t('admin.accounts.autoPauseOnExpired')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import { formatDateTimeLocalInput, getBrowserTimeZone, parseDateTimeLocalInput } from '@/utils/format'
import { getAccountExpiryTimestamp } from './accountExpiry'

const timestamp = defineModel<number | null>({ required: true })
const pause = defineModel<boolean>('pause', { required: true })
const { t } = useI18n()
const id = useId()
const timezone = getBrowserTimeZone()
const localTime = computed({
  get: () => formatDateTimeLocalInput(timestamp.value),
  set: (value: string) => { timestamp.value = parseDateTimeLocalInput(value) }
})
</script>
