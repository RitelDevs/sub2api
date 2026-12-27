import { computed, ref } from 'vue'
import type { SupplierRead } from './useSupplierAccess'
import { getSupplierSettings, saveSupplierSettings, getSupplierList, type SupplierSettings, type SupplierGroup, type Supplier } from '@/api/admin/suppliers'
import type { Confirmation } from '@/composables/useConfirmation'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { isStepUpBlocked, isStepUpRequired } from '@/composables/useStepUp'
import type { SupplierMutation } from './useSupplierMutation'

export function useBindingSettings(read: SupplierRead, mutate: SupplierMutation, confirm: Confirmation['request'], unavailable: () => void) {
  const request = useDashboardRequest(signal => read(signal, async signal => {
    const [settings, groups, suppliers] = await Promise.all([
      getSupplierSettings(signal),
      getSupplierList<SupplierGroup>('groups', signal), getSupplierList<Supplier>('suppliers', signal),
    ])
    return { settings, groups, suppliers }
  }, unavailable))
  const draft = ref<SupplierSettings>()
  const baseline = ref('')
  const dirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== baseline.value)
  const invalid = computed(() => draft.value?.rules.some(rule => !rule.platform.trim() || !rule.group_ids.length))
  const state = ref<'editing' | 'conflict' | 'unverified' | 'saved'>('editing')
  const locked = computed(() => state.value === 'conflict' || state.value === 'unverified')
  const verification = useDashboardRequest(signal => read(signal, getSupplierSettings, unavailable))
  let submitted = ''

  async function load() {
    verification.reset()
    state.value = 'editing'
    draft.value = undefined
    await request.load(true)
    if (!request.data.value) return
    baseline.value = JSON.stringify(request.data.value.settings)
    draft.value = structuredClone(request.data.value.settings)
  }

  // Verification retries only the read, even after a lost response to the write.
  async function verify() {
    await verification.load(true)
    if (!verification.data.value) return
    if (JSON.stringify(verification.data.value) !== submitted) {
      state.value = 'conflict'
      return
    }
    baseline.value = submitted
    state.value = 'saved'
  }

  async function save(message: string, confirmText: string) {
    if (!dirty.value || invalid.value || locked.value || !draft.value) return
    const snapshot = JSON.stringify(draft.value)
    if (!await confirm({ message, confirmText }) || snapshot !== JSON.stringify(draft.value)) return
    submitted = snapshot
    state.value = 'editing'
    await mutate(async current => {
      // This endpoint replaces the entire configuration. Recheck after step-up as well.
      const latest = await getSupplierSettings()
      if (!current()) return
      if (JSON.stringify(latest) !== baseline.value) {
        state.value = 'conflict'
        return
      }
      try {
        await saveSupplierSettings(JSON.parse(snapshot))
      } catch (error) {
        if (isStepUpRequired(error) || isStepUpBlocked(error)) throw error
        const status = (error as { status?: number })?.status
        if (status && status >= 400 && status < 500) throw error
        // A timeout can follow a commit. Never silently repeat the re-evaluation.
      }
      if (!current()) return
      state.value = 'unverified'
      await verify()
    })
  }
  return { ...request, draft, dirty, invalid, state, locked, verifying: verification.loading, load, save, verify }
}
