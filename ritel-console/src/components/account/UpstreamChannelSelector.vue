<template>
  <section class="space-y-2" data-testid="upstream-channel-selector">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label :for="selectId" class="input-label mb-0">{{ t('upstreamEntities.accountChannel') }}</label>
      <a href="/admin/upstream-channels" target="_blank" rel="noopener" class="theme-action-link text-sm">{{ t('upstreamEntities.manage') }}</a>
    </div>
    <select :id="selectId" :disabled="disabled" :value="modelValue" class="input w-full" data-testid="upstream-channel-select" @focus="ensureLoaded" @change="emit('update:modelValue', Number(($event.target as HTMLSelectElement).value))">
      <option v-if="allowKeep" :value="-1">{{ t('upstreamEntities.keep') }}</option><option :value="0">{{ t('upstreamEntities.unbound') }}</option>
      <option v-if="selected && !items.some(c => c.id === selected?.id)" :value="selected.id">{{ selected.name }} · {{ selected.code }} (#{{ selected.id }})</option>
      <option v-for="c in items" :key="c.id" :value="c.id">{{ c.name }} · {{ c.code }} (#{{ c.id }}) · {{ c.members }}</option>
    </select>
    <!-- 一页放得下就不需要查找和翻页。 -->
    <div v-if="loaded && (total > 20 || searched)" class="flex flex-wrap items-center gap-2">
      <input v-model="search" type="search" class="input min-w-0 flex-1" :aria-label="t('upstreamEntities.search')" :placeholder="t('upstreamEntities.search')" @keydown.enter.prevent="load(1)" />
      <button type="button" class="btn btn-secondary" :disabled="loading || disabled" @click="load(1)">{{ t('common.search') }}</button>
      <span class="text-sm text-ink-muted">{{ page }} / {{ Math.max(1, Math.ceil(total / 20)) }}</span>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="loading || page <= 1" @click="load(page - 1)">{{ t('profitOps.previous') }}</button>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="loading || page * 20 >= total" @click="load(page + 1)">{{ t('profitOps.next') }}</button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ t('upstreamEntities.failed') }} <button type="button" class="theme-action-link" @click="load(page)">{{ t('common.retry') }}</button></p>
  </section>
</template>
<script setup lang="ts">
import { useId } from 'vue'
const selectId = useId()
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listUpstreamChannels, type UpstreamChannel } from '@/api/admin/upstreamChannels'
defineProps<{ modelValue: number; allowKeep?: boolean; selected?: UpstreamChannel; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()
const { t } = useI18n()
const items = ref<UpstreamChannel[]>([]), search = ref(''), total = ref(0), page = ref(1), loaded = ref(false), loading = ref(false), error = ref(false), searched = ref(false)
async function load(next: number) { loading.value = true; error.value = false; try { const result = await listUpstreamChannels(search.value, next); items.value = result.items; total.value = result.total; page.value = next; loaded.value = true; searched.value = !!search.value } catch { error.value = true } finally { loading.value = false } }
function ensureLoaded() { if (!loaded.value) void load(1) }
</script>
