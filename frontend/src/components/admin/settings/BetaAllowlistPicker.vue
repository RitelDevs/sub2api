<template>
  <fieldset :disabled="disabled" :data-kind="kind" class="min-w-0 space-y-2" :aria-label="label">
    <details class="rounded-2xl bg-surface-2" @toggle="open = ($event.target as HTMLDetailsElement).open">
      <summary class="min-h-11 py-2 pl-4 text-sm font-medium">{{ label }} ({{ selected.length }})</summary>
      <div v-if="open" class="space-y-2 p-3 pt-1 text-sm">
        <input v-model="search" type="search" class="input" :placeholder="placeholder" :aria-label="placeholder" @keydown.enter.prevent />
        <p v-if="loading" role="status">{{ t('common.loading') }}</p>
        <p v-else-if="failed" role="alert">
          {{ t('admin.settings.betaPolicy.pickerFailed') }}
          <button type="button" class="btn btn-secondary btn-sm" @click="load(page)">{{ t('common.retry') }}</button>
        </p>
        <p v-else-if="!options.length">{{ t('admin.settings.betaPolicy.noMatches') }}</p>
        <div v-else class="choice-list max-h-52 overflow-auto">
          <label v-for="option in options" :key="option.id" class="flex min-h-11 cursor-pointer items-center gap-2">
            <input v-model="selected" type="checkbox" :value="option.id" />
            <span class="min-w-0 truncate" :title="option.name">{{ option.name }}</span>
            <span class="ml-auto shrink-0 text-xs text-ink-muted">#{{ option.id }} · {{ option.platform }}</span>
          </label>
        </div>
        <div v-if="pages > 1" class="flex items-center justify-end gap-3">
          <button type="button" class="btn btn-ghost min-h-11 min-w-11" :disabled="loading || page <= 1"
            :aria-label="t('admin.settings.betaPolicy.previousPage')" @click="load(page - 1)">
            <Icon name="chevronLeft" size="sm" />
          </button>
          <span>{{ page }} / {{ pages }}</span>
          <button type="button" class="btn btn-ghost min-h-11 min-w-11" :disabled="loading || page >= pages"
            :aria-label="t('admin.settings.betaPolicy.nextPage')" @click="load(page + 1)">
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>
      </div>
    </details>
    <div v-if="selected.length" class="flex max-h-32 flex-wrap items-center gap-1.5 overflow-auto">
      <button v-for="id in selected" :key="id" type="button" :data-selected-id="id"
        :aria-label="[t('common.remove'), label, names.get(id), '#' + id].join(' ')"
        class="chip inline-flex min-h-11 max-w-full items-center gap-1" data-on
        @click="selected = selected.filter(item => item !== id)">
        <span v-if="names.has(id)" class="truncate">{{ names.get(id) }}</span>
        <span>#{{ id }}</span>
        <Icon name="x" size="xs" />
      </button>
      <button type="button" class="btn btn-ghost btn-sm" @click="selected = []">{{ t('common.clear') }}</button>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ kind: 'account' | 'group', disabled: boolean }>()
const selected = defineModel<number[]>({ default: () => [] })
const { t } = useI18n()
const label = computed(() => props.kind === 'account'
  ? t('admin.settings.betaPolicy.accountAllowlist') : t('admin.settings.betaPolicy.groupAllowlist'))
const placeholder = computed(() => props.kind === 'account'
  ? t('admin.settings.betaPolicy.searchAccounts') : t('admin.settings.betaPolicy.searchGroups'))
const open = ref(false)
const search = ref('')
const loading = ref(false)
const failed = ref(false)
const page = ref(1)
const pages = ref(1)
const options = ref<{ id: number, name: string, platform: string }[]>([])
const names = ref(new Map<number, string>())
let request: AbortController | undefined

async function load(target: number) {
  request?.abort()
  request = new AbortController()
  const { signal } = request
  page.value = target
  loading.value = true
  failed.value = false
  const filters = { search: search.value.trim() }
  try {
    const result = props.kind === 'account'
      ? await adminAPI.accounts.list(target, 20, { ...filters, lite: 'true', include_scheduler_score: '0' }, { signal })
      : await adminAPI.groups.list(target, 20, filters, { signal })
    if (signal.aborted) return
    pages.value = result.pages
    options.value = result.items.map(({ id, name, platform }) => ({ id, name, platform }))
    for (const option of options.value) names.value.set(option.id, option.name)
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

watch([open, search], ([visible], [wasOpen], onCleanup) => {
  request?.abort()
  if (!visible) return
  loading.value = true
  pages.value = 1
  if (!wasOpen) return void load(1)
  const timer = setTimeout(() => load(1), 250)
  onCleanup(() => clearTimeout(timer))
})
onBeforeUnmount(() => request?.abort())
</script>
