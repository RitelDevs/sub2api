import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDraft, useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'

export const unavailableResource = Symbol('unavailableResource')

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
    get: () => Promise<T | typeof unavailableResource>,
    update: (payload: T) => Promise<T>,
    serialize: (form: T) => T = value => value,
    verify?: (payload: T, result: T) => boolean,
  ) {
    const form = reactive(cloneDraft(defaults))
    const failed = ref(false)
    const unavailable = ref(false)
    const saving = ref(false)
    const feedback = ref<'saved' | 'mismatch' | 'saveFailed'>()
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
        const result = await get()
        unavailable.value = result === unavailableResource
        if (result === unavailableResource) return
        Object.assign(form, readback(defaults, result))
        drafts.mark(key)
      } catch {
        failed.value = true
      } finally {
        loading = false
      }
    }

    async function submit() {
      saving.value = true
      feedback.value = undefined
      try {
        const submitted = drafts.capture<T>(key)
        const payload = serialize(submitted)
        const result = readback(payload, await update(payload))
        drafts.accept(key, submitted, result)
        if (verify && !verify(payload, result)) {
          feedback.value = 'mismatch'
          app.showError(t(`${prefix}.mismatch`))
          return false
        }
        feedback.value = 'saved'
        app.showSuccess(t(`${prefix}.saved`))
        return !dirty.value
      } catch (error) {
        feedback.value = 'saveFailed'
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
      prefix, form, failed, unavailable, saving, ready, dirty, feedback, load, save, saveOnly,
      discard() {
        feedback.value = undefined
        drafts.discard(key)
      },
    })
  }

  return { source, dirty: drafts.anyDirty, baseline: drafts.baseline, rebase: drafts.rebase }
}
