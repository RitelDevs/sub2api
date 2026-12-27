<template>
  <BaseDialog :show="show" :title="operation === 'add' ? t('admin.users.deposit') : t('admin.users.withdraw')" width="narrow" @close="$emit('close')">
    <form v-if="user" id="balance-form" @submit.prevent="handleBalanceSubmit" class="space-y-5">
      <PersonCell :email="user.email" :meta="`${t('admin.users.currentBalance')} · $${formatBalance(user.balance)}`" />
      <div>
        <label :id="'field-' + fieldLabelScope + '-1'" class="input-label">{{ operation === 'add' ? t('admin.users.depositAmount') : t('admin.users.withdrawAmount') }}</label>
        <div class="relative flex gap-2">
          <div class="relative min-w-0 flex-1"><div class="absolute left-3 top-1/2 -translate-y-1/2 font-medium text-ink-muted">$</div><input :aria-labelledby="'field-' + fieldLabelScope + '-1'" v-model.number="form.amount" type="number" step="any" min="0" required class="input !pl-8" /></div>
          <button v-if="operation === 'subtract'" type="button" @click="fillAllBalance" class="btn btn-secondary whitespace-nowrap">{{ t('admin.users.withdrawAll') }}</button>
        </div>
      </div>
      <div><label :id="'field-' + fieldLabelScope + '-2'" class="input-label">{{ t('admin.users.notes') }}</label><textarea :aria-labelledby="'field-' + fieldLabelScope + '-2'" v-model="form.notes" rows="3" class="input"></textarea></div>
      <SwitchField
        v-if="operation === 'subtract'"
        v-model="form.reverseAffiliateRebate"
        name="reverse_affiliate_rebate"
        :label="t('admin.users.reverseAffiliateRebate')"
        :hint="t('admin.users.reverseAffiliateRebateHint')"
        :disabled="submitting"
      >
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.affiliateRefundReversal" :user-id="auth.user?.id" />
      </SwitchField>
      <div v-if="form.amount > 0" class="rounded-xl bg-[var(--ritel-blue-container)] p-4"><div class="flex items-center justify-between text-sm"><span class="text-ink">{{ t('admin.users.newBalance') }}:</span><span class="font-bold text-ink">${{ formatBalance(calculateNewBalance()) }}</span></div></div>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <button @click="$emit('close')" class="btn btn-secondary">{{ t('common.cancel') }}</button>
        <button type="submit" form="balance-form" :disabled="submitting || !form.amount" class="btn" :class="operation === 'add' ? 'btn-primary' : 'btn-danger'">{{ submitting ? t('common.saving') : t('common.confirm') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import PersonCell from './PersonCell.vue'
import { reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'

const props = defineProps<{ show: boolean, user: AdminUser | null, operation: 'add' | 'subtract' }>()
const emit = defineEmits<{ close: []; success: [user: AdminUser] }>()
const { t } = useI18n()
const appStore = useAppStore()
const auth = useAuthStore()
const fieldLabelScope = useId()

const submitting = ref(false)
const newAdjustment = () => ({ amount: 0, notes: '', reverseAffiliateRebate: true })
const form = reactive(newAdjustment())
watch([() => props.show, () => props.user?.id, () => props.operation], ([show]) => {
  if (show) Object.assign(form, newAdjustment())
})

// 格式化余额：显示完整精度，去除尾部多余的0
const formatBalance = (value: number) => {
  if (value === 0) return '0.00'
  // 最多保留8位小数，去除尾部的0
  const formatted = value.toFixed(8).replace(/\.?0+$/, '')
  // 确保至少有2位小数
  const parts = formatted.split('.')
  if (parts.length === 1) return formatted + '.00'
  if (parts[1].length === 1) return formatted + '0'
  return formatted
}

// 填入全部余额
const fillAllBalance = () => {
  if (props.user) {
    form.amount = props.user.balance
  }
}

const calculateNewBalance = () => {
  if (!props.user) return 0
  const result = props.operation === 'add' ? props.user.balance + form.amount : props.user.balance - form.amount
  // 避免浮点数精度问题导致的 -0.00 显示
  return Math.abs(result) < 1e-10 ? 0 : result
}
const handleBalanceSubmit = async () => {
  if (!props.user || submitting.value) return
  if (!form.amount || form.amount <= 0) {
    appStore.showError(t('admin.users.amountRequired'))
    return
  }
  // 退款时验证金额不超过实际余额
  if (props.operation === 'subtract' && form.amount > props.user.balance) {
    appStore.showError(t('admin.users.insufficientBalance'))
    return
  }
  submitting.value = true
  try {
    const updatedUser = await adminAPI.users.updateBalance(
      props.user.id, form.amount, props.operation, form.notes,
      ...(props.operation === 'subtract' ? [form.reverseAffiliateRebate] : [])
    )
    appStore.showSuccess(t('common.success')); emit('success', updatedUser); emit('close')
  } catch (e: any) {
    console.error('Failed to update balance:', e)
    appStore.showError(extractApiErrorMessage(e, t('common.error')))
  } finally { submitting.value = false }
}
</script>
