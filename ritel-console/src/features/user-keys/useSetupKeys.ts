import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { firstManualClient, isConnectKeyUsable, offersCcSwitch, readModelHint, readSetupId, suggestedKey, supportsConnectClient, type ConnectClient } from '@/data/connectHub'
import { hasAvailablePrimaryGroup, redactManagedKey } from './keyAccess'
import { useSetupReturn } from './useSetupReturn'
import { createKeyLocation, readSetupSelection, type SetupSelection } from './setupNavigation'
import { keysAPI } from '@/api/keys'
import { userGroupsAPI } from '@/api/groups'
import { authAPI } from '@/api/auth'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import type { ApiKey, PublicSettings } from '@/types'

/** Owns account-scoped lookup, eligibility and the user's explicit setup choices. */
export function useSetupKeys(currentChoice: () => SetupSelection | undefined) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const authorized = computed(() => !auth.isSessionPending && auth.isAuthenticated && !!auth.user?.id)
  const route = useRoute()
  const selection = shallowRef<SetupSelection>({})
  const groupHint = computed(() => selection.value.groupId)
  const guideChoice = shallowRef<SetupSelection>()
  const modelHint = computed(() => guideChoice.value ? guideChoice.value.model : selection.value.model)
  const keys = shallowRef<ApiKey[]>([])
  const availableGroups = useDashboardRequest(async signal => new Map(
    (await userGroupsAPI.getAvailable(signal)).filter(group => group.status === 'active').map(group => [group.id, group.name]),
  ))
  const groupName = ({ group }: ApiKey) => group ? availableGroups.data.value?.get(group.id) ?? group.name : t('connectHub.noGroup')
  const settings = shallowRef<PublicSettings | null>(null)
  const client = ref<ConnectClient>()
  const showSwitch = computed(() => offersCcSwitch(settings.value))
  const linkedMode = computed(() => {
    const { client: requested, tool } = guideChoice.value ?? selection.value
    if (client.value !== requested || (tool === 'ccswitch' && !showSwitch.value)) return
    return tool
  })
  const pinnedId = ref<number | null>(null)
  const unavailableId = ref<number>()
  const requireReturnKey = ref(false)
  const mustChoose = ref(false)
  let lastOwner: number | undefined
  let lastSession: string | null = null
  const checkingKeys = ref(false)
  const refreshing = ref(false)
  const keyError = ref(false)
  const loadError = computed(() => keyError.value ? 'connectHub.loadError' : availableGroups.error.value ? 'connectHub.groupsLoadError' : '')
  // The key list can outlive access to a primary group. A later refresh keeps a valid dialog mounted.
  const loading = computed(() => checkingKeys.value || (availableGroups.loading.value && !availableGroups.data.value))

  // The list API also matches secondary groups. Setup always uses the primary group.
  const matchesScope = (key: ApiKey) => key.user_id === auth.user?.id && (!groupHint.value ||
    (key.group_id === groupHint.value && key.group?.id === groupHint.value))
  function isAvailable(key: ApiKey) {
    if (!client.value || key.id === unavailableId.value || !matchesScope(key) || !isConnectKeyUsable(key)) return false
    if (!hasAvailablePrimaryGroup(key, availableGroups.data.value)) return false
    return supportsConnectClient(key, client.value, linkedMode.value, settings.value)
  }
  const keyOptions = computed(() => keys.value.map(key => ({ key, available: isAvailable(key) })))
  const eligibleKeys = computed(() => keyOptions.value.filter(option => option.available).map(option => option.key))
  const hasAvailable = computed(() => eligibleKeys.value.length > 0)
  const selectedKey = computed(() => {
    if (!authorized.value || loading.value || loadError.value || !client.value) return
    const pinned = eligibleKeys.value.find(key => key.id === pinnedId.value)
    // Never silently substitute a different key for an explicit return link.
    if (pinned || requireReturnKey.value || mustChoose.value) return pinned
    return suggestedKey(eligibleKeys.value, client.value)
  })
  const selectedKeyId = computed({
    get: () => selectedKey.value?.id ?? null,
    set(id: number | null) {
      pinnedId.value = id
      requireReturnKey.value = false
      mustChoose.value = false
    },
  })
  const missingReturnKey = computed(() => requireReturnKey.value && !loading.value && !selectedKey.value)
  const guideOpen = ref(false)
  const search = ref('')
  const searched = ref('')
  const page = ref(1)
  const pageSize = 20
  const total = ref(0)
  let controller: AbortController | undefined
  let preferredKeyId: number | undefined
  let preferredGroup: number | undefined

  const readReturn = useSetupReturn(() => {
    const key = selectedKey.value
    const session = auth.sessionIdentity
    const choice = currentChoice()
    if (!key?.group_id || !session || key.user_id !== auth.user?.id || !choice?.client) return
    return {
      owner: key.user_id, session, keyId: key.id, primary: key.group_id,
      choice: { client: choice.client, tool: choice.tool, model: readModelHint(choice.model, key.key), groupId: groupHint.value },
    }
  })

  function submitSearch() {
    searched.value = search.value.trim()
    page.value = 1
    void loadKeys()
  }
  async function readKey(id: number, signal: AbortSignal) {
    const key = await keysAPI.getById(id, { signal }).catch(cause => {
      if (cause?.status === 403 || cause?.status === 404) return null
      throw cause
    })
    return key && key.id === id && matchesScope(key) ? redactManagedKey(key) : null
  }
  async function loadKeys(missingId?: number): Promise<void> {
    if (!authorized.value || route.path !== '/connect') return
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    refreshing.value = false
    const returnId = preferredKeyId
    checkingKeys.value = true
    keyError.value = false
    guideOpen.value = false
    try {
      const configuration = settings.value ?? authAPI.getPublicSettings().catch(() => null)
      const result = await keysAPI.list(page.value, pageSize, { search: searched.value, group_id: groupHint.value }, { signal })
      if (signal.aborted) return
      if (page.value > 1 && !result.items.length && result.total <= (page.value - 1) * pageSize) {
        page.value = 1
        return loadKeys(missingId)
      }
      const preferred = returnId ? await readKey(returnId, signal) : null
      if (signal.aborted) return
      const publicSettings = await configuration
      if (signal.aborted) return
      if (!publicSettings) throw new Error('Missing connection settings')
      const rows = result.items.filter(matchesScope).map(redactManagedKey)
      preferredKeyId = undefined
      if (returnId || missingId) unavailableId.value = preferred ? undefined : returnId ?? missingId
      keys.value = preferred ? [preferred, ...rows.filter(row => row.id !== preferred.id)] : rows
      total.value = result.total
      if (!returnId && (requireReturnKey.value || pinnedId.value)) mustChoose.value = true
      const changedGroup = preferredGroup != null && preferred?.group_id !== preferredGroup
      preferredGroup = undefined
      pinnedId.value = changedGroup ? null : preferred?.id ?? null
      requireReturnKey.value = !!returnId || !!missingId
      settings.value = publicSettings
      if (client.value === 'ccswitch' && !showSwitch.value) client.value = undefined
      if (returnId && !client.value) {
        client.value = firstManualClient(preferred?.group) ?? 'claude'
      }
      const mustRefresh = !availableGroups.data.value || publicSettings.subsite_id ||
        keys.value.some(key => key.group?.subscription_type === 'subscription' || key.group?.is_exclusive)
      if (mustRefresh && keys.value.some(key => isConnectKeyUsable(key))) void availableGroups.load(true)
    } catch {
      if (signal.aborted) return
      keys.value = []
      keyError.value = true
    } finally {
      if (!signal.aborted) checkingKeys.value = false
    }
  }

  watch([client, selectedKeyId], () => { guideOpen.value = false })
  watch([authorized, () => auth.user?.id, () => auth.sessionIdentity, () => route.query],
    ([ready, owner, session, query], previous) => {
      controller?.abort()
      availableGroups.reset()
      keys.value = []
      settings.value = null
      pinnedId.value = null
      unavailableId.value = undefined
      requireReturnKey.value = false
      guideOpen.value = false
      page.value = 1
      search.value = ''
      searched.value = ''
      checkingKeys.value = false
      refreshing.value = false
      keyError.value = false
      total.value = 0
      guideChoice.value = undefined
      const arrival = readReturn()
      const saved = arrival?.checked
      const replaced = lastOwner != null && (owner !== lastOwner || session !== lastSession)
      const stale = arrival && (!saved || saved.owner !== owner || saved.session !== session)
      const requested = readSetupSelection(query)
      selection.value = stale ? { client: requested.client } : saved?.choice ?? requested
      client.value = selection.value.client
      if (!ready) return
      if (replaced || stale) mustChoose.value = true
      else if (saved || requested.pickKey || query.key !== previous?.[3]?.key || previous?.[3]?.pick === '1') {
        mustChoose.value = !saved && !!requested.pickKey
      }
      lastOwner = owner
      lastSession = session
      preferredKeyId = mustChoose.value ? undefined : saved?.keyId ?? readSetupId(query.key)
      preferredGroup = mustChoose.value ? undefined : saved?.primary
      void loadKeys()
    }, { immediate: true })
  useConsoleResume(async () => {
    const signal = controller?.signal
    if (!authorized.value || !settings.value || loading.value || loadError.value || refreshing.value || availableGroups.loading.value || !signal) return
    const previous = selectedKey.value
    if (!previous) {
      if (!hasAvailable.value && client.value) {
        availableGroups.reset()
        return loadKeys(unavailableId.value)
      }
      return availableGroups.load()
    }
    // Access can change independently of the key's binding. Keep the guide only when both still match.
    pinnedId.value = previous.id
    requireReturnKey.value = true
    refreshing.value = true
    try {
      const [fresh] = await Promise.all([readKey(previous.id, signal), availableGroups.load()])
      if (signal.aborted || pinnedId.value !== previous.id) return
      // A replacement may already exist on another device. Never select it on the user's behalf.
      if (!fresh) return loadKeys(previous.id)
      if (fresh.group_id !== previous.group_id || fresh.key !== previous.key) pinnedId.value = null
      keys.value = keys.value.map(key => key.id === previous.id ? fresh : key)
    } catch {
      if (signal.aborted || pinnedId.value !== previous.id) return
      preferredKeyId = previous.id
      preferredGroup = previous.group_id ?? undefined
      keyError.value = true
    } finally {
      if (!signal.aborted) refreshing.value = false
    }
  })
  onScopeDispose(() => controller?.abort())

  function closeGuide(choice?: SetupSelection) {
    guideOpen.value = false
    if (!choice?.client || !selectedKey.value) return
    pinnedId.value = selectedKey.value.id
    requireReturnKey.value = true
    guideChoice.value = choice
    client.value = choice.client
  }
  function openGuide() {
    if (!refreshing.value && selectedKey.value && isAvailable(selectedKey.value)) guideOpen.value = true
  }
  function chooseClient(id: ConnectClient) {
    if (client.value === id) return
    if (missingReturnKey.value) mustChoose.value = true
    guideChoice.value = undefined
    client.value = id
    requireReturnKey.value = false
  }
  function createLinkFor(target: SetupSelection) {
    const pickKey = mustChoose.value || missingReturnKey.value
    return createKeyLocation({ groupId: groupHint.value, model: modelHint.value, pickKey, ...target }, pinnedId.value ? selectedKey.value?.id : undefined)
  }
  function retry() {
    return keyError.value ? loadKeys() : availableGroups.load(true)
  }
  return {
    client, showSwitch, linkedMode, groupHint, modelHint, chooseClient, createLinkFor,
    loading, refreshing, loadError, retry, settings, search, searched, submitSearch, page, pageSize, total, loadKeys,
    keyOptions, groupName, hasAvailable, selectedKey, selectedKeyId, missingReturnKey, isAvailable,
    guideOpen, openGuide, closeGuide,
  }
}
