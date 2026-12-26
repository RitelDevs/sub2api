<template>
  <div class="breakdown">
    <div v-if="loading" class="flex justify-center py-3"><LoadingSpinner /></div>
    <p v-else-if="items.length === 0" class="py-2 text-center text-ink-muted">{{ t('admin.dashboard.noDataAvailable') }}</p>
    <table v-else>
      <DocumentRows as="tbody" :items="items" item-key="user_id" :colspan="showAccountCost ? 6 : 5" :estimate-height="28">
        <template #default="{ item: user }">
          <td :title="user.email">{{ user.email || `User #${user.user_id}` }}</td>
          <td>{{ user.requests.toLocaleString() }}</td>
          <td>{{ formatTokens(user.total_tokens) }}</td>
          <td class="font-semibold">{{ formatCost(user.actual_cost) }}</td>
          <td v-if="showAccountCost">{{ formatCost(user.account_cost) }}</td>
          <td class="text-ink-muted">{{ formatCost(user.cost) }}</td>
        </template>
      </DocumentRows>
    </table>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import type { UserBreakdownItem } from '@/types'
import { formatCost, formatTokens } from './distribution'

const { t } = useI18n()
withDefaults(defineProps<{ items: UserBreakdownItem[]; loading?: boolean; showAccountCost?: boolean }>(), { loading: false, showAccountCost: true })
</script>

<style scoped>
.breakdown { padding: 8px 18px; border-radius: 18px; background: var(--ritel-surface-3); }
.breakdown table { width: 100%; font-size: .875rem; font-variant-numeric: tabular-nums; }
.breakdown td { padding: 3px 0 3px 16px; text-align: right; white-space: nowrap; }
.breakdown td:first-child { width: 46%; max-width: 0; padding-left: 0; overflow: hidden; text-align: left; text-overflow: ellipsis; }
</style>
