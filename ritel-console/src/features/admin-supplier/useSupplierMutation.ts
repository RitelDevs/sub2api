import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useConfirmationContext, useConfirmedAction, type ConfirmationContext } from '@/composables/useConfirmation'
import { isStepUpCancelled, StepUpCancelledError, stepUpBlockReason, useStepUp } from '@/composables/useStepUp'

export function useSupplierMutation(context: () => ConfirmationContext, generation: Ref<number>, deny: () => void) {
  const stepUp = shallowRef(useStepUp())
  const failure = ref('')
  const { busy, run } = useConfirmedAction(context)
  watch(useConfirmationContext(context), () => {
    stepUp.value.onCancel()
    // A late verification from a previous session cannot resolve the next prompt.
    stepUp.value = useStepUp()
    failure.value = ''
  }, { deep: true, flush: 'sync' })
  onScopeDispose(() => stepUp.value.onCancel())

  async function mutate(write: (current: () => boolean) => Promise<unknown>) {
    const session = generation.value
    try {
      return await run(async current => {
        failure.value = ''
        await stepUp.value.run(async () => {
          if (!current()) throw new StepUpCancelledError()
          try { await write(current) } catch (error) {
            // A BFF 401 can start a session check before this rejection arrives.
            // Clear that owner's data even when the temporary freeze cancelled the prompt.
            const status = (error as { status?: number })?.status
            if (session === generation.value && !stepUpBlockReason(error) && (status === 401 || status === 403)) deny()
            if (!current()) throw new StepUpCancelledError()
            throw error
          }
        })
      })
    } catch (error) {
      if (isStepUpCancelled(error)) return false
      const reason = stepUpBlockReason(error)
      failure.value = reason === 'STEP_UP_TOTP_NOT_ENABLED' ? 'stepUp.notEnabled'
        : reason === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN' ? 'stepUp.adminApiKeyForbidden' : 'supplierPortal.writeFailed'
      return false
    }
  }
  return { stepUp, failure, busy, mutate }
}

export type SupplierMutation = ReturnType<typeof useSupplierMutation>['mutate']
