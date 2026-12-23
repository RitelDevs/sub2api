import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useConfirmation, useConfirmedAction, type ConfirmationOptions } from '@/composables/useConfirmation'
import { extractTeamErrorMessage } from '@/utils/teamFormat'

// The caller owns the mutation. Follow-up UI work belongs only to the mounted
// panel, while results such as one-time receipts are handled inside the mutation.
export function useTeamAction() {
  const { t } = useI18n()
  const app = useAppStore()
  const { run, busy } = useConfirmedAction()
  async function submit(action: () => Promise<unknown>, success: string, failure: string) {
    try {
      const done = await run(action)
      if (done) app.showSuccess(t(success))
      return done
    } catch (cause) {
      app.showError(extractTeamErrorMessage(cause, t(failure)))
      return false
    }
  }
  return { busy, submit }
}

export function useTeamConfirmation() {
  const confirmation = useConfirmation()
  const { submit } = useTeamAction()
  async function confirm(options: ConfirmationOptions, action: () => Promise<unknown>, success: string, failure: string) {
    let done = false
    const accepted = await confirmation.run({ ...options, danger: true }, async () => {
      done = await submit(action, success, failure)
    })
    return accepted && done
  }
  return { confirmation, confirm }
}
