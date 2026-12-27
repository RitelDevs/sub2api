import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { nativePlatform, supportsConnectClient } from '@/data/connectHub'
import type { ApiKey, Group, PublicSettings } from '@/types'
import { KEY_GROUP_PROVIDERS, getKeyGroupProvider, type KeyGroupProvider } from '@/utils/keyGroupProviders'
import { platformLabel } from '@/utils/platformColors'
import { quickKeyPlatformBucket } from '@/utils/quickKeyGroups'
import type { KeyDraft } from './keyDraft'
import type { GroupPricing } from './useKeyCatalog'
import type { KeyCreationHints } from './setupNavigation'

type GroupInputs = {
  selectedKey?: ApiKey
  hints?: KeyCreationHints
  settings: PublicSettings | null
  groupPricing?: GroupPricing
  pricingLoading: boolean
}

/** One instance per editor session. A user choice takes precedence over late pricing or site defaults. */
export function useKeyGroupSelection(props: GroupInputs, draft: Ref<KeyDraft>) {
  const { t } = useI18n()
  const { client, groupId } = props.hints ?? {}
  const manualProvider = ref<KeyGroupProvider>()
  let manualGroup = false
  const groups = computed(() => {
    const rows = props.groupPricing?.groups ?? []
    return props.hints ? rows.filter(group => group.status === 'active' && Number.isSafeInteger(group.id) && group.id > 0) : rows
  })
  // Connect configures the primary group. Extra bindings still use the account's full catalog.
  const compatible = computed(() => {
    if (!client) return groups.value
    return groups.value.filter(group => supportsConnectClient({ group }, client, props.hints?.tool, props.settings))
  })
  const primaryGroups = props.hints?.returnToConnect ? compatible : groups
  const providers = computed(() => KEY_GROUP_PROVIDERS.map(value => {
    const platforms = new Set(primaryGroups.value.map(group => group.platform).filter(platform => getKeyGroupProvider(platform) === value))
    const [only] = platforms
    const label = (value === 'domestic' || value === 'other') && platforms.size === 1 && only
      ? platformLabel(only) : t(`keys.providers.${value}`)
    return { value, label, disabled: !platforms.size }
  }))
  const configured = (group: Group) => props.settings?.quick_key_default_groups?.[quickKeyPlatformBucket(group.platform)] === group.id
  const requested = computed(() => groupId ? primaryGroups.value.find(group => group.id === groupId) : undefined)
  const missingGroup = computed(() => !!groupId && primaryGroups.value.length > 0 && !props.pricingLoading && !requested.value && !draft.value.group_id)
  const recommended = computed(() => {
    if (!client || requested.value) return
    const native = compatible.value.filter(group => group.platform === nativePlatform[client])
    const matches = native.length ? native : compatible.value
    return matches.find(configured) ?? matches[0]
  })
  const createProvider = computed<KeyGroupProvider>(() => {
    if (manualProvider.value) return manualProvider.value
    const group = requested.value ?? recommended.value
    return group ? getKeyGroupProvider(group.platform) : providers.value.find(option => !option.disabled)?.value ?? 'anthropic'
  })
  const providerGroups = computed(() => primaryGroups.value.filter(group => getKeyGroupProvider(group.platform) === createProvider.value))
  const formGroupOptions = computed(() => {
    const options = props.groupPricing?.options ?? []
    if (props.selectedKey) return options
    const ids = new Set(providerGroups.value.map(group => group.id))
    return options.filter(option => ids.has(option.value))
  })

  function selectProvider(provider: KeyGroupProvider) {
    if (provider === createProvider.value) return
    manualGroup = false
    manualProvider.value = provider
    draft.value.group_id = null
  }
  function selectGroup(id: number | null) {
    manualGroup = true
    if (!props.selectedKey) manualProvider.value = createProvider.value
    draft.value.group_id = id
  }

  watch([providerGroups, () => props.settings?.quick_key_default_groups, recommended], ([choices]) => {
    if (props.selectedKey) return
    if (manualGroup) {
      if (!choices.some(group => group.id === draft.value.group_id)) draft.value.group_id = null
      return
    }
    // A missing ID always requires an explicit choice, even if just one group remains.
    if (groupId && (!manualProvider.value || !requested.value)) draft.value.group_id = requested.value?.id ?? null
    else if (client && !manualProvider.value) draft.value.group_id = recommended.value?.id ?? null
    else {
      const defaults = choices.filter(configured)
      const candidates = defaults.length ? defaults : choices
      draft.value.group_id = candidates.length === 1 ? candidates[0].id : null
    }
  }, { immediate: true })

  const changedPrimary = computed(() => !!manualProvider.value && draft.value.group_id !== groupId)
  return { groups, createProvider, providers, formGroupOptions, missingGroup, recommended, selectProvider, selectGroup, changedPrimary }
}
