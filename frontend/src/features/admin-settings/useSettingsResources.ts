import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDraft, useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'

// Older responses omit image timeouts and can contain null pattern lists. Only
// fields declared in the form belong in the draft or the next PUT.
function readback<T extends object>(base: T, result: T): T {
  const next = { ...base }
  for (const key in base) {
    const value = result[key]
    if (value === undefined) continue
    if (Array.isArray(base[key]) && !Array.isArray(value)) {
      Object.assign(next, { [key]: [] })
    } else {
      next[key] = value
    }
  }
  return next
}

/** Independent endpoints share one readback, retry and write-lock contract.
 * Order is set by the caller, so partial success can be retried without duplicate writes. */
export function useSettingsResources(isBatchSaving: () => boolean = () => false) {
  const { t } = useI18n()
  const app = useAppStore()
  const drafts = useSettingsDrafts()
  function source<T extends object>(
    key: string,
    defaults: NoInfer<T>,
    get: () => Promise<T>,
    update: (payload: T) => Promise<T>,
    serialize: (form: T) => T = value => value,
  ) {
    const form = reactive(cloneDraft(defaults))
    const failed = ref(false)
    const saving = ref(false)
    const ready = computed(() => drafts.has(key))
    const dirty = computed(() => drafts.dirty(key))
    const prefix = `admin.settings.${key}`
    let loading = false
    let pending: Promise<boolean> | undefined
    drafts.register(key, { read: () => form, write: value => Object.assign(form, value) })

    async function load() {
      if (loading || ready.value) return
      loading = true
      failed.value = false
      try {
        Object.assign(form, readback(defaults, await get()))
        drafts.mark(key)
      } catch {
        failed.value = true
      } finally {
        loading = false
      }
    }

    async function submit() {
      saving.value = true
      try {
        const submitted = drafts.capture<T>(key)
        const payload = serialize(submitted)
        const result = await update(payload)
        drafts.accept(key, submitted, readback(payload, result))
        app.showSuccess(t(`${prefix}.saved`))
        return !dirty.value
      } catch (error) {
        app.showError(extractApiErrorMessage(error, t(`${prefix}.saveFailed`)))
        return false
      } finally {
        saving.value = false
      }
    }

    function save() {
      if (!ready.value) return Promise.resolve(false)
      pending ??= submit().finally(() => { pending = undefined })
      return pending
    }

    function saveOnly() {
      if (!isBatchSaving()) return save()
    }

    return reactive({
      prefix, form, failed, saving, ready, dirty, load, save, saveOnly,
      discard: () => drafts.discard(key),
    })
  }

  return { source, dirty: drafts.anyDirty }
}
