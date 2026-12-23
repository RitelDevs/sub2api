import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { SubscriptionBulkAction } from '@/api/admin/subscriptions'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import type { UserSubscription } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import { actionLabels, actionsFor, DAY_MS } from './subscriptions'

interface SubscriptionTarget {
  action: SubscriptionBulkAction
  subscription: UserSubscription
}

export function useSubscriptionActions(reload: () => Promise<void>) {
  const { t } = useI18n()
  const app = useAppStore()
  const pending = shallowRef<SubscriptionTarget | null>(null)
  const { busy, run } = useConfirmedAction(() => ({
    active: !!pending.value,
    identity: [pending.value?.action, pending.value?.subscription.id]
  }))

  function open(action: SubscriptionBulkAction, subscription: UserSubscription) {
    if (busy.value || pending.value || !actionsFor(subscription).includes(action)) return
    pending.value = { action, subscription }
  }

  function close() {
    pending.value = null
  }

  function submit(days?: number) {
    const target = pending.value
    if (!target) return
    const { action, subscription: { id, expires_at } } = target
    const labels = actionLabels[action]
    return run(async isCurrent => {
      try {
        if (action === 'extend') {
          if (days === undefined) return
          if (expires_at && Date.parse(expires_at) + days * DAY_MS <= Date.now()) {
            app.showError(t('admin.subscriptions.adjustWouldExpire'))
            return
          }
          await adminAPI.subscriptions.extend(id, { days })
        } else if (action === 'reset_quota') {
          await adminAPI.subscriptions.resetQuota(id, { daily: true, weekly: true, monthly: true })
        } else {
          await adminAPI.subscriptions[action](id)
        }
        if (!isCurrent()) return
        app.showSuccess(t(`admin.subscriptions.${labels.success}`))
        close()
        await reload()
      } catch (error) {
        if (isCurrent()) app.showError(extractApiErrorMessage(error, t(`admin.subscriptions.${labels.failure}`)))
      }
    })
  }

  return { pending, busy, open, close, submit }
}
