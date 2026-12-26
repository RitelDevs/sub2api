<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionBulkAction, SubscriptionBulkActionResult } from '@/api/admin/subscriptions'
import BulkSubscriptionActionDialog from '@/components/admin/subscription/BulkSubscriptionActionDialog.vue'
import type { UserSubscription } from '@/types'
import { actions, actionsFor } from './subscriptions'

const props = defineProps<{ selected: UserSubscription[]; count: number; loading: boolean }>()
const emit = defineEmits<{ clear: []; completed: [result: SubscriptionBulkActionResult] }>()
const { t } = useI18n()
const operations = computed(() => actions.map(action => ({
  action, subscriptions: props.selected.filter(row => actionsFor(row).includes(action))
})))
// The dialog keeps its original targets while a partial result refreshes the list.
const pending = shallowRef<{ action: SubscriptionBulkAction; subscriptions: UserSubscription[] } | null>(null)
</script>

<template>
  <div v-if="count" class="card-tone-primary mb-3 flex flex-wrap items-center gap-2 rounded-[22px] px-5 py-3" role="status" data-test="subscription-bulk-actions">
    <strong class="mr-auto" :title="t('admin.subscriptions.bulk.selectionHint')">{{ t('admin.subscriptions.bulk.selected', { count }) }}</strong>
    <button
      v-for="operation in operations" :key="operation.action" type="button" class="btn btn-sm"
      :class="operation.action === 'revoke' ? 'btn-danger' : 'btn-secondary'"
      :data-test="`bulk-${operation.action}`" :disabled="loading || !operation.subscriptions.length" @click="pending = operation"
    >
      {{ t(`admin.subscriptions.bulk.${operation.action}`) }} ({{ operation.subscriptions.length }})
    </button>
    <button type="button" class="btn btn-ghost btn-sm" @click="emit('clear')">{{ t('admin.subscriptions.bulk.clearSelection') }}</button>
  </div>
  <BulkSubscriptionActionDialog
    v-if="pending" :show="true" v-bind="pending" @close="pending = null" @completed="emit('completed', $event)"
  />
</template>
