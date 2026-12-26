<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { formatAdaptiveMoney, formatAmount } from '@/utils/consoleDisplay'
import { messages } from './messages'

const props = defineProps<{ revision: number }>()
const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
const open = ref(false)
const { data, loading, error, load, reset } = useDashboardRequest(signal => adminAPI.redeem.getStats(signal))
watch([open, () => props.revision], ([expanded]) => {
  if (expanded) void load(true)
  else reset()
})

const totals = computed(() => {
  const stats = data.value
  if (!stats?.has_data) return []
  return [
    [t('common.total'), formatAmount(stats.total_codes, 0)],
    [t('admin.redeem.unused'), formatAmount(stats.unused_codes, 0)],
    [local('available'), formatAmount(stats.active_codes, 0)],
    [t('admin.redeem.used'), formatAmount(stats.used_codes, 0)],
    [local('distributed'), formatAdaptiveMoney(stats.total_value_distributed)]
  ]
})
</script>

<template>
  <details class="text-sm" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary class="w-fit rounded-full font-semibold">{{ local('summary') }}</summary>
    <div class="pb-3 pt-2" role="status">
      <span v-if="loading">{{ t('common.loading') }}</span>
      <div v-else-if="error" class="flex flex-wrap items-center gap-2">
        {{ local('unavailable') }}
        <button class="btn btn-secondary btn-sm" type="button" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <template v-else-if="data">
        <dl v-if="totals.length" class="flex flex-wrap gap-x-6 gap-y-2">
          <div v-for="[label, value] in totals" :key="label" class="flex flex-wrap items-baseline gap-x-2">
            <dt class="text-ink-muted">{{ label }}</dt>
            <dd class="font-semibold tabular-nums [overflow-wrap:anywhere]">{{ value }}</dd>
          </div>
        </dl>
        <span v-else>{{ t('common.noData') }}</span>
        <p class="mt-2 text-ink-muted">{{ local('scope') }}</p>
      </template>
    </div>
  </details>
</template>
