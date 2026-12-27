<template>
  <div class="min-w-0">
    <label class="input-label" :for="id">{{ t('admin.proxies.backupProxy') }}</label>
    <Select :id="id" v-model="selected" :options="options" searchable match-trigger-width
      :aria-label="t('admin.proxies.backupProxy')" :disabled="disabled || loading || failed" :loading="loading"
      :error="invalid" :aria-describedby="failed || invalid ? `${id}-error` : undefined" />
    <div v-if="failed" :id="`${id}-error`" role="alert" class="flex flex-wrap items-center gap-2">
      <span class="input-error-text">{{ t('admin.proxies.failedToLoad') }}</span>
      <button type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('common.retry') }}</button>
    </div>
    <p v-else-if="invalid" :id="`${id}-error`" role="alert" class="input-error-text">{{ t('common.selectOption') }}</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Select from '@/components/common/Select.vue'
import { isSharedProxy } from '@/utils/oauthProxyPool'
import { proxyAddress } from './proxyUrl'

const props = defineProps<{ id: string; exclude?: number; disabled: boolean; invalid: boolean }>()
const selected = defineModel<number | null>({ required: true })
const { t } = useI18n()
const options = ref<{ label: string; value: number }[]>([])
const loading = ref(false)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    const rows = await adminAPI.proxies.getAllWithCount()
    if (rows.some(row => row.id === selected.value && !isSharedProxy(row))) selected.value = null
    options.value = rows.filter(row => row.id !== props.exclude && isSharedProxy(row))
      .map(row => ({ label: `${row.name} (${proxyAddress(row)})`, value: row.id }))
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>
