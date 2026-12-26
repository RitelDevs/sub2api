<template>
  <div class="min-w-0">
    <label :for="id" class="input-label">{{ t('admin.groups.modelRouting.accounts') }}</label>
    <div v-if="ids.length" class="mb-2 flex flex-wrap gap-1">
      <button v-for="account in ids" :key="account" type="button" class="chip min-h-11 max-w-full whitespace-normal"
        :aria-label="`${t('consoleFields.remove')} ${names[account] || `#${account}`}`" @click="ids = ids.filter(value => value !== account)">
        <span class="min-w-0">{{ names[account] || `#${account}` }}</span><Icon name="x" size="sm" />
      </button>
    </div>
    <Select :id="id" :model-value="null" remote :options="options" :loading="loading" match-trigger-width
      :aria-label="t('admin.groups.modelRouting.accounts')" :placeholder="t('admin.groups.modelRouting.selectAccounts')"
      :search-placeholder="t('admin.groups.modelRouting.searchAccountPlaceholder')"
      @open="search('')" @search="search" @close="cancel" @change="add" />
    <p class="input-hint">{{ t('admin.groups.modelRouting.accountsHint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import Icon from '@/components/icons/Icon.vue'
import Select from '@/components/common/Select.vue'

const ids = defineModel<number[]>({ required: true })
const names = defineModel<Record<number, string>>('names', { required: true })
const { t } = useI18n()
const app = useAppStore()
const id = useId()
const loading = ref(false)
const results = ref<{ id: number, name: string }[]>([])
const options = computed(() => results.value.map(account => ({
  value: account.id, label: `${account.name} #${account.id}`, disabled: ids.value.includes(account.id),
})))

// Select owns keyboard navigation and debounce. Each row owns its own request lifecycle.
let controller: AbortController | undefined
function cancel() {
  controller?.abort()
  loading.value = false
  results.value = []
}
onScopeDispose(cancel)
async function search(keyword: string) {
  cancel()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  try {
    const { items } = await adminAPI.accounts.list(1, 20, { platform: 'anthropic', search: keyword }, { signal })
    if (!signal.aborted) results.value = items.map(({ id, name }) => ({ id, name }))
  } catch {
    if (!signal.aborted) app.showError(t('admin.accounts.failedToLoad'))
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function add(value: number) {
  const account = results.value.find(row => row.id === value)
  if (!account || ids.value.includes(value)) return
  names.value[value] = account.name
  ids.value = [...ids.value, value]
}
</script>
