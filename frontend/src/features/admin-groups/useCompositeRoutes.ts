import { onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { useConfirmation } from '@/composables/useConfirmation'
import type { AdminGroup, CompositeModelRoute, CompositeModelRouteInput } from '@/types'

export type RouteDraft = Required<CompositeModelRouteInput>
function routeDraft(route?: CompositeModelRoute): RouteDraft {
  return {
    public_model: route?.public_model ?? '', match_type: route?.match_type ?? 'exact',
    target_platform: route?.target_platform ?? 'openai', upstream_model: route?.upstream_model ?? '',
    endpoint: route?.endpoint ?? 'any', priority: route?.priority || 100,
    enabled: route?.enabled ?? true, notes: route?.notes ?? '',
  }
}

export function useCompositeRoutes() {
  const { t } = useI18n()
  const app = useAppStore()
  const group = shallowRef<AdminGroup>()
  const rows = shallowRef<CompositeModelRoute[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const form = ref(routeDraft())
  const editingId = ref<number>()
  const confirmation = useConfirmation(() => ({ active: !!group.value, identity: group.value?.id }))
  let session = 0
  let request = 0
  onScopeDispose(() => { session++; request++ })

  function edit(route?: CompositeModelRoute) {
    editingId.value = route?.id
    form.value = routeDraft(route)
  }
  function close() {
    session++
    request++
    group.value = undefined
    rows.value = []
    saving.value = loading.value = false
    edit()
  }
  async function open(target: AdminGroup) {
    close()
    group.value = target
    await reload()
  }
  async function reload() {
    if (!group.value) return
    const token = ++request
    loading.value = true
    try {
      const result = await adminAPI.groups.listCompositeRoutes(group.value.id)
      if (token === request) rows.value = [...result].sort((a, b) => a.priority - b.priority || a.id - b.id)
    } catch (error) {
      if (token === request) app.showError(extractApiErrorMessage(error, t('admin.groups.compositeRoutes.failedToLoad')))
    } finally {
      if (token === request) loading.value = false
    }
  }
  async function save() {
    if (!group.value || saving.value) return
    const payload = { ...form.value }
    payload.public_model = payload.public_model.trim()
    if (!payload.public_model) return app.showError(t('admin.groups.compositeRoutes.publicModelRequired'))
    payload.upstream_model = payload.upstream_model.trim()
    payload.notes = payload.notes.trim()
    payload.priority = Number(payload.priority) || 100
    const target = group.value.id
    const route = editingId.value
    const token = session
    saving.value = true
    try {
      if (route == null) await adminAPI.groups.createCompositeRoute(target, payload)
      else await adminAPI.groups.updateCompositeRoute(target, route, payload)
      if (token !== session) return
      app.showSuccess(t(route == null ? 'admin.groups.compositeRoutes.routeCreated' : 'admin.groups.compositeRoutes.routeUpdated'))
      edit()
      await reload()
    } catch (error) {
      if (token === session) app.showError(extractApiErrorMessage(error, t('admin.groups.compositeRoutes.failedToSave')))
    } finally {
      if (token === session) saving.value = false
    }
  }
  function remove(route: CompositeModelRoute) {
    if (!group.value || saving.value) return
    const target = group.value.id
    const id = route.id
    return confirmation.run({ message: t('admin.groups.compositeRoutes.deleteConfirm'), title: t('common.delete'),
      confirmText: t('common.delete'), danger: true }, async isCurrent => {
      try {
        await adminAPI.groups.deleteCompositeRoute(target, id)
        if (!isCurrent()) return
        if (editingId.value === id) edit()
        app.showSuccess(t('admin.groups.compositeRoutes.routeDeleted'))
        await reload()
      } catch (error) {
        if (isCurrent()) app.showError(extractApiErrorMessage(error, t('admin.groups.compositeRoutes.failedToDelete')))
      }
    })
  }
  return { group, rows, loading, saving, form, editingId, confirmation, open, close, reload, edit, save, remove }
}
