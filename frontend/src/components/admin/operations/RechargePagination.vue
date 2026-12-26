<template>
  <div class="flex flex-wrap items-center justify-end gap-2 text-sm">
    <span class="mr-auto text-ink-muted tabular-nums" aria-live="polite">{{ t(label, { page: data.page, total: data.total }) }}</span>
    <button type="button" class="btn btn-secondary" :disabled="loading || data.page <= 1" @click="emit('page', data.page - 1)">
      {{ t('profitOps.previous') }}
    </button>
    <button type="button" class="btn btn-secondary" :disabled="loading || data.page * data.page_size >= data.total" @click="emit('page', data.page + 1)">
      {{ t('profitOps.next') }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  data: { page: number; page_size: number; total: number }
  label: 'fundsLedger.page' | 'profitOps.costRecords.pagination' | 'userRecharges.pagination'
  loading: boolean
}>()
const emit = defineEmits<{ page: [page: number] }>()
const { t } = useI18n()
</script>
