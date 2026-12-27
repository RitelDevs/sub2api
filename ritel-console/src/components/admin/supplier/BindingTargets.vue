<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupplierGroup } from '@/api/admin/suppliers'

const props = defineProps<{ groups: SupplierGroup[] }>()
const ids = defineModel<number[]>({ required: true })
const { t } = useI18n()
// Keep references to unavailable groups visible. A change elsewhere must never remove them.
const missing = computed(() => ids.value.filter(id => !props.groups.some(group => group.id === id)))
</script>

<template>
  <details class="min-w-0">
    <summary class="font-medium [overflow-wrap:anywhere]">
      <span class="grid min-w-0 gap-1">
        <span>{{ t('supplierPortal.targets') }} · {{ ids.length }}</span>
        <span v-if="ids.length" class="text-sm font-normal text-ink-muted">{{ ids.map(id => groups.find(g => g.id === id)?.name ?? `#${id}`).join(' / ') }}</span>
      </span>
    </summary>
    <div class="choice-list mt-2 max-h-60 overflow-y-auto">
      <label v-for="group in groups" :key="group.id">
        <input v-model="ids" type="checkbox" :value="group.id" />
        <span class="min-w-0 [overflow-wrap:anywhere]">{{ group.name }} · #{{ group.id }} · {{ group.platform }}</span>
      </label>
      <label v-for="id in missing" :key="id">
        <input v-model="ids" type="checkbox" :value="id" />#{{ id }} · {{ t('supplierPortal.reasons.group_unavailable') }}
      </label>
      <p v-if="!groups.length && !missing.length" class="text-ink-muted">{{ t('common.noData') }}</p>
    </div>
  </details>
</template>
