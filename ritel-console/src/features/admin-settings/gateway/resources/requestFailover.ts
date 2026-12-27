import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { RequestFailoverSettings } from '@/api/admin/console.generated'
import { unavailableResource, type useSettingsResources } from '../../useSettingsResources'

const defaults: RequestFailoverSettings = {
  enabled: false, first_output_seconds: 30, high_effort_first_output_seconds: 120, max_timeout_switches: 2,
}
const fields = Object.keys(defaults) as (keyof RequestFailoverSettings)[]
const prefix = 'admin.settings.requestFailover'
export const failoverInputs = [
  { key: 'first_output_seconds', id: 'standard', min: 5, max: 1800 },
  { key: 'high_effort_first_output_seconds', id: 'extended', min: 5, max: 1800 },
  { key: 'max_timeout_switches', id: 'switches', min: 0, max: 5 },
] as const

function invalid(value: RequestFailoverSettings) {
  if (typeof value?.enabled !== 'boolean') return 'loadFailed'
  for (const { key, min, max } of failoverInputs) {
    const n = value[key]
    if (!Number.isInteger(n) || n < min || n > max) return key === 'max_timeout_switches' ? 'switchRange' : 'timeRange'
  }
  if (value.high_effort_first_output_seconds < value.first_output_seconds) return 'order'
}

export function useRequestFailover(resources: ReturnType<typeof useSettingsResources>) {
  const { t } = useI18n()
  const { settings } = adminAPI
  const key = 'requestFailover'
  const message = (reason: string) => t(`${prefix}.${reason}`)
  async function read() {
    const data = await settings.getRequestFailoverSettings()
    if (invalid(data)) throw new Error(message('loadFailed'))
    return data
  }
  async function load(): Promise<RequestFailoverSettings | typeof unavailableResource> {
    try { return await read() } catch (error) {
      const failure = error as { status?: number; response?: { status?: number } }
      const status = failure?.status ?? failure?.response?.status
      if (status === 404 || status === 405 || status === 403) return unavailableResource
      throw error
    }
  }
  // A lost response makes the previous snapshot unsafe even if the user discards edits.
  const pending = shallowRef<Partial<RequestFailoverSettings>>()
  async function confirm(draft: RequestFailoverSettings, baseline: RequestFailoverSettings) {
    const observed = await read()
    const attempted = pending.value!
    pending.value = undefined
    const discarded = fields.every(field => draft[field] === baseline[field])
    if (!discarded && fields.some(field => field in attempted && observed[field] !== attempted[field])) {
      // Discard must now restore actual values, including fields that did save.
      for (const field of fields) {
        if (draft[field] === baseline[field]) Object.assign(resource.form, { [field]: observed[field] })
      }
      resources.rebase(key, Object.fromEntries(fields.map(field => [field, observed[field]])))
      throw new Error(message('mismatch'))
    }
    return observed
  }
  async function update(draft: RequestFailoverSettings) {
    const baseline = resources.baseline<RequestFailoverSettings>(key)
    if (pending.value) return confirm(draft, baseline)
    const issue = invalid(draft)
    if (issue) throw new Error(message(issue))
    // Never echo unedited timeouts.
    const current = await read()
    const changed = fields.filter(field => draft[field] !== baseline[field] && draft[field] !== current[field])
    if (!changed.length) return current
    if (changed.some(field => current[field] !== baseline[field])) throw new Error(message('conflict'))
    const patch = Object.fromEntries(changed.map(field => [field, draft[field]]))
    if (invalid({ ...current, ...patch })) throw new Error(message('conflict'))
    pending.value = patch
    await settings.updateRequestFailoverSettings(patch)
    return confirm(draft, baseline)
  }
  const resource = resources.source(key, defaults, load, update)
  const validation = computed(() => {
    const issue = resource.ready && invalid(resource.form)
    return issue ? message(issue) : null
  })
  return { resource, validation, pending }
}
