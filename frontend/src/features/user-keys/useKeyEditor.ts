import { onScopeDispose, shallowRef, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { keysAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import type { ApiKey } from '@/types'
import type { ConnectClient } from '@/data/connectHub'
import { isPersonalKey } from './keyAccess'
import type { KeySave } from './keyDraft'

export type AfterCreate = 'connect' | 'copy'
// URL hints belong to one draft, even after the one-time query has been consumed.
export type KeyCreationHints = {
  client?: ConnectClient
  preferSwitch?: boolean
  model?: string
  groupId?: number
  returnToConnect: boolean
}
type EditorSession = { revision: number; record?: ApiKey; hints?: KeyCreationHints }

function persist(save: KeySave) {
  if (save.update) return keysAPI.update(save.id, save.update)
  const data = save.create
  return keysAPI.create(data.name, data.group_id, data.customKey, data.ip_whitelist, data.ip_blacklist,
    data.quota, data.expiresAt, data.rates, data.concurrency_limit, data.group_ids, data.fast)
}

/** A late save can refresh the list, but never dismiss or navigate from a newer draft. */
export function useKeyEditor(refresh: () => void, created: (key: ApiKey, action: AfterCreate, hints?: KeyCreationHints) => void) {
  const { t } = useI18n()
  const app = useAppStore()
  const session = shallowRef<EditorSession>()
  const saving = ref(false)
  let revision = 0
  let disposed = false
  onScopeDispose(() => { disposed = true })

  function open(record?: ApiKey, hints?: KeyCreationHints) {
    if (record && !isPersonalKey(record)) return
    session.value = { revision: ++revision, record, hints }
    saving.value = false
  }
  function close() {
    session.value = undefined
    saving.value = false
  }
  function reconcile(record: ApiKey) {
    const current = session.value
    if (!current || current.record?.id !== record.id) return
    if (!isPersonalKey(record)) close()
    else session.value = { ...current, record }
  }
  async function submit(save: KeySave, action: AfterCreate = 'connect') {
    const current = session.value
    if (!current || saving.value || disposed || current.record?.id !== save.id) return
    saving.value = true
    const isCurrent = () => !disposed && session.value?.revision === current.revision
    try {
      const saved = await persist(save)
      if (disposed) return
      refresh()
      if (!isCurrent()) return
      if (current.record || action !== 'copy') app.showSuccess(t(current.record ? 'keys.keyUpdatedSuccess' : 'keys.keyCreatedSuccess'))
      close()
      if (save.create) {
        const hints = current.hints
        // Only carry a group filter for a directed link, using the confirmed primary binding.
        const groupId = hints?.groupId && saved.group_id === save.create.group_id &&
          (!saved.group || saved.group.id === saved.group_id) ? saved.group_id : undefined
        created(saved, action, hints && { ...hints, groupId })
      }
    } catch (cause) {
      if (!isCurrent()) return
      const error = cause as { response?: { data?: { detail?: string } } }
      app.showError(error?.response?.data?.detail || t('keys.failedToSave'))
    } finally {
      if (isCurrent()) saving.value = false
    }
  }
  return { session, saving, open, close, reconcile, submit }
}
