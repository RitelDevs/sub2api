<template>
  <BaseDialog :show="true" :title="t('admin.proxies.accountsTitle', { name: proxy.name })" @close="emit('close')">
    <LoadingSpinner v-if="loading" class="mx-auto my-8" />
    <div v-else-if="error" role="alert" class="space-y-3 text-center [overflow-wrap:anywhere]">
      <p>{{ error }}</p>
      <button type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
    </div>
    <p v-else-if="!accounts.length" class="py-6 text-center text-sm text-ink-muted">{{ t('admin.proxies.accountsEmpty') }}</p>
    <div v-else class="max-h-80 overflow-y-auto" data-testid="proxy-accounts-table">
      <DataTable :data="accounts" :columns="columns" row-key="id" column-order-key="admin-proxy-bound-accounts">
        <template #cell-platform_type="{ row }"><PlatformTypeBadge :platform="row.platform" :type="row.type" /></template>
        <template #cell-notes="{ row }"><span class="whitespace-normal [overflow-wrap:anywhere]">{{ row.notes || '—' }}</span></template>
      </DataTable>
    </div>
    <template #footer>
      <div class="flex justify-end">
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import PlatformTypeBadge from '@/components/common/PlatformTypeBadge.vue'
import type { Proxy, ProxyAccountSummary } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'

const props = defineProps<{ proxy: Pick<Proxy, 'id' | 'name'> }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const accounts = ref<ProxyAccountSummary[]>([])
const loading = ref(true)
const error = ref('')
const columns = computed(() => [
  { key: 'name', label: t('admin.proxies.accountName'), primary: true },
  { key: 'platform_type', label: t('admin.accounts.columns.platformType'), primary: true },
  { key: 'notes', label: t('admin.proxies.accountNotes'), primary: true },
])

async function load() {
  loading.value = true
  error.value = ''
  try {
    accounts.value = await adminAPI.proxies.getProxyAccounts(props.proxy.id)
  } catch (cause) {
    error.value = extractApiErrorMessage(cause, t('admin.proxies.accountsFailed'))
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>
