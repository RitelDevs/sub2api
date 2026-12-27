<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MatureProvider, ProviderMember, ProviderUsage } from '@/api/admin/matureProviders'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{ provider: MatureProvider; usage?: ProviderUsage; busy: boolean; loading: boolean }>()
const emit = defineEmits<{ add: []; detach: [member: ProviderMember] }>()
const { t } = useI18n()
const expanded = ref(false)
const limit = computed(() => props.provider.max_concurrency)
const used = computed(() => props.usage?.in_use)
const columns = computed(() => [
  { key: 'name', label: t('matureProviders.memberName'), weight: 2 },
  { key: 'status', label: t('common.status') },
  { key: 'concurrency', label: t('matureProviders.concurrency') },
  { key: 'actions', label: t('common.actions') },
])
function memberStatus(member: ProviderMember) {
  if (member.status === 'active' && !member.schedulable) return 'paused'
  return ['active', 'inactive', 'error', 'paused'].includes(member.status) ? member.status : 'unknown'
}
function memberLoad(member: ProviderMember) {
  // An unlimited account can hold only a provider slot, with no member counter.
  if (member.concurrency === 0 && member.in_use === 0) return t('matureProviders.unmetered')
  // A failed batch counter read leaves Go's zero value on each member.
  return used.value == null && !member.in_use ? t('matureProviders.unknown') : member.in_use
}
</script>

<template>
  <div class="space-y-1">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div class="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span class="inline-flex items-center gap-1 text-sm text-ink-muted">{{ t('matureProviders.sharedConcurrency') }}<slot name="notice" /></span>
        <strong class="tabular-nums" :data-testid="`provider-${provider.id}-usage`">
          {{ !usage && loading ? t('common.loading') : used ?? t('matureProviders.unknown') }} / {{ limit ?? t('matureProviders.unlimited') }}
        </strong>
        <div v-if="limit && used != null" class="w-28">
          <QuotaBar :value="used / limit * 100" :tone="used >= limit ? 'orange' : 'blue'" :label="t('matureProviders.sharedConcurrency')" />
        </div>
      </div>
      <button v-if="usage" type="button" class="btn btn-tonal btn-sm" :disabled="busy" :data-testid="`provider-${provider.id}-add`" @click="emit('add')">
        {{ t('matureProviders.addAccounts') }}
      </button>
    </div>
    <details v-show="usage" @toggle="expanded = ($event.target as HTMLDetailsElement).open">
      <summary class="text-sm font-medium">{{ t('matureProviders.memberCount', { count: usage?.accounts.length }) }}</summary>
      <template v-if="expanded && usage">
        <DataTable v-if="usage.accounts.length" :columns="columns" :data="usage.accounts" row-key="id">
          <template #cell-name="{ row }">
            <span class="whitespace-normal break-all">{{ row.name }}</span>
            <span class="cell-note">#{{ row.id }} · {{ platformLabel(row.platform) }}<template v-if="row.remote_group"> · {{ row.remote_group }}</template></span>
          </template>
          <template #cell-status="{ row }">
            <StatusBadge :status="memberStatus(row)" :label="memberStatus(row) === 'unknown' ? t('matureProviders.unknown') : t(`admin.accounts.status.${memberStatus(row)}`)" />
          </template>
          <template #cell-concurrency="{ row }">
            <span class="whitespace-normal tabular-nums">{{ memberLoad(row) }} / {{ row.concurrency || t('matureProviders.unlimited') }}</span>
          </template>
          <template #cell-actions="{ row }">
            <button type="button" class="btn btn-danger btn-sm" :disabled="busy" :data-testid="`provider-${provider.id}-detach-${row.id}`"
              :aria-label="`${t('matureProviders.detach')} · ${row.name}`" @click.stop="emit('detach', row)">{{ t('matureProviders.detach') }}</button>
          </template>
        </DataTable>
        <p v-else class="text-sm text-ink-muted">{{ t('matureProviders.noMembers') }}</p>
      </template>
    </details>
  </div>
</template>
