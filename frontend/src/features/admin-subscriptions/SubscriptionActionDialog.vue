<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionBulkAction } from '@/api/admin/subscriptions'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import type { UserSubscription } from '@/types'
import { formatDateTimeToMinute } from '@/utils/format'
import { actionLabels, DAY_MS } from './subscriptions'

const props = defineProps<{ action: SubscriptionBulkAction; subscription: UserSubscription; busy: boolean }>()
const emit = defineEmits<{ close: []; submit: [days?: number] }>()
const { t } = useI18n()
const fieldId = useId()
const days = ref(30)
const labels = computed(() => actionLabels[props.action])
const title = computed(() => t(`admin.subscriptions.${labels.value.title}`))
const expiresAt = computed(() => props.subscription.expires_at)
const remainingDays = computed(() => expiresAt.value ? Math.max(0, Math.ceil((Date.parse(expiresAt.value) - Date.now()) / DAY_MS)) : 0)
</script>

<template>
  <BaseDialog v-if="action === 'extend'" :show="true" :title="title" width="narrow" @close="emit('close')">
    <form id="extend-subscription-form" class="space-y-5" @submit.prevent="emit('submit', days)">
      <PersonCell :name="subscription.user?.username" :email="subscription.user?.email" />
      <p class="flex flex-wrap justify-between gap-x-4 gap-y-1 rounded-[22px] bg-surface-2 px-5 py-4">
        <span class="text-ink-muted">{{ t('admin.subscriptions.currentExpiration') }}</span>
        <strong class="font-semibold">
          {{ expiresAt ? formatDateTimeToMinute(expiresAt) : t('admin.subscriptions.noExpiration') }}
          <template v-if="expiresAt">({{ t('admin.subscriptions.daysRemaining', { days: remainingDays }) }})</template>
        </strong>
      </p>
      <div>
        <label :for="fieldId" class="input-label">{{ t('admin.subscriptions.form.adjustDays') }}</label>
        <input :id="fieldId" v-model.number="days" type="number" required class="input" :placeholder="t('admin.subscriptions.adjustDaysPlaceholder')" :aria-describedby="`${fieldId}-hint`" />
        <p :id="`${fieldId}-hint`" class="input-hint">{{ t('admin.subscriptions.adjustHint') }}</p>
      </div>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="submit" form="extend-subscription-form" :disabled="busy" class="btn btn-primary">
        {{ t(busy ? 'admin.subscriptions.adjusting' : 'admin.subscriptions.adjust') }}
      </button>
    </template>
  </BaseDialog>
  <ConfirmDialog
    v-else :show="true" :busy="busy" :title="title" :danger="action === 'revoke'"
    :message="t(`admin.subscriptions.${labels.label}Confirm`, { user: subscription.user?.email })"
    :confirm-text="t(`admin.subscriptions.${labels.label}`)" @confirm="emit('submit')" @cancel="emit('close')"
  />
</template>
