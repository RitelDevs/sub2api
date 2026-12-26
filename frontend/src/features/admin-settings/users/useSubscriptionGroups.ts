import { onMounted, ref, shallowRef } from 'vue'
import { adminAPI } from '@/api'
import type { AdminGroup } from '@/types'

function toGroupOption(group: AdminGroup) {
  return {
    value: group.id,
    label: group.name,
    description: group.description,
    badge: {
      name: group.name,
      platform: group.platform,
      subscriptionType: group.subscription_type,
      rateMultiplier: group.rate_multiplier
    }
  }
}

export type SubscriptionGroupOption = ReturnType<typeof toGroupOption>

export function useSubscriptionGroups() {
  const subscriptionGroups = shallowRef<SubscriptionGroupOption[]>([])
  const groupsLoadFailed = ref(false)

  async function loadSubscriptionGroups() {
    groupsLoadFailed.value = false
    try {
      const groups = await adminAPI.groups.getAll()
      subscriptionGroups.value = groups
        .filter(group => group.subscription_type === 'subscription' && group.status === 'active')
        .map(toGroupOption)
    } catch {
      subscriptionGroups.value = []
      groupsLoadFailed.value = true
    }
  }

  onMounted(loadSubscriptionGroups)
  return { subscriptionGroups, groupsLoadFailed, loadSubscriptionGroups }
}
