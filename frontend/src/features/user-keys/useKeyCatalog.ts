import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userGroupsAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import type { Group, PublicSettings } from '@/types'

type GroupData = { groups: Group[]; rates: Record<number, number> }

function groupOptions(pricing: GroupData) {
  return pricing.groups.map(group => ({
    value: group.id,
    label: group.name,
    description: group.description,
    badge: {
      name: group.name,
      platform: group.platform,
      subscriptionType: group.subscription_type,
      rateMultiplier: group.rate_multiplier,
      userRateMultiplier: pricing.rates[group.id] ?? null,
      alwaysShowRate: true,
      peakRateEnabled: group.peak_rate_enabled,
      peakStart: group.peak_start,
      peakEnd: group.peak_end,
      peakRateMultiplier: group.peak_rate_multiplier,
    },
  }))
}
export type GroupOption = ReturnType<typeof groupOptions>[number]
export type GroupPricing = GroupData & { options: GroupOption[] }

/** Publish pricing atomically. An editor can retry independently of list paging. */
export function useKeyCatalog(inTable: () => boolean, editor: () => number | undefined, inBulk: () => boolean) {
  const app = useAppStore()
  const { locale, t } = useI18n()
  const pricing = shallowRef<GroupPricing>()
  // Table pricing may predate this entry. Directed creation must wait for its own account lookup.
  const pricedRevision = shallowRef<number>()
  const editorPricing = computed(() => pricedRevision.value === editor() ? pricing.value : undefined)
  const request = shallowRef<AbortController>()
  const settings = shallowRef<PublicSettings | null>(app.cachedPublicSettings ?? null)
  const settingsLoading = shallowRef(!settings.value)
  const multiGroup = computed(() => !!settings.value && !settingsLoading.value && settings.value.api_key_multi_group_enabled !== false)
  let disposed = false

  const groupBadges = computed(() => new Map(pricing.value?.options.map(option => [option.value, option.badge])))
  function groupName(group?: Group) {
    return group ? keyGroupBadge(group).name : t('keys.noGroup')
  }
  function keyGroupBadge(group: Group) {
    // Only a confirmed main site can fall back to the key's embedded base price.
    return groupBadges.value.get(group.id) ?? {
      name: group.name, platform: group.platform,
      rateMultiplier: pricing.value && settings.value && !settings.value.subsite_id ? group.rate_multiplier : undefined,
      userRateMultiplier: pricing.value?.rates[group.id],
    }
  }

  async function loadSettings() {
    settingsLoading.value = true
    try {
      settings.value = await app.fetchPublicSettings()
    } catch {
      settings.value = null
    } finally {
      settingsLoading.value = false
    }
  }
  void loadSettings()
  watch(() => app.cachedPublicSettings, value => { settings.value = value })

  async function loadPricing() {
    if (disposed) return
    request.value?.abort()
    const revision = editor()
    const controller = new AbortController()
    request.value = controller
    try {
      const [groups, rates] = await Promise.all([
        userGroupsAPI.getAvailable(controller.signal),
        userGroupsAPI.getUserGroupRates(controller.signal),
      ])
      if (controller.signal.aborted) return
      pricing.value = { groups, rates, options: groupOptions({ groups, rates }) }
      pricedRevision.value = revision
    } catch {
      if (controller.signal.aborted) return
      controller.abort()
      if (!editor() || pricing.value) app.showError(keyWorkbenchText(locale.value).pricingError)
    } finally {
      if (request.value === controller) request.value = undefined
    }
  }

  watch([inTable, editor, inBulk, () => settings.value?.subsite_id], ([table, revision, bulk, site], previous) => {
    const visible = [table, revision, bulk]
    if (visible.some((open, index) => open && open !== previous[index])) void loadPricing()
    else if (!visible.some(Boolean)) {
      // Subsite directories need local names. Reuse any pricing already loaded by the editor.
      if (!site) request.value?.abort()
      else if (!request.value && !pricing.value) void loadPricing()
    }
  }, { immediate: true })
  onScopeDispose(() => { disposed = true; request.value?.abort() })

  return { pricing, editorPricing, pricingLoading: computed(() => !!request.value), loadPricing,
    groupName, keyGroupBadge, settings, settingsLoading, multiGroup, loadSettings }
}
