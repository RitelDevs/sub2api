<template>
  <div class="min-w-0 space-y-2">
    <label :for="id" class="input-label">{{ t('admin.channels.form.ruleAccounts') }}</label>
    <div v-if="selected.length" class="flex flex-wrap gap-2">
      <button
        v-for="account in selected" :key="account" type="button" class="chip max-w-full whitespace-normal text-left"
        :aria-label="`${t('consoleFields.remove')} ${label(account)}`" @click="selected = selected.filter(value => value !== account)"
      >
        <span class="min-w-0 [overflow-wrap:anywhere]">{{ label(account) }}</span>
        <Icon name="x" size="xs" class="shrink-0" />
      </button>
    </div>
    <Select
      :id="id" remote match-trigger-width :model-value="null" :options="options" :loading="loading"
      :aria-label="t('admin.channels.form.ruleAccounts')" :placeholder="placeholder" :search-placeholder="placeholder"
      :empty-text="failed ? t('admin.accounts.failedToLoad') : undefined"
      @open="search('')" @search="search" @close="cancel" @update:model-value="select"
    />
    <p class="input-hint">{{ t('admin.channels.form.ruleAccountsHint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ platform: string }>()
const selected = defineModel<number[]>({ required: true })
const { t } = useI18n()
const id = useId()
const placeholder = computed(() => t('admin.channels.form.searchAccountPlaceholder'))
const names = ref(new Map<number, string>())
const options = ref<{ label: string; value: number; disabled: boolean }[]>([])
const failed = ref(false)
const loading = ref(false)
let request: AbortController | undefined

function label(id: number) {
  const name = names.value.get(id)
  return name ? `${name} #${id}` : `#${id}`
}
function select(value: number) {
  if (!selected.value.includes(value)) selected.value = [...selected.value, value]
}
function cancel() {
  request?.abort()
  loading.value = false
  options.value = []
}
onScopeDispose(cancel)

// Select owns the debounce, roving focus, Escape and popover positioning.
async function search(keyword: string) {
  cancel()
  request = new AbortController()
  const { signal } = request
  loading.value = true
  failed.value = false
  try {
    const { items } = await adminAPI.accounts.list(1, 20, { platform: props.platform, search: keyword }, { signal })
    if (signal.aborted) return
    options.value = items.map(account => {
      names.value.set(account.id, account.name)
      return { value: account.id, label: label(account.id), disabled: selected.value.includes(account.id) }
    })
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onMounted(() => {
  for (const id of selected.value) {
    void adminAPI.accounts.getById(id).then(account => names.value.set(id, account.name)).catch(() => { /* Keep the ID as label. */ })
  }
})
</script>
